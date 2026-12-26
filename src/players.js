import { Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import { model } from './player-model.js'

const PI = Math.PI
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => (3 - 2 * clamp(t)) * clamp(t) ** 2
const ramp = (t, a, b) => smooth((t - a) / (b - a))

// These vectors are scratch space shared by the synchronous rig solvers.
// No player references them once its pose is complete.
const pool = []
let cursor = 0
function v(x = 0, y = 0, z = 0) {
  if (!pool[cursor]) pool.push(new Vector3())
  return pool[cursor++].set(x, y, z)
}
const basis = new Matrix4()
function frame(mesh, along, facing) {
  const y = v().copy(along).normalize(),
    x = v().crossVectors(y, facing)
  if (x.lengthSq() < 0.00001) x.crossVectors(y, Math.abs(y.x) > 0.98 ? v(0, 0, 1) : v(1, 0, 0))
  x.normalize()
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, v().crossVectors(x, y)))
}

function segment(mesh, a, b, forward, length) {
  mesh.position.copy(a)
  const axis = v().subVectors(b, a)
  mesh.scale.y = axis.length() / length
  frame(mesh, axis, forward)
}

// Two-link IK uses the knee or elbow pole projected onto the bending plane.
// Keeping the end effector fixed prevents the blade sliding out of the gloves.
function limb(parts, a, b, pole, forward, upper, lower) {
  const line = v().subVectors(b, a)
  const d = Math.max(0.0001, line.length())
  line.multiplyScalar(1 / d)
  const along = clamp((d * d + upper * upper - lower * lower) / (2 * d), 0.001, d - 0.001)
  const height = Math.sqrt(Math.max(0.00008, upper * upper - along * along))
  pole.addScaledVector(line, -pole.dot(line)).normalize()
  const mid = v().copy(a).addScaledVector(line, along).addScaledVector(pole, height)
  segment(parts[0], a, mid, forward, upper)
  segment(parts[1], mid, b, forward, lower)
}

function marker(parent, y = 0) {
  if (!parent) return null
  const node = new Object3D()
  node.position.y = y
  parent.add(node)
  return node
}

function leg(rig, i, x, lift, z, yaw, pitch = 0) {
  const side = i * 2 - 1,
    shoe = rig.legs[i][2]
  shoe.rotation.set(pitch, yaw, 0, 'YXZ')
  shoe.position.set(x, 0.095 + lift + Math.max(0, -0.145 * Math.sin(pitch)), z)
  const hip = v(side * 0.098, 0, 0)
    .applyQuaternion(rig.torso.quaternion)
    .add(rig.torso.position)
  const front = v(-Math.sin(yaw), 0, -Math.cos(yaw))
  limb(rig.legs[i], hip, shoe.position, v().copy(front), front, 0.439, 0.435)
}

function body(rig, x, y, z, yaw, lean, roll, look, tilt, headRoll = 0) {
  rig.torso.position.set(x, y, z)
  rig.torso.rotation.set(lean, yaw, roll, 'YXZ')
  rig.head.position.set(0, 0.68, -0.029).applyQuaternion(rig.torso.quaternion).add(rig.torso.position)
  rig.head.rotation.set(tilt, look, headRoll, 'YXZ')
}

function arm(rig, i, target, pole, bat = null) {
  const [, , hand] = rig.arms[i]
  const sign = i * 2 - 1
  const shoulder = v(sign * 0.193, 0.47, 0)
    .applyQuaternion(rig.torso.quaternion)
    .add(rig.torso.position)
  if (!bat) {
    const reach = v().subVectors(target, shoulder)
    if (reach.lengthSq() > 0.68 ** 2) target = reach.setLength(0.68).add(shoulder)
  }
  if (i) rig.hand.position.copy(target)
  limb(rig.arms[i], shoulder, target, pole, v(0, 0, -1).applyQuaternion(rig.torso.quaternion), 0.315, 0.348)
  if (hand) {
    hand.position.copy(target)
    if (bat) hand.quaternion.copy(bat.quaternion)
    else hand.quaternion.copy(rig.arms[i][1].quaternion)
  }
}

