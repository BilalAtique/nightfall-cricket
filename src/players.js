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

function segment(mesh, a, b, forward, length, side) {
  mesh.position.copy(a)
  const axis = v().subVectors(b, a)
  mesh.scale.y = axis.length() / length
  // A recovering shin can swing past horizontal. Using the knee hinge here
  // prevents a pad from flipping from the front to the back of the leg.
  frame(mesh, axis, side ? v().crossVectors(side, axis) : forward)
}

// Two-link IK uses the knee or elbow pole projected onto the bending plane.
// Keeping the end effector fixed prevents the blade sliding out of the gloves.
function limb(parts, a, b, pole, forward, upper, lower, side) {
  const line = v().subVectors(b, a)
  const d = Math.max(0.0001, line.length())
  line.multiplyScalar(1 / d)
  const along = clamp((d * d + upper * upper - lower * lower) / (2 * d), 0.001, d - 0.001)
  const height = Math.sqrt(Math.max(0.00008, upper * upper - along * along))
  pole.addScaledVector(line, -pole.dot(line)).normalize()
  const mid = v().copy(a).addScaledVector(line, along).addScaledVector(pole, height)
  segment(parts[0], a, mid, forward, upper, side)
  segment(parts[1], mid, b, forward, lower, side)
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
  limb(
    rig.legs[i],
    hip,
    shoe.position,
    v().copy(front),
    front,
    0.439,
    0.435,
    v(Math.cos(yaw), 0, -Math.sin(yaw)),
  )
}

function body(rig, x, y, z, yaw, lean, roll, look, tilt, headRoll = 0) {
  rig.torso.position.set(x, y, z)
  rig.torso.rotation.set(lean, yaw, roll, 'YXZ')
  rig.head.position.set(0, 0.68, -0.029).applyQuaternion(rig.torso.quaternion).add(rig.torso.position)
  rig.head.rotation.set(tilt, look, headRoll, 'YXZ')
}