// Cubic interpolation in the short bat and bowling clips. Key times include
// the exact instant of contact/release to keep the ball locked to the rig.
function curve(t, keys) {
  let k = 1
  while (k < keys.length - 1 && t > keys[k][0]) k++
  const a = keys[Math.max(0, k - 2)],
    b = keys[k - 1],
    c = keys[k],
    d = keys[Math.min(keys.length - 1, k + 1)]
  const u = clamp((t - b[0]) / (c[0] - b[0]))
  return v().set(
    ...[1, 2, 3].map((i) => {
      const m = ((c[i] - a[i]) * (c[0] - b[0])) / (c[0] - a[0])
      const n = ((d[i] - b[i]) * (c[0] - b[0])) / (d[0] - b[0])
      return mix(b[i], c[i], smooth(u)) + u * (1 - u) * ((1 - u) * m - u * n)
    }),
  )
}

function hold(rig, grip, blade, faceAngle = 0) {
  const bat = rig.bat
  blade.normalize()
  // Keep both the handle and the willow outside the helmet as the wrists
  // roll over. This matters most for a pull finishing over the left shoulder.
  const away = v().subVectors(grip, rig.head.position)
  away.addScaledVector(blade, clamp(-away.dot(blade), -0.13, 0.73))
  const clearance = away.length()
  if (clearance < 0.184) grip.addScaledVector(away, 0.184 / Math.max(clearance, 0.001) - 1)
  // Constrain both wrists to a comfortable reach during the follow-through.
  for (let i = 0; i < 2; i++) {
    const s = 2 * i - 1
    const centre = v(s * 0.193, 0.47, 0)
      .applyQuaternion(rig.torso.quaternion)
      .add(rig.torso.position)
      .addScaledVector(blade, -s * 0.056)
    const reach = v().subVectors(grip, centre)
    if (reach.lengthSq() > 0.683 ** 2) grip.copy(reach.setLength(0.683)).add(centre)
  }
  grip.y = Math.max(grip.y, 0.006 - 0.735 * blade.y)
  bat.position.copy(grip)
  const up = v().copy(blade).negate()
  frame(bat, up, v().crossVectors(v(Math.cos(faceAngle), 0, Math.sin(faceAngle)), up))
  for (let i = 0; i < 2; i++) {
    const wrist = v()
      .copy(grip)
      .addScaledVector(blade, (i * 2 - 1) * 0.056)
    arm(rig, i, wrist, i ? v(0.65, -0.48, 1) : v(-0.6, 0.12, -1), bat)
  }
}

function batting(rig, t, opts, breath) {
  const { type = 'drive', loft = false, contact } = opts
  const aim = clamp(opts.aim || 0, -2.75, 2.75)
  const cross = type === 'cut' || type === 'pull' || type === 'sweep'
  const block = type === 'defend'
  const x = clamp(contact?.x ?? 0.32, -0.56, 1.28)
  const y = clamp(contact?.y ?? 0.45, 0.036, 1.96)
  const z = clamp(contact?.z ?? -0.65, -0.95, -0.33)
  const high = ramp(y, 0.46, 1.26)
  const low = (1 - ramp(y, 0.06, 0.42)) * (type === 'sweep' ? 1.28 : 1)
  const shift = clamp((x - 0.32) * 0.7, -0.32, 0.3 + 0.071 * high)
  const stride = ramp(t, 0.135, 0.415),
    hit = ramp(t, 0.29, 0.47),
    follow = ramp(t, 0.45, 0.71)
  const turn = block ? 0.29 : 0.98 + (cross ? 0.41 : 0)
  const back = Math.sin(PI * ramp(t, 0, 0.425))
  const tap = Math.max(0, -breath) ** 4
  body(
    rig,
    shift * stride * 0.8,
    0.845 +
      breath * 0.008 -
      tap * 0.024 +
      back * 0.023 -
      (0.04 + 0.135 * low - 0.048 * high) * stride +
      follow * (0.054 + 0.081 * low),
    -0.015 + back * 0.046 - (0.139 - 0.236 * high) * stride,
    -1.19 - back * 0.185 + hit * (0.38 + 0.23 * high) + follow * (turn - aim * 0.32),
    -0.33 - back * 0.07 - hit * (0.12 + 0.16 * low - 0.34 * high) + follow * (0.33 - 0.22 * high),
    -0.047 + hit * 0.03 + follow * 0.08,
    -0.15 - Math.atan2(x - 0.32, 1.75) * hit + follow * (0.13 - aim * 0.69),
    -0.16 - hit * (0.23 - high * 0.43) + follow * (0.45 - high * 0.35 + (loft ? 0.2 : 0)),
    0.075 * (1 - follow),
  )
  leg(
    rig,
    0,
    shift * stride - 0.047,
    0.068 * Math.sin(PI * stride),
    -0.246 - (0.247 - 0.125 * high) * stride,
    -0.83 + stride * 0.65,
  )
  leg(
    rig,
    1,
    0.03 + shift * stride * 0.35,
    0,
    0.224,
    -1.46 + hit * 0.32 + follow * 0.58,
    -0.31 * follow - 0.13 * hit,
  )

  // The sweet spot moves down the blade for yorkers. On high balls rotate
  // towards a horizontal bat, with the hands inside the ball.
  const down = mix(cross ? 0.62 : 0.82, 0.055, high) + 0.18 * low - 0.634 * ramp(y, 1.45, 1.99)
  const outward = clamp((x - 0.265 - shift * 0.77) * 1.55 + high * 0.31, -0.74, 0.87)
  const strike = v(
    outward,
    -down,
    -Math.sqrt(Math.max(0.12, 1 - down * down - outward * outward)),
  ).normalize()
  const spot = mix(
    0.56 + 0.15 * Math.min(1, low),
    mix(0.36, 0.584, ramp(x, 0.06, 1)) + 0.062 * ramp(y, 1.75, 1.96),
    high,
  )
  const hands = v(x, y, z).addScaledVector(strike, -spot)
  const settle = Math.sin(t * PI * 2) * 0.025
  const cut = type === 'cut',
    across = Math.sin(aim)
  const endX = block ? hands.x : -0.26 + 0.36 * across + (cut ? 0.28 : 0)
  const endY = block ? hands.y + 0.09 : 1.53 + (loft ? 0.24 : 0) - 0.21 * low
  const endZ = block ? hands.z : -0.426 - 0.098 * Math.cos(aim)
  const grip = curve(t, [
    [0, 0.397, 0.812 + breath * 0.023 - tap * 0.092, 0.039 + breath * 0.044],
    [0.14, 0.44, 0.933, 0.17],
    [0.297, 0.48 + shift * 0.32, 1.061 + 0.14 * high, 0.202],
    [0.382, mix(hands.x, 0.47, 0.51), mix(hands.y, 1.02 + 0.26 * high, 0.34), mix(hands.z, 0.18, 0.47)],
    [0.45, hands.x, hands.y, hands.z],
    [
      0.548,
      mix(hands.x, endX, 0.45),
      mix(hands.y, endY, block ? 0.76 : 0.36),
      block ? hands.z - 0.043 : -0.765,
    ],
    [0.724, endX, endY, endZ],
    [1, endX + 0.065, endY - 0.081, endZ + 0.047],
  ])
  const direction = curve(t, [
    [0, 0.078, -0.861, 0.486 + breath * 0.172],
    [0.105, 0.174, -0.561, 0.82],
    [0.253, 0.131, 0.545, 0.84],
    [0.313, 0.153, 0.479, 0.864],
    [0.39, 0.21 + 0.51 * high, -0.551 + 0.5 * high, 0.716],
    [0.45, strike.x, strike.y, strike.z],
    [
      0.509,
      block ? strike.x : 0.71 * across,
      block ? strike.y : -0.22 + 0.22 * high,
      block ? strike.z : -0.86,
    ],
    [0.599, block ? strike.x : -0.55 + 0.8 * across, block ? strike.y : 0.487, block ? strike.z : -0.46],
    [0.739, block ? strike.x : -0.63 + 0.55 * across, block ? strike.y : 0.825, block ? strike.z : 0.349],
    [1, block ? strike.x : -0.58 + 0.55 * across, block ? strike.y : 0.61, block ? strike.z : 0.64],
  ])
  hold(rig, grip, direction, aim * hit * 0.59 - 0.34 * back + settle)
}