function arm(rig, i, target, pole, bat = null, elbow) {
  const [, , hand] = rig.arms[i]
  const sign = i * 2 - 1
  const shoulder = v(sign * 0.193, 0.47, 0)
    .applyQuaternion(rig.torso.quaternion)
    .add(rig.torso.position)
  if (!bat) {
    const reach = v().subVectors(target, shoulder)
    if (reach.lengthSq() > 0.68 ** 2) target = reach.setLength(0.68).add(shoulder)
  }
  if (elbow != null) {
    const axis = v().subVectors(target, shoulder).normalize()
    pole.set(Math.cos(elbow), Math.sin(elbow), 0).applyQuaternion(transport.setFromUnitVectors(forward, axis))
  }
  if (i) rig.hand.position.copy(target)
  limb(rig.arms[i], shoulder, target, pole, v(0, 0, -1).applyQuaternion(rig.torso.quaternion), 0.315, 0.348)
  if (hand) {
    hand.position.copy(target)
    if (bat) hand.quaternion.copy(bat.quaternion)
    else hand.quaternion.copy(rig.arms[i][1].quaternion)
    if (!bat && rig.root.name !== 'umpire') hand.rotateY(-sign * 1.35)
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

function hold(rig, grip, blade, faceAngle = 0, elbows) {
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
    const pole = i ? v(0.65, -0.48, 1) : v(-0.6, 0.12, -1)
    arm(rig, i, wrist, pole, bat, elbows?.[i])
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
  const turn = block ? 0.12 : 0.98 + (cross ? 0.41 : 0)
  const back = Math.sin(PI * ramp(t, 0, 0.425))
  const tap = Math.max(0, -breath) ** 4
  body(
    rig,
    shift * stride * 0.8 + 0.029 * tap,
    0.845 +
      breath * 0.008 -
      tap * 0.024 +
      back * 0.023 -
      (0.04 + 0.135 * low - 0.048 * high) * stride +
      follow * (block ? 0.014 : 0.054 + 0.081 * low),
    -0.015 + back * 0.046 - (0.139 - 0.236 * high) * stride,
    -1.19 - back * 0.185 + hit * (0.38 + 0.23 * high) + follow * (turn - aim * 0.32),
    -0.33 -
      back * 0.07 -
      hit * (0.12 + 0.16 * low - 0.34 * high) +
      follow * (block ? 0.04 : 0.33 - 0.22 * high),
    -0.047 + hit * 0.03 + follow * 0.08,
    -0.15 - Math.atan2(x - 0.32, 1.75) * hit + follow * (block ? 0.05 : 0.13 - aim * 0.69),
    -0.16 - hit * (0.23 - high * 0.43) + follow * (block ? -0.092 : 0.45 - high * 0.35 + (loft ? 0.2 : 0)),
    0.075 * (1 - follow),
  )
  leg(
    rig,
    0,
    shift * stride - 0.047 - 0.086 * stride * (1 - high),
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
  const down =
    mix(block ? 0.977 : cross ? 0.62 : 0.82, 0.055, high) + 0.18 * low - 0.634 * ramp(y, 1.45, 1.99)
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
  const endX = block ? hands.x + 0.172 * (1 - ramp(x, -0.35, 0.06)) : -0.26 + 0.36 * across + (cut ? 0.28 : 0)
  const endY = block ? hands.y + 0.012 : 1.53 + (loft ? 0.24 : 0) - 0.21 * low
  const endZ = block ? hands.z : -0.426 - 0.098 * Math.cos(aim)
  const grip = curve(t, [
    [
      0,
      0.397 + 0.068 * Math.max(0, -breath) ** 2,
      0.812 + breath * 0.023 - tap * 0.092,
      0.039 + breath * 0.044,
    ],
    [0.14, 0.44, 0.933, 0.17],
    [0.297, 0.48 + shift * 0.32, (block ? 0.946 : 1.061) + 0.14 * high, block ? 0.071 : 0.202],
    [
      0.382,
      mix(hands.x, 0.47, 0.51) + 0.105 + 0.067 * (1 - ramp(x, -0.022, 0.26)),
      mix(hands.y, 1.02 + 0.26 * high, 0.34),
      mix(hands.z, 0.18, 0.47),
    ],
    [0.45, hands.x, hands.y, hands.z],
    [
      0.548,
      mix(hands.x, endX, 0.45),
      mix(hands.y, endY, block ? 0.76 : 0.36),
      block ? hands.z - 0.021 : -0.765,
    ],
    [0.724, endX, endY, endZ],
    [1, endX + 0.065, endY - 0.081, endZ + 0.047],
  ])
  const direction = curve(t, [
    [0, 0.078, -0.861, 0.486 + breath * 0.172],
    [0.105, 0.174, -0.561, 0.82],
    [0.253, 0.131, block ? -0.42 : 0.545, 0.84],
    [0.313, 0.153, block ? -0.637 : 0.479, block ? 0.745 : 0.864],
    [0.39, 0.303 + 0.455 * high, (block ? -0.811 : -0.551) + 0.5 * high, block ? 0.462 : 0.716],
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
  const angle = aim * hit * 0.59 - 0.34 * back + settle
  hold(rig, grip, direction, angle)
  return angle
}

function elbowAngles(rig) {
  return rig.arms.map(([upper, lower]) => {
    const axis = v(0, 0.348 * lower.scale.y, 0)
      .applyQuaternion(lower.quaternion)
      .add(lower.position)
      .sub(upper.position)
      .normalize()
    const pole = v().subVectors(lower.position, upper.position)
    pole.applyQuaternion(transport.setFromUnitVectors(axis, forward))
    return Math.atan2(pole.y, pole.x)
  })
}

// A missed stroke can end at any point in its follow-through. Capture its
// targets once per evaluation so replays can seek in either direction.
function finishOfShot(rig, opts, release) {
  // Lock the elbow twist to the end of the recovery. Recalculating it from
  // each moving wrist can flip a bent elbow as the hands pass the shoulder.
  if (!rig.recovered) {
    advance(rig, 0.67, {}, true)
    rig.recovered = elbowAngles(rig)
  }
  const angle = batting(rig, clamp(opts.fromShot), opts, 0)
  const { torso, head, bat } = rig
  return {
    angle,
    elbows: elbowAngles(rig).map((start, i) => {
      const turn = rig.recovered[i] - start
      return start + release * Math.atan2(Math.sin(turn), Math.cos(turn))
    }),
    body: [
      torso.position.x,
      torso.position.y,
      torso.position.z,
      torso.rotation.y,
      torso.rotation.x,
      torso.rotation.z,
      head.rotation.y,
      head.rotation.x,
      head.rotation.z,
    ],
    shoes: rig.legs.map(([, , shoe]) => [
      shoe.position.x,
      shoe.position.y - 0.095 - Math.max(0, -0.145 * Math.sin(shoe.rotation.x)),
      shoe.position.z,
      shoe.rotation.y,
      shoe.rotation.x,
    ]),
    grip: v().copy(bat.position),
    blade: v(0, -1, 0).applyQuaternion(bat.quaternion),
  }
}

// Two short skips to attack spin. The caller moves the root by
// distance * smooth(t) along the pitch over 0.53 seconds. Footfalls are
// specified in pitch space so planted boots stay fixed during acceleration.
function advance(rig, t, opts, retreat) {
  const u = retreat ? 1 - t : t
  const distance = opts.distance ?? 1.18
  const release = ramp(t, 0, 0.67)
  const shot = retreat && opts.fromShot != null && release < 1 ? finishOfShot(rig, opts, release) : null
  if (shot && !t) return
  const motion = Math.sin(PI * u)
  const bounce = Math.sin(PI * 4 * u - 1.34) * motion
  const trunk = [
    0.026 * bounce,
    0.845 + 0.037 * bounce - 0.021 * motion,
    -0.015 + (retreat ? 0.04 : -0.07) * motion,
    -1.19 + 0.207 * motion,
    -0.33 + (retreat ? 0.135 : -0.027) * motion,
    -0.047 + 0.059 * motion,
    -0.15 + 0.102 * motion,
    -0.16 + 0.06 * motion,
    0.075 - 0.042 * motion,
  ]
  if (shot) trunk.forEach((x, i) => (trunk[i] = mix(shot.body[i], x, release)))
  if (shot) trunk[1] -= 0.132 * Math.sin(PI * ramp(t, 0, 0.37))
  body(rig, ...trunk)

  for (let i = 0; i < 2; i++) {
    // In reverse the rear shoe clears the popping crease in flight, then
    // grounds behind the line at t = 0.82. This also times stumpings.
    const first = i ? ramp(u, 0.18, 0.605) : ramp(u, 0.008, 0.416)
    const second = i ? ramp(u, 0.7, 0.986) : ramp(u, 0.505, 0.874)
    const anchor = i ? 0.736 : 0.546
    const step = first * anchor + second * (1 - anchor)
    const lift = Math.sin(PI * first) + Math.sin(PI * second)
    const target = [
      i ? 0.03 + 0.044 * lift : -0.047 - 0.024 * lift,
      (i ? 0.106 : 0.087) * lift,
      i ? 0.224 : -0.246,
      i ? -1.46 + 0.19 * lift : -0.83 + 0.34 * lift,
      -0.21 * lift,
    ]
    if (shot) target.forEach((x, k) => (target[k] = mix(x, shot.shoes[i][k], second)))
    target[2] += (smooth(u) - step) * distance
    leg(rig, i, ...target)
  }

  const grip = v(0.397 + 0.057 * motion, 0.812 + 0.15 * motion + 0.032 * bounce, 0.039 + 0.077 * motion)
  const blade = v(0.078 + 0.15 * motion, -0.861 + 0.56 * motion, 0.486 + 0.407 * motion)
  if (shot) {
    // Bring the handle around the front of the body, clear of the helmet.
    const arc = Math.sin(PI * release)
    grip.lerp(shot.grip, 1 - release)
    grip.x += 0.265 * arc
    blade.lerp(shot.blade, 1 - release)
    if (opts.type === 'defend') {
      grip.y += 0.14 * arc
      grip.z -= 0.384 * arc
      blade.y -= 0.445 * arc
    } else {
      // Clear the face grille before lowering the blade behind the body.
      blade.x += 0.37 * arc
      blade.y += 0.38 * arc
      blade.z -= 0.91 * Math.sin(PI * ramp(t, 0, 0.56))
      grip.y -= 0.298 * Math.sin(PI * ramp(t, 0, 0.535))
      grip.z -= 0.24 * arc + 0.328 * Math.sin(PI * ramp(t, 0, 0.38))
    }
    blade.x += 0.31 * arc
  }
  hold(rig, grip, blade, shot ? shot.angle * (1 - release) : 0, shot?.elbows)
}

// Local metres from the final guard, over 3.2 seconds. The caller applies
// the root's signed scale to these offsets, including for left-handers.
export function walkInOffset(t) {
  if (t >= 0.73) return { x: 0, z: 0 }
  const u = clamp(t / 0.73)
  return {
    x: -0.7 * (1 - ramp(u, 0.46, 1)),
    z: 2.45 * (u < 0.8 ? 1 - u / 0.9 : (1 - u) ** 2 / 0.36),
  }
}

// Each shoe remains at its pitch coordinate until the other foot lands.
// [lift-off, landing, x, z, yaw] in the same frame as walkInOffset.
const walkSteps = [
  [
    [0, 0, -0.797, 2.65, 0.06],
    [0.035, 0.17, -0.795, 1.57, 0.06],
    [0.315, 0.45, -0.55, 0.47, -0.49],
    [0.595, 0.73, -0.047, -0.246, -0.83],
  ],
  [
    [0, 0, -0.597, 2.218, -0.06],
    [0.175, 0.31, -0.568, 1.04, -0.17],
    [0.455, 0.59, 0.03, 0.224, -1.46],
  ],
]

function walkIn(rig, t) {
  if (t >= 0.78) {
    // Dip the shoulder and ground the toe, then join stance at zero breath.
    batting(rig, 0, {}, -(Math.sin((PI * (t - 0.78)) / 0.22) ** 2))
    return
  }
  const offset = walkInOffset(t)
  const phase = (PI * (t - 0.03)) / 0.14
  const stride = Math.cos(phase)
  const turn = ramp(t, 0.34, 0.73)
  const settle = ramp(t, 0.52, 0.78)
  const walk = 1 - settle
  body(
    rig,
    0.025 * Math.sin(phase) * walk,
    mix(0.902 - 0.025 * Math.cos(phase * 2), 0.845, settle) - 0.024 * Math.sin(PI * settle),
    -0.015 * settle,
    -1.19 * turn + 0.09 * walk * stride,
    mix(-0.082, -0.33, settle),
    -0.047 * settle - 0.025 * walk * Math.sin(phase),
    -0.15 * settle - 0.47 * Math.sin(PI * ramp(t, 0.17, 0.78)),
    -0.058 - 0.102 * settle - 0.33 * Math.sin(PI * ramp(t, 0.36, 0.78)),
    0.075 * settle,
  )
  for (let i = 0; i < 2; i++) {
    const steps = walkSteps[i]
    let j = 1
    while (j < steps.length - 1 && t > steps[j][1]) j++
    const a = steps[j - 1],
      b = steps[j]
    const step = clamp((t - b[0]) / (b[1] - b[0]))
    const u = smooth(step)
    const lift = Math.sin(PI * step)
    leg(
      rig,
      i,
      mix(a[2], b[2], u) - offset.x,
      0.082 * lift ** 1.45,
      mix(a[3], b[3], u) - offset.z,
      mix(a[4], b[4], u),
      -0.4 * Math.sin(1.7 * PI * step) * lift,
    )
  }

  // Carry one-handed, turning the blade through vertical as the top hand
  // comes across to take the handle. The wrists meet at the stance grip.
  const join = ramp(t, 0.43, 0.715)
  const grip = v(0.323 + 0.088 * turn, 0.88 + 0.025 * stride, -0.071 - 0.127 * stride).lerp(
    v(0.397, 0.812, 0.039),
    settle,
  )
  grip.x += 0.056 * Math.sin(PI * settle)
  const blade = v(0.175, -0.72 + 0.1 * stride, -0.58 - 0.09 * stride)
    .lerp(v(0.078, -0.861, 0.486), ramp(t, 0.48, 0.78))
    .normalize()
  const up = v().copy(blade).negate()
  rig.bat.position.copy(grip)
  frame(rig.bat, up, v().crossVectors(v(1, 0, 0), up))
  arm(rig, 1, v().copy(grip).addScaledVector(blade, 0.056), v(0.65, -0.48, 1), rig.bat)
  const free = v(-0.274, 0.804 + 0.052 * stride, -0.104 + 0.19 * stride).lerp(
    v().copy(grip).addScaledVector(blade, -0.056),
    join,
  )
  free.z -= 0.25 * Math.sin(PI * join)
  arm(rig, 0, free, v(-0.6, -0.42, 0.79).lerp(v(-0.6, 0.12, -1), join))
  const glove = rig.arms[0][2]
  if (glove) {
    glove.rotation.set(0.8 - 0.36 * stride, 0.28, -0.1)
    glove.quaternion.slerp(rig.bat.quaternion, join)
  }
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
// Spin starts from cupped hands, delays the bowling arm, and unwinds the
// trunk over a braced front leg. Both clips use the same release coordinates.
const spinRelease = [
  [0, 0.24, 1.25, -0.36],
  [0.21, 0.074, 1.358, -0.357],
  [0.34, 0.136, 1.346, -0.396],
  [0.476, 0.278, 0.973, -0.013],
  [0.552, 0.361, 1.002, 0.45],
  [0.625, 0.421, 1.607, 0.498],
  [0.682, 0.41, 2.055, 0.09],
  [0.72, 0.25, 2.18, -0.25],
  [0.79, -0.144, 1.674, -0.753],
  [0.89, -0.387, 1.163, -0.514],
  [1, -0.144, 0.91, -0.228],
]
const spinGuide = [
  [0, -0.18, 1.24, -0.34],
  [0.21, -0.036, 1.356, -0.34],
  [0.33, -0.007, 1.358, -0.38],
  [0.46, -0.148, 1.77, -0.476],
  [0.565, -0.142, 1.931, -0.437],
  [0.65, -0.299, 1.454, -0.51],
  [0.72, -0.249, 1.029, -0.202],
  [0.81, -0.481, 1.19, 0.123],
  [1, -0.364, 1.077, -0.21],
]

function runnerBody(phase, approach) {
  const twist = Math.cos(phase)
  if (approach)
    return [
      -0.013 * Math.sin(phase),
      0.929 + 0.019 * Math.cos(phase * 2),
      0,
      -0.104 * twist,
      -0.102,
      0.02 * Math.sin(phase),
      0,
      -0.025,
      0,
    ]
  return [
    -0.025 * Math.sin(phase),
    0.909 + 0.035 * Math.cos(phase * 2),
    0,
    -0.195 * twist,
    -0.246 + 0.034 * Math.cos(2 * phase),
    -0.047 * Math.sin(phase),
    0.04 * twist,
    -0.052,
    0.023 * Math.sin(phase),
  ]
}

// (fore/aft, clearance, pitch). The grounded section has nearly constant
// velocity. The recovery passes high behind before the knee drives forward.
const gait = [
  [0, 0.484, 0.106, -1.08],
  [0.12, 0.39, 0.268, -1.36],
  [0.235, 0.096, 0.272, -0.902],
  [0.36, -0.236, 0.18, -0.537],
  [0.49, -0.414, 0.072, -0.109],
  [0.578, -0.387, 0.002, 0.072],
  [0.682, -0.135, 0, 0],
  [0.787, 0.14, 0, -0.078],
  [0.891, 0.397, 0.012, -0.515],
  [1, 0.484, 0.106, -1.08],
]
function runnerFoot(phase, i, approach) {
  const s = i * 2 - 1
  const t = fraction(phase / (2 * PI) + i * 0.5)
  const foot = curve(t, gait)
  if (approach) foot.multiplyScalar(0.5)
  return [s * (0.092 + 0.038 * foot.y), Math.max(0, foot.y), foot.x, -s * 0.035, foot.z]
}
const fraction = (t) => t - Math.floor(t)

function runnerWrist(phase, i, approach) {
  const d = Math.cos(phase + i * PI - 0.17)
  if (approach) return v((2 * i - 1) * 0.062, 1.23 + 0.06 * d, -0.34 - 0.037 * d)
  return v((2 * i - 1) * (0.231 - 0.055 * d), 1.101 + 0.245 * d, -0.28 - 0.285 * d)
}

function bowling(rig, t, { runPhase, spin = false }) {
  const phase = (runPhase ?? 0) * 2 * PI
  const approach = spin && runPhase < 0
  const run = runPhase == null ? 0 : 1 - ramp(t, 0, 0.206) + ramp(t, 0.86, 1)
  const blend = (a, b) => a.map((x, i) => mix(x, b[i], run))
  const load = ramp(t, 0, 0.434),
    plant = ramp(t, 0.43, 0.71),
    finish = ramp(t, 0.715, 1)
  const bound = Math.sin(PI * load),
    roll = Math.sin(PI * ramp(t, 0.503, 0.914))
  const pivot = spin ? Math.sin(PI * ramp(t, 0.198, 0.72)) : 0
  const snap = spin ? ramp(t, 0.72, 0.914) : 0
  body(
    rig,
    ...blend(
      [
        0.086 * roll - 0.073 * pivot,
        0.9 + bound * (spin ? 0.069 : 0.145) + 0.102 * plant - 0.207 * finish + 0.045 * pivot,
        -0.026 - 0.048 * plant - 0.161 * finish - 0.047 * pivot,
        -0.179 - 0.98 * load + 1.065 * plant + 0.732 * finish - 0.414 * pivot + 0.367 * snap,
        -0.153 + 0.22 * bound - 0.11 * plant - 0.403 * finish + 0.142 * pivot + 0.18 * snap,
        0.287 * roll - 0.172 * pivot,
        -0.067,
        -0.052 - finish * 0.171,
        0.111 * roll,
      ],
      runnerBody(phase, approach),
    ),
  )
  const frontStep = spin
    ? -0.266 + 0.51 * clamp((t - 0.579) / 0.24)
    : -0.429 + 0.79 * clamp((t - 0.623) / 0.174)
  leg(
    rig,
    0,
    ...blend(
      [
        -0.112 - 0.053 * pivot,
        (spin ? 0.276 : 0.447) * Math.sin(PI * ramp(t, 0, spin ? 0.567 : 0.634)),
        mix(0.129, frontStep, ramp(t, 0.035, 0.578)),
        -0.215 - 0.27 * bound + 0.37 * snap,
        -0.3 * bound - 0.38 * finish,
      ],
      runnerFoot(phase, 0, approach),
    ),
  )
  leg(
    rig,
    1,
    ...blend(
      [
        0.092 + 0.078 * pivot,
        0.065 * bound + 0.362 * Math.sin(PI * finish),
        -0.197 + 0.437 * load + 0.215 * finish - 0.139 * pivot,
        -0.097 - 0.66 * load + 0.623 * plant - 0.35 * pivot,
        -0.112 - 0.66 * plant + 0.38 * finish,
      ],
      runnerFoot(phase, 1, approach),
    ),
  )
  arm(
    rig,
    0,
    curve(t, spin ? spinGuide : guide).lerp(runnerWrist(phase, 0, approach), run),
    v(-1, -0.26, 0.65).lerp(v(-0.16, -1, 0.98), run),
  )
  const ball = curve(t, spin ? spinRelease : release).lerp(runnerWrist(phase, 1, approach), run)
  // Above shoulder height the bowling elbow stays straight. Model the arc
  // around the moving shoulder, retaining the calibrated point at t=.72.
  const extend = ramp(t, 0.484, 0.57) * (1 - ramp(t, 0.794, 0.88))
  const shoulder = v(0.193, 0.47, 0).applyQuaternion(rig.torso.quaternion).add(rig.torso.position)
  const line = v().subVectors(ball, shoulder)
  const radius = mix(line.length(), 0.699, extend * Math.min(1, Math.abs(t - 0.72) * 22))
  line.normalize()
  ball.copy(shoulder).addScaledVector(line, radius)
  const palm = v()
    .copy(ball)
    .addScaledVector(line, -0.034 * (1 - run))
  arm(rig, 1, palm, v(1, -0.398, 0.419).lerp(v(0.16, -1, 0.98), run))
  const hand = rig.arms[1][2]
  if (hand) {
    hand.rotateY((spin ? 1.55 : 0.43) * (ramp(t, 0.404, 0.71) - 1.42 * ramp(t, 0.707, 0.81)) * (1 - run))
    hand.rotateX(-0.338 * ramp(t, 0.669, 0.72) * (1 - ramp(t, 0.72, 0.83)))
  }
  rig.hand.position.copy(ball)
}

function running(rig, t, { groundBat = 0, spin = false }) {
  const approach = spin && t < 0
  const phase = t * 2 * PI
  const lunge = rig.bat ? clamp(groundBat) : 0
  const blend = (a, b) => a.map((x, i) => mix(x, b[i], lunge))
  const carry = runnerBody(phase, approach)
  body(
    rig,
    ...(lunge ? blend(carry, [-0.046, 0.715, -0.071, 0.098, -0.86, -0.17, 0.019, -0.36, -0.061]) : carry),
  )
  for (let i = 0; i < 2; i++) {
    const stride = runnerFoot(phase, i, approach)
    const planted = i ? [0.134, 0.135, 0.556, -0.116, -0.846] : [-0.134, 0, -0.408, 0.051, 0]
    leg(rig, i, ...(lunge ? blend(stride, planted) : stride))
    const wrist = runnerWrist(phase, i, approach)
    if (rig.bat && i) {
      wrist.x += 0.115
      wrist.z -= 0.04
      wrist.y = 1.02 + 0.134 * Math.sin(phase)
    }
    if (lunge) wrist.lerp(i ? v(0.256, 0.535, -0.795) : v(-0.365, 1.023, 0.137), lunge)
    arm(rig, i, wrist, v(0.16 * (2 * i - 1), -1, 0.98))
  }
  if (rig.bat) {
    rig.bat.position.copy(rig.hand.position)
    const up = v(-0.161, 0.552 + 0.16 * Math.sin(phase), 0.85 + 0.177 * Math.cos(phase)).normalize()
    up.lerp(v(-0.109, 0.707, 0.699).normalize(), lunge)
    frame(rig.bat, up, v(0, 0, 1))
    const hand = rig.arms[1][2]
    if (hand) hand.quaternion.copy(rig.bat.quaternion)
  }
}

// The simulation positions the fielding root 63 cm short of the ball.
// Both gloves arrive together, cushion the take and transfer it to the
// throwing side. A wicketkeeper rises with the bounce instead of jumping
// directly from a crouch to an outstretched standing pose.
function gathering(rig, role, t, opts, throwing) {
  const keeper = role === 'keeper'
  const height = clamp((opts.height ?? 0.74) + 0.45, 0.036, 2.35)
  const throwingHeight = Number.isFinite(opts.throwHeight) ? clamp(opts.throwHeight, 0.7, 1.94) : 1.74
  const underarm = throwingHeight < 1.3
  const reaches = throwing ? 0.7 : t
  const lift = ramp(reaches, 0, 0.6)
  const gather = ramp(reaches, 0.6, 1)
  const incoming = ramp(height, 1.6, 2.35)
  const low = 1 - ramp(height, 0.06, 1.12)
  const bounce = Math.max(0, height - 1.76) * lift * (1 - gather)
  const wind = throwing ? ramp(t, 0, 0.36) : 0
  const step = throwing ? ramp(t, 0.31, 0.61) : 0
  const follow = throwing ? ramp(t, 0.61, 1) : 0
  const bend = mix(keeper ? 0.29 : 0.156, 0.435 * low, lift) * (1 - gather)
  const squat = mix(bend, underarm ? 0.225 : 0.087, wind) + 0.056 * follow
  const side = opts.side || 0
  const lean = mix(-0.094 - bend * 2.49, underarm ? -0.651 : -0.094, wind) - step * 0.162 - follow * 0.22
  const lateral = lift * (1 - wind) * 0.151 * side
  const dive = opts.fieldAction === 'dive',
    slide = opts.fieldAction === 'slide'
  const sprawl = dive || slide ? ramp(reaches, 0.092, 0.59) * (1 - ramp(t, 0, 0.354) * Number(throwing)) : 0
  const land = ramp(reaches, 0.61, 1)
  const elevation = mix(0.198 + 0.739 * height, 0.162, land)
  const blend = (a, b) => a.map((x, i) => mix(x, b[i], sprawl))
  const normal = [
    lateral + 0.07 * wind - 0.096 * step,
    0.94 - squat + bounce,
    -0.134 * lift - 0.074 * incoming + 0.082 * wind - 0.098 * step,
    0.14 * low * lift - 0.98 * wind + 1.05 * step + 0.48 * follow,
    lean,
    -0.097 * side * lift + 0.14 * step,
    -0.125 * side * lift,
    -0.113 + lift * (height - 1.01) * 0.564 * (1 - wind) - follow * 0.062,
    0,
  ]
  const diving = [
    0.045,
    elevation,
    0.435,
    -0.048,
    -1.421 - 0.074 * land,
    0.063,
    -0.046,
    -0.186 - 0.124 * land,
    0.08,
  ]
  const sliding = [0.064, 0.252, 0.148, 0.224, -0.892, -0.27, -0.04, -0.489, 0.098]
  body(rig, ...blend(normal, dive ? diving : sliding))
  leg(
    rig,
    0,
    ...blend(
      [
        -0.283 + 0.17 * wind,
        bounce + 0.107 * Math.sin(PI * wind),
        -0.114 - 0.153 * lift - 0.093 * step,
        0.22 + 0.04 * step,
        0,
      ],
      dive ? [-0.181, elevation + 0.051, 1.22, 0.058, -1.156] : [-0.72, 0.024, -0.185, 0.938, 0.371],
    ),
  )
  leg(
    rig,
    1,
    ...blend(
      [
        0.265 - 0.143 * wind,
        bounce + 0.178 * Math.sin(PI * follow),
        0.063 + 0.153 * low * lift + 0.206 * wind,
        -0.27 - 0.281 * wind,
        -0.24 * low * lift - 0.371 * step,
      ],
      dive ? [0.25, elevation + 0.124, 1.126, -0.234, -0.992] : [0.38, 0.011, 0.598, -0.642, -0.71],
    ),
  )
  const handsY = mix(keeper ? 0.366 : 0.58, Math.max(0.083, height), lift)
  const gap = mix(keeper ? 0.123 : 0.228, 0.048, ramp(reaches, 0.136, 0.6))
  const center = v(
    lateral + side * 0.151 * lift,
    mix(handsY, 1.075, gather),
    -0.388 - 0.242 * lift + 0.318 * gather,
  )
  if (sprawl) center.lerp(v(0, mix(Math.max(0.083, height), 0.155, land), -0.63 + 0.102 * land), sprawl)
  const end = v(0.2, throwingHeight, -0.57)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    let wrist = v().copy(center)
    wrist.x += s * gap
    if (throwing && i) {
      wrist = underarm
        ? curve(t, [
            [0, wrist.x, wrist.y, wrist.z],
            [0.26, 0.381, 0.579, 0.256],
            [0.44, 0.316, 0.503, -0.128],
            [0.61, end.x, end.y, end.z],
            [0.804, 0.084, 1.238, -0.784],
            [1, -0.043, 1.07, -0.621],
          ])
        : curve(t, [
            [0, wrist.x, wrist.y, wrist.z],
            [0.245, 0.393, 1.124, 0.08],
            [0.374, 0.427, 1.539, 0.363],
            [0.492, 0.418, 1.806, 0.057],
            [0.61, end.x, end.y, end.z],
            [0.752, -0.125, 1.263, -0.854],
            [1, -0.246, 0.793, -0.444],
          ])
    } else if (throwing) {
      wrist
        .lerp(v(-0.256, underarm ? 1.095 : 1.356, -0.635), wind)
        .lerp(v(-0.273, 0.897, -0.187), step)
        .lerp(v(-0.477, 1.118, 0.086), follow)
    }
    arm(rig, i, wrist, v(s, -0.49 + 0.38 * sprawl, 0.516))
    const palm = rig.arms[i][2]
    if (palm && !throwing) palm.rotateX(-0.38 * lift)
  }
  if (!throwing) {
    rig.hand.position.copy(center)
    // The cupped fingers wrap around the rolling ball below the palms.
    rig.hand.position.y -= Math.max(0, 0.083 - height) * lift * (1 - ramp(t, 0.6, 0.7))
  } else rig.hand.position.lerp(center, 1 - ramp(t, 0, 0.16))
}

function fielding(rig, role, action, t) {
  const keeper = role === 'keeper',
    official = role === 'umpire'
  const crouch = action === 'ready' ? (keeper ? 0.29 : 0.156) : 0
  const width = crouch ? 0.282 : 0.168
  const lift = action === 'celebrate' || action === 'appeal' ? ramp(t, 0, 0.35) : 0
  const out = action === 'out'
  const bounce = Math.sin(t * 2.75) * 0.009
  body(
    rig,
    0,
    0.941 - crouch + bounce,
    0,
    0,
    -0.058 - crouch * 2.49 - (out ? 0.293 : 0),
    0,
    0.051 * Math.sin(t * 1.934),
    -0.078 - (out ? 0.612 : 0) + lift * 0.32,
    0.119 * lift,
  )
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    leg(rig, i, s * width, 0, s * (crouch ? 0.092 : 0.056), -s * (0.143 + crouch * 0.374))
    let hand
    if (crouch) hand = v(s * (keeper ? 0.123 : 0.228), keeper ? 0.366 : 0.58, -0.388)
    else if (lift) hand = v(s * (0.261 + 0.284 * lift), 0.816 + 1.103 * lift, -0.273 - 0.108 * lift)
    else if (official) hand = v(s * 0.025, 1.086, -0.225)
    else hand = v(s * 0.261, 0.807 + 0.037 * Math.sin(t * 3 + s), -0.126)
    arm(rig, i, hand, v(s, -0.266, 0.753))
  }
  if (rig.bat) {
    rig.bat.position.copy(rig.hand.position)
    frame(rig.bat, v(-0.178, 0.866, -0.48), v(0, 0, 1))
    if (rig.arms[1][2]) rig.arms[1][2].quaternion.copy(rig.bat.quaternion)
  }
}

const signals = new Set(['six', 'four', 'wide', 'noBall', 'legBye', 'bye', 'dismiss'])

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
    if (action === 'six' || (action === 'bye' && i)) target.set(side * 0.281, 2.074, -0.105)
    else if (action === 'wide' || (action === 'noBall' && i)) target.set(side * 0.862, 1.41, -0.032)
    else if (action === 'legBye' && i) target.copy(rig.legs[1][1].position).add(v(0.032, 0.052, -0.042))
    else if (action === 'dismiss' && i) target.set(0.294, 1.894, -0.346)
    else if (action === 'four' && i)
      target.set(0.18 + 0.45 * sweep, 1.361, -0.345 - 0.129 * (1 - sweep * sweep))
    wrist.lerp(target, lift)
    if (action === 'six' || ((action === 'dismiss' || action === 'bye') && i)) {
      wrist.x += side * 0.23 * Math.sin(PI * lift)
      wrist.z -= 0.28 * Math.sin(PI * lift)
    }
    arm(rig, i, wrist, v(side * 0.83, -1, 0.19))
  }
  if (action === 'dismiss') {
    const hand = rig.arms[1][2]
    hand.quaternion.slerp(identity, lift)
    if (rig.openHand) rig.openHand.scale.y = 1 - 0.665 * ramp(lift, 0.3, 0.79)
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

const forward = new Vector3(0, 0, -1)
const transport = new Quaternion()
const identity = new Quaternion()

export function createPlayer(options = {}) {
  const role = options.role || 'fielder'
  const rig = model({ ...options, role })
  rig.hand = marker(rig.root)
  if (role === 'umpire') {
    rig.finger = rig.root.getObjectByName('raised finger')
    rig.openHand = rig.root.getObjectByName('open fingers')
  }
  const batTip = marker(rig.bat, -0.73),
    batBase = marker(rig.bat, -0.16)
  function pose(action = 'idle', t = 0, opts = {}) {
    cursor = 0
    if (rig.finger) rig.finger.visible = false
    if (rig.openHand) rig.openHand.scale.y = 1
    if (role === 'umpire' && signals.has(action)) signal(rig, action, clamp(t))
    else if (rig.bat && action === 'salute') salute(rig, clamp(t))
    else if (rig.bat && action === 'walkIn') walkIn(rig, clamp(t))
    else if (rig.bat && (action === 'charge' || action === 'retreat'))
      advance(rig, clamp(t), opts, action === 'retreat')
    else if (action === 'run') running(rig, t, opts)
    else if (action === 'bowl') bowling(rig, clamp(t), opts)
    else if (rig.bat && (action === 'stance' || action === 'shot')) {
      batting(rig, action === 'stance' ? 0 : clamp(t), opts, action === 'stance' ? Math.sin(3.67 * t) : 0)
    } else if (action === 'catch' || action === 'throw')
      gathering(rig, role, clamp(t), opts, action === 'throw')
    else fielding(rig, role, action, t)
  }
  pose(rig.bat ? 'stance' : 'idle', 0)
  return { root: rig.root, pose, batTip, batBase, hand: rig.hand }
}