// The right arm describes a full circle behind the body in the delivery
// stride. The left arm leads the chest, then pulls down towards the hip.
const release = [
  [0, 0.22, 1.24, -0.41],
  [0.2, 0.166, 1.355, -0.392],
  [0.354, 0.31, 1.087, -0.362],
  [0.464, 0.398, 0.835, 0.149],
  [0.561, 0.399, 1.212, 0.573],
  [0.64, 0.329, 1.832, 0.423],
  [0.72, 0.25, 2.18, -0.25],
  [0.783, 0.068, 1.657, -0.934],
  [0.865, -0.154, 0.911, -0.836],
  [1, -0.039, 0.77, -0.425],
]
const guide = [
  [0, -0.192, 1.17, -0.406],
  [0.24, -0.25, 1.44, -0.494],
  [0.411, -0.197, 1.876, -0.431],
  [0.509, -0.169, 1.957, -0.428],
  [0.62, -0.344, 1.522, -0.56],
  [0.72, -0.325, 0.933, -0.26],
  [0.845, -0.487, 1.098, 0.19],
  [1, -0.428, 0.979, -0.225],
]
function runnerBody(phase) {
  return [
    0,
    0.884 - 0.042 * Math.cos(phase * 2),
    0,
    0.264 * Math.cos(phase),
    -0.282,
    0.052 * Math.sin(phase),
    0,
    -0.018,
    0,
  ]
}

function runnerFoot(phase, i) {
  const a = phase + i * PI,
    d = Math.cos(a),
    kick = Math.max(0, Math.sin(a))
  return [(2 * i - 1) * 0.097, 0.232 * kick, 0.423 * d, 0, -0.913 * kick - 0.211 * Math.max(0, d)]
}

function runnerWrist(phase, i) {
  const d = Math.cos(phase + i * PI)
  return v((2 * i - 1) * (0.245 + 0.06 * d), 1.077 + 0.29 * d, -0.215 - 0.39 * d)
}

function bowling(rig, t, { runPhase }) {
  // Blend the anchors before solving the limbs. The front foot plants ahead
  // of the body, then moves back in local space as the bowler moves over it.
  const phase = (runPhase ?? 0) * 2 * PI
  const run = runPhase == null ? 0 : 1 - ramp(t, 0, 0.206) + ramp(t, 0.86, 1)
  const blend = (a, b) => a.map((x, i) => mix(x, b[i], run))
  const load = ramp(t, 0, 0.434),
    plant = ramp(t, 0.43, 0.71),
    finish = ramp(t, 0.715, 1)
  const bound = Math.sin(PI * load),
    roll = Math.sin(PI * ramp(t, 0.503, 0.914))
  body(
    rig,
    ...blend(
      [
        0.086 * roll,
        0.9 + bound * 0.145 + 0.102 * plant - 0.207 * finish,
        -0.026 - 0.048 * plant - 0.161 * finish,
        -0.179 - 0.98 * load + 1.065 * plant + 0.732 * finish,
        -0.153 + 0.22 * bound - 0.11 * plant - 0.403 * finish,
        0.287 * roll,
        -0.067,
        -0.052 - finish * 0.171,
        0.111 * roll,
      ],
      runnerBody(phase),
    ),
  )
  const frontStep = -0.429 + 0.79 * clamp((t - 0.623) / 0.174)
  leg(
    rig,
    0,
    ...blend(
      [
        -0.112,
        0.447 * Math.sin(PI * ramp(t, 0, 0.634)),
        mix(0.129, frontStep, ramp(t, 0.035, 0.578)),
        -0.215 - 0.27 * bound,
        -0.3 * bound - 0.38 * finish,
      ],
      runnerFoot(phase, 0),
    ),
  )
  leg(
    rig,
    1,
    ...blend(
      [
        0.092,
        0.065 * bound + 0.362 * Math.sin(PI * finish),
        -0.197 + 0.437 * load + 0.215 * finish,
        -0.097 - 0.66 * load + 0.623 * plant,
        -0.112 - 0.66 * plant + 0.38 * finish,
      ],
      runnerFoot(phase, 1),
    ),
  )
  arm(
    rig,
    0,
    curve(t, guide).lerp(runnerWrist(phase, 0), run),
    v(-1, -0.26, 0.65).lerp(v(-0.16, -1, 0.98), run),
  )
  const ball = curve(t, release).lerp(runnerWrist(phase, 1), run)
  // The ball sits out towards the fingertips, just beyond the palm.
  const palm = v()
    .copy(ball)
    .lerp(rig.torso.position, 0.034 * (1 - run))
  arm(rig, 1, palm, v(1, -0.398, 0.419).lerp(v(0.16, -1, 0.98), run))
  rig.hand.position.copy(ball)
}

function running(rig, t) {
  const phase = t * 2 * PI
  body(rig, ...runnerBody(phase))
  for (let i = 0; i < 2; i++) {
    leg(rig, i, ...runnerFoot(phase, i))
    arm(rig, i, runnerWrist(phase, i), v(0.16 * (2 * i - 1), -1, 0.98))
  }
  if (rig.bat) {
    rig.bat.position.copy(rig.hand.position)
    frame(rig.bat, v(-0.36, 0.789, -0.53), v(0, 0, 1))
  }
}

function fielding(rig, role, action, t, opts) {
  const ready = action === 'ready',
    take = action === 'catch',
    send = action === 'throw',
    call = action === 'appeal'
  const celebrate = action === 'celebrate',
    out = action === 'out'
  const keeper = role === 'keeper',
    official = role === 'umpire'
  const reach = take ? ramp(t, 0, 0.55) : 0
  const catchY = clamp((opts.height ?? 0.74) + 0.45, 0.077, 2.35)
  const jump = reach * Math.max(0, catchY - 1.85)
  const squat = ready || take ? mix(keeper ? 0.289 : 0.145, 0.425 * (1 - ramp(catchY, 0.04, 1.16)), reach) : 0
  const open = ready || take ? 0.31 : 0.168
  const side = opts.side || 0
  const lift = call || celebrate ? ramp(t, 0, 0.35) : 0
  const bounce = Math.sin(t * 2.75) * 0.009
  const wind = send ? Math.sin(PI * ramp(t, 0, 0.72)) : 0
  const forward = send ? ramp(t, 0.419, 0.884) : 0
  body(
    rig,
    reach * 0.117 * side,
    0.941 - squat + jump + bounce - 0.067 * forward,
    -reach * 0.094,
    -0.75 * wind + 0.578 * forward,
    -0.058 - squat * (1.82 + 0.88 * reach) - 0.304 * forward - (out ? 0.293 : 0),
    -0.17 * side * reach,
    0.051 * Math.sin(t * 1.934),
    -0.078 - (out ? 0.612 : 0) + lift * 0.32 + reach * (catchY - 1.25) * 0.45,
    0.119 * lift,
  )
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    leg(
      rig,
      i,
      s * open,
      jump,
      s * (0.056 + (send ? 0.233 : 0)),
      -s * (0.143 + squat * 0.374),
      i ? -0.23 * forward : 0,
    )
    let hand
    if (take || ready) {
      hand = v(
        s * (take ? 0.057 : 0.226) + reach * 0.228 * side,
        mix(0.822 - squat * 1.52, catchY, reach),
        -0.378 - reach * 0.24,
      )
    } else if (call || celebrate) {
      hand = v(s * (0.261 + 0.284 * lift), 0.816 + 1.103 * lift, -0.273 - 0.108 * lift)
    } else if (send && i) {
      hand = curve(t, [
        [0, 0.19, 0.99, -0.345],
        [0.346, 0.34, 1.658, 0.424],
        [0.56, 0.315, 1.947, 0.044],
        [0.72, 0.221, 1.543, -0.764],
        [1, -0.127, 0.973, -0.475],
      ])
    } else if (send) {
      hand = v(-0.272, 0.884 + 0.543 * wind, -0.295 - 0.446 * wind)
    } else if (official) {
      hand = v(s * 0.025, 1.086, -0.225)
    } else {
      hand = v(s * 0.261, 0.807 + 0.037 * Math.sin(t * 3 + s), -0.126)
    }
    arm(rig, i, hand, v(s, -0.266, 0.753))
  }
  if (rig.bat) {
    rig.bat.position.copy(rig.hand.position)
    frame(rig.bat, v(-0.178, 0.866, -0.48), v(0, 0, 1))
  }
}

const signals = new Set(['six', 'four', 'wide', 'noBall', 'legBye', 'dismiss'])

function signal(rig, action, t) {
  const lift = ramp(t, 0, 0.4)
  const knee = action === 'legBye' ? lift : 0
  const sweep = action === 'four' ? Math.cos(2 * PI * ramp(t, 0.32, 1)) : 0
  body(
    rig,
    -0.098 * knee,
    0.941 - 0.036 * knee,
    0,
    -0.17 * sweep * lift,
    -0.058 - 0.19 * knee,
    0.04 * knee,
    0,
    -0.078 - 0.157 * knee,
  )
  leg(rig, 0, -0.168, 0, -0.056, 0.143)
  leg(rig, 1, 0.168, 0.393 * knee, 0.056 - 0.385 * knee, -0.143, -0.283 * knee)
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1
    const wrist = v(side * 0.025, 1.086, -0.225)
    let target = v(side * 0.247, 0.795, -0.113)
    if (action === 'six') target.set(side * 0.281, 2.074, -0.105)
    else if (action === 'wide' || (action === 'noBall' && i)) target.set(side * 0.862, 1.41, -0.032)
    else if (action === 'legBye' && i) target.copy(rig.legs[1][1].position).add(v(0.032, 0.052, -0.042))
    else if (action === 'dismiss' && i) target.set(0.294, 1.894, -0.346)
    else if (action === 'four' && i)
      target.set(0.18 + 0.45 * sweep, 1.361, -0.345 - 0.129 * (1 - sweep * sweep))
    wrist.lerp(target, lift)
    if (action === 'six' || (action === 'dismiss' && i)) {
      wrist.x += side * 0.23 * Math.sin(PI * lift)
      wrist.z -= 0.28 * Math.sin(PI * lift)
    }
    arm(rig, i, wrist, v(side * 0.83, -1, 0.19))
  }
  if (action === 'dismiss') {
    const hand = rig.arms[1][2]
    hand.quaternion.slerp(identity, lift)
    rig.finger.visible = lift > 0.48
    rig.finger.scale.y = ramp(lift, 0.45, 0.94)
  }
}

function salute(rig, t) {
  const lift = ramp(t, 0, 0.43)
  const scan = ramp(t, 0.42, 1)
  const reach = Math.sin(PI * lift)
  body(
    rig,
    -0.028 * lift,
    0.941,
    0,
    -0.29 * lift + 0.31 * scan,
    -0.058 + 0.098 * lift,
    0.048 * lift,
    -0.85 * lift + 1.085 * scan,
    -0.078 + 0.275 * lift - 0.136 * Math.sin(PI * scan),
  )
  leg(rig, 0, -0.168, 0, -0.056, 0.143)
  leg(rig, 1, 0.168, 0, 0.056, -0.143)
  arm(rig, 0, v(-0.261, 0.776 + 0.087 * lift, -0.126), v(-1, -0.266, 0.753))
  const grip = v(
    0.261 + 0.266 * lift + 0.211 * reach,
    0.838 + 0.901 * lift,
    -0.126 - 0.241 * lift - 0.113 * reach,
  )
  arm(rig, 1, grip, v(1, -1, 0.2))
  rig.bat.position.copy(rig.hand.position)
  // Rotate around the outside of the shoulder so the blade clears the cap.
  const arc = 0.2 + lift * 2.58 + scan * 0.133
  frame(rig.bat, v(-Math.sin(arc), Math.cos(arc), -0.48 + 0.59 * lift), v(0.24 * lift, 0, 1))
  if (rig.arms[1][2]) rig.arms[1][2].quaternion.copy(rig.bat.quaternion)
}

const identity = new Quaternion()

export function createPlayer(options = {}) {
  const role = options.role || 'fielder'
  const rig = model({ ...options, role })
  rig.hand = marker(rig.root)
  if (role === 'umpire') rig.finger = rig.root.getObjectByName('raised finger')
  const batTip = marker(rig.bat, -0.73),
    batBase = marker(rig.bat, -0.16)
  function pose(action = 'idle', t = 0, opts = {}) {
    cursor = 0
    if (rig.finger) rig.finger.visible = false
    if (role === 'umpire' && signals.has(action)) signal(rig, action, clamp(t))
    else if (rig.bat && action === 'salute') salute(rig, clamp(t))
    else if (action === 'run') running(rig, t)
    else if (action === 'bowl') bowling(rig, clamp(t), opts)
    else if (rig.bat && (action === 'stance' || action === 'shot')) {
      batting(rig, action === 'stance' ? 0 : clamp(t), opts, action === 'stance' ? Math.sin(3.67 * t) : 0)
    } else fielding(rig, role, action, t, opts)
  }
  pose(rig.bat ? 'stance' : 'idle', 0)
  return { root: rig.root, pose, batTip, batBase, hand: rig.hand }
}
