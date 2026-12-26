import { Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import { model, toeDrop } from './player-model.js'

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
  // Keep the sleeve seam and both elbow rings on the same hinge.
  if (parts.flex) side = v().crossVectors(pole, line).normalize()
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

// The glove wraps a cylinder. Its centre lies on the handle, but the
// forearm must end at the heel of the palm, outside that cylinder.
const spacing = 0.054
const heels = [new Vector3(-0.055, 0.021, -0.036), new Vector3(-0.041, 0.011, 0.049)]
const gripRotation = new Quaternion()
const inverseBat = new Quaternion()
const down = new Vector3(0, -1, 0)
const relaxed = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -PI / 2)
function freeFist(q, forearm) {
  const axis = v(0, 1, 0).applyQuaternion(forearm.quaternion)
  return q.setFromUnitVectors(down, axis).multiply(relaxed)
}

const handleAxis = new Vector3(0, 1, 0)
function elbowPole(pole, shoulder, target, elbow) {
  const axis = v().subVectors(target, shoulder).normalize()
  pole.set(Math.cos(elbow), Math.sin(elbow), 0).applyQuaternion(transport.setFromUnitVectors(forward, axis))
}

function arm(rig, i, target, pole, bat = null, elbow, closing = 1, twist = 0) {
  const [, , hand] = rig.arms[i]
  const sign = i * 2 - 1
  const shoulder = v(sign * 0.193, 0.47, 0)
    .applyQuaternion(rig.torso.quaternion)
    .add(rig.torso.position)
  if (!bat) {
    const reach = v().subVectors(target, shoulder)
    if (reach.lengthSq() > 0.68 ** 2) target = reach.setLength(0.68).add(shoulder)
  }
  if (bat) {
    // Use the elbow's approach in the plane normal to the grip. Allow a
    // little rotation around the shaft with no sliding along it.
    const heel = heels[i]
    gripRotation.copy(bat.quaternion)
    if (elbow != null) {
      elbowPole(pole, shoulder, target, elbow)
      // Start each hand on its own side of the grip. Most of the turn
      // comes from the blade. The cuff follows by only a few degrees.
      twist += i ? 0.21 : -0.145
      const reach = shoulder.distanceTo(target)
      const bend = Math.sqrt(Math.max(0.0001, 0.33 ** 2 - (reach / 2) ** 2))
      const approach = v().subVectors(shoulder, target).multiplyScalar(0.5).addScaledVector(pole, bend)
      approach.applyQuaternion(inverseBat.copy(bat.quaternion).invert())
      const x = heel.z * approach.x - heel.x * approach.z
      const z = heel.x * approach.x + heel.z * approach.z
      // Bias toward the authored twist when the arm points along the shaft.
      // A free atan2 can flip the glove by 180 degrees at that singularity.
      const k = i ? 0.086 : 0.076
      const r = Math.hypot(x, z) + 0.002
      const roll =
        twist +
        Math.atan2(
          k * (x * Math.cos(twist) - z * Math.sin(twist)),
          r + k * (x * Math.sin(twist) + z * Math.cos(twist)),
        )
      gripRotation.multiply(transport.setFromAxisAngle(handleAxis, roll))
    } else if (twist) gripRotation.multiply(transport.setFromAxisAngle(handleAxis, twist))
    if (closing < 1) gripRotation.slerp(hand.quaternion, 1 - closing)
    target = v().copy(heel).applyQuaternion(gripRotation).multiplyScalar(closing).add(target)
  }
  if (elbow != null) elbowPole(pole, shoulder, target, elbow)
  if (i) rig.hand.position.copy(target)
  limb(rig.arms[i], shoulder, target, pole, v(0, 0, -1).applyQuaternion(rig.torso.quaternion), 0.315, 0.348)
  if (hand) {
    hand.position.copy(target)
    if (bat) hand.quaternion.copy(gripRotation)
    else if (rig.bat) {
      // Keep the free fist in line with the forearm even as it swings
      // through forward, where the sleeve's facing direction flips.
      freeFist(hand.quaternion, rig.arms[i][1])
    } else {
      hand.quaternion.copy(rig.arms[i][1].quaternion)
      if (rig.root.name !== 'umpire') hand.rotateY(-sign * 1.35)
    }
    if (rig.bat) hand.position.sub(v().copy(heels[i]).applyQuaternion(hand.quaternion))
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

function hold(
  rig,
  grip,
  blade,
  faceAngle = 0,
  elbows,
  transfer = 0,
  twist,
  ground = false,
  leanLimit = 0.054,
) {
  const bat = rig.bat
  blade.normalize()
  const target = transfer ? v().copy(grip) : null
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
      .addScaledVector(blade, -s * spacing)
    const reach = v().subVectors(grip, centre)
    if (reach.lengthSq() > 0.683 ** 2) grip.copy(reach.setLength(0.683)).add(centre)
  }
  if (target) {
    // Lean a few centimetres over an awkward line instead of stretching
    // the elbows or moving the contact point off the ball. Solve legs last.
    const lean = target.sub(grip).clampLength(0, leanLimit).multiplyScalar(transfer)
    rig.torso.position.add(lean)
    rig.head.position.add(lean)
    grip.add(lean)
  }
  const up = v().copy(blade).negate()
  frame(bat, up, v().crossVectors(v(1, 0, 0), up))
  bat.rotateY(faceAngle)
  if (ground && grip.y < 0.76) {
    const vertical = v(0, 1, 0).applyQuaternion(inverseBat.copy(bat.quaternion).invert())
    grip.y = Math.max(grip.y, 0.001 + toeDrop(vertical.y, vertical.x, vertical.z))
  } else grip.y = Math.max(grip.y, 0.006 - 0.735 * blade.y)
  bat.position.copy(grip)
  for (let i = 0; i < 2; i++) {
    const palm = v()
      .copy(grip)
      .addScaledVector(blade, (i * 2 - 1) * spacing)
    const pole = i ? v(0.65, -0.48, 1) : v(-0.6, 0.12, -1)
    arm(rig, i, palm, pole, bat, elbows?.[i], 1, twist?.[i])
  }
}

function bladeDirection(pitch, bank) {
  return v(Math.sin(bank), -Math.cos(pitch) * Math.cos(bank), -Math.sin(pitch) * Math.cos(bank))
}

function bladeNormal(direction, face) {
  const edge = v(1, 0, 0).addScaledVector(direction, -direction.x).normalize()
  return v()
    .crossVectors(edge, direction)
    .multiplyScalar(Math.cos(face))
    .addScaledVector(edge, -Math.sin(face))
}

// Boot marks and the fully raised guard are shared by walk-in, pickup,
// the first frame of every stroke and the return to the crease.
const frontBoot = { x: -0.04, z: -0.196, yaw: -1.248 }
const backBoot = { x: -0.018, z: 0.186, yaw: -1.542 }
const restPitch = -0.319
const restBank = 0.045
const guardElbows = [3.216, -1.568]
const pickup = {
  x: -0.059,
  y: 0.892,
  z: -0.011,
  yaw: -1.35,
  lean: -0.428,
  roll: -0.021,
  look: -0.084,
  tilt: -0.099,
  headRoll: 0.022,
  grip: new Vector3(0.459, 0.943, 0.061),
  pitch: -1.11,
  bank: 0.22,
}

function guardTargets(ready = 0, breath = 0) {
  const lift = smooth(ready)
  const torso = [
    mix(-0.1, pickup.x, lift),
    mix(0.9, pickup.y, lift) + 0.006 * breath,
    mix(-0.059, pickup.z, lift),
    mix(-1.312, pickup.yaw, lift),
    mix(-0.491, pickup.lean, lift),
    mix(-0.096, pickup.roll, lift),
    mix(-0.065, pickup.look, lift),
    mix(-0.085, pickup.tilt, lift) - 0.014 * breath,
    pickup.headRoll * lift,
  ]
  // Plant the toe alongside the back boot. Lift the hands from that fixed
  // position in a shallow arc around the pad as the bottom elbow folds.
  const grip = v(0.356, 0.012, 0.218).addScaledVector(bladeDirection(restPitch, restBank), -0.73)
  grip.lerp(pickup.grip, lift)
  grip.x += 0.022 * Math.sin(PI * lift)
  const blade = bladeDirection(mix(restPitch, pickup.pitch, lift), mix(restBank, pickup.bank, lift))
  const elbows = [mix(2.696, guardElbows[0], lift), mix(-1.977, guardElbows[1], lift)]
  return { torso, grip, blade, elbows }
}

function guard(rig, ready, breath) {
  const { torso, grip, blade, elbows } = guardTargets(ready, breath)
  body(rig, ...torso)
  leg(rig, 0, frontBoot.x, 0, frontBoot.z, frontBoot.yaw)
  leg(rig, 1, backBoot.x, 0, backBoot.z, backBoot.yaw)
  hold(rig, grip, blade, 0, elbows)
}

// The direction from the hands to the toe is represented by two angles.
// Interpolate the swing and the cross-bat angle independently. A normalized
// blend of opposite direction vectors can turn a cut into a full bat flip.
function batting(rig, t, opts) {
  const { type: requested = 'drive', loft = false, contact, hurry = 0 } = opts
  // A rising ball forces the sweeping player to stay up and roll the wrists.
  const type = requested === 'sweep' && contact?.y > 1.084 ? 'pull' : requested
  // Auto selects a stroke from the delivery, independently of the aim.
  // Use the cut's open shoulders to steer a short ball towards point.
  const exit = opts.exitAngle ?? 0
  const steer = type === 'pull' && exit > 0.35
  const aim = clamp(opts.aim || 0, -2.75, 2.75)
  const cut = type === 'cut' || steer,
    pull = type === 'pull' && !steer,
    sweep = type === 'sweep'
  const backFoot = cut || pull || (contact?.y ?? 0) >= 1.24,
    cross = cut || pull || sweep,
    block = type === 'defend'
  const cleanDrive = !cross && opts.deflection != null
  const cleanCut = cut && opts.deflection != null
  const x = clamp(contact?.x ?? 0.32, -0.56, opts.edgeSide || cleanDrive || cleanCut ? 1.416 : 1.28)
  const radius = 0.036 / rig.root.scale.z
  const y = clamp(contact?.y ?? 0.45, radius, 2.06)
  const z = clamp(contact?.z ?? -0.65, -0.95, -0.33)
  const high = ramp(y, 0.46, 1.26)
  const low = 1 - ramp(y, 0.06, 0.42)
  // On the widest lines move the hips with the hands. Reserve the extra
  // reach for clean hits, preserving the path of a miss.
  const chase = cleanDrive ? ramp(x, 0.96, 1.34) : 0
  const highCut = cleanCut ? ramp(y, 1.28, 1.6) : 0
  const stretch = cleanCut ? ramp(x, 0.94, 1.23) : 0
  const legPull = type === 'pull' && opts.deflection != null ? 1 - ramp(x, -0.48, -0.16) : 0
  const reverse = cut || sweep ? ramp(cut ? -exit : exit, 0, cut ? 0.98 : 0.74) : 0
  const shift =
    -0.155 * legPull + 0.24 * stretch + 0.14 * chase + clamp((x - 0.32) * 0.7, -0.32, 0.3 + 0.071 * high)
  // As the shoulders coil, counterbalance with the hips and the lead
  // shoulder. The eyes stay over the same line until the stride begins.
  const loaded = Math.sin(PI * ramp(t, 0, 0.415))
  const stride = ramp(t, 0.16, 0.405)
  const transfer = ramp(t, 0.172, 0.424)
  const hit = ramp(t, 0.253, 0.45)
  const follow = ramp(t, 0.45, 0.745)
  const back = backFoot ? ramp(t, 0.16, 0.302) : 0
  const kneel = sweep ? ramp(t, 0.16, 0.414) * (1 - ramp(y, 0.821, 1.43)) : 0
  const turn = block ? 0.04 : cut ? 0.54 : sweep ? 0.78 : pull ? 1.08 : 0.904
  // Carry the hands out with the stride before opening the shoulders.
  // Otherwise the leading elbow cuts into the ribs on a wide drive.
  const wideDrive = type === 'drive' ? ramp(x, 0.44, 0.89) * (1 - ramp(y, 0.78, 1.24)) : 0
  const coil = 0.189 + 0.096 * back
  // Open the chest on a pull. Reach farther forward on a cut, then
  // keep that extension when steering a high cut over point.
  const square = cut || pull ? ramp(y, 0.44, 0.82) * (1 - (1 - highCut) * ramp(y, 1.47, 1.85)) : 0
  const rotate = square * hit * (1 - follow)
  const brace = (cleanDrive ? ramp(y, 0.94, 1.34) : legPull) * hit * (1 - follow)
  const rise = ramp(y, 1.651, 1.904) * hit * (1 - follow)
  const lean = -0.462 - 0.144 * low + 0.388 * high
  const depth = backFoot ? -0.032 + 0.104 * high : sweep ? -0.153 : -0.204 + 0.201 * high
  body(
    rig,
    mix(pickup.x, shift * 0.83, transfer) -
      0.018 * loaded +
      0.016 * back -
      (cut ? 0.05 * rotate : 0) +
      0.034 * rise * ramp(x, 0.5, 0.85) -
      (0.067 + 0.079 * (1 - ramp(x, -0.49, -0.32))) * kneel * (1 - ramp(x, -0.24, 0.014)),
    mix(pickup.y, 0.797 - 0.123 * low + 0.038 * high, transfer) +
      0.038 * rise +
      0.009 * loaded +
      follow * (block ? 0.009 : 0.054 + 0.069 * low) -
      kneel * (0.232 - 0.13 * low + 0.013 * ramp(x, 0.55, 0.78) + follow * (0.004 + 0.09 * low)),
    mix(pickup.z, depth, transfer) -
      0.031 * rise -
      0.16 * brace * ramp(t, 0.314, 0.446) -
      0.066 * kneel * (1 - ramp(x, -0.22, 0.08)) -
      (cut ? 0.255 - 0.117 * reverse - 0.39 * legPull : 0.042) * rotate +
      (0.006 + 0.047 * back) * loaded,
    pickup.yaw -
      0.12 * wideDrive * ramp(t, 0.16, 0.29) * (1 - ramp(t, 0.35, 0.44)) -
      coil * loaded +
      (cut ? 0.14 : 0.25) * rotate +
      hit * (backFoot ? 0.77 : sweep ? 0.823 : 0.439 + 0.18 * high) +
      follow * (turn - (block ? 0 : aim * 0.213)),
    mix(pickup.lean, lean, hit) -
      0.026 * loaded -
      0.145 * brace -
      (cut ? 0.32 - 0.12 * reverse - 0.53 * legPull : 0.04) * rotate +
      follow * (block ? 0.035 : 0.313 - 0.19 * high) +
      0.071 * kneel,
    mix(pickup.roll, 0.079, hit) +
      0.086 * loaded +
      (backFoot ? -0.119 : sweep ? -0.113 : 0.096) * hit -
      follow * (block ? 0.025 : 0.158),
    // On a miss, keep watching the line past the bat instead of following the aim.
    mix(pickup.look, -0.113, hit) -
      Math.atan2(x - 0.32, 1.55) * hit +
      follow * (opts.missed ? -Math.atan2(x - 0.29, 1.02) : block ? 0.029 : 0.113 - aim * 0.74),
    mix(pickup.tilt, -0.117, hit) -
      hit * (0.31 - high * 0.46) -
      0.27 * (1 - high) * hit * (1 - follow) +
      follow * (opts.missed ? -0.172 : block ? -0.067 : 0.463 - high * 0.314 + (loft ? 0.224 : 0)),
    mix(pickup.headRoll, 0.038, hit) * (1 - follow) + 0.072 * kneel,
  )
  // For short balls the wrists stay inside the line, leaving room to roll
  // the bat across the body. A yorker is met farther down the blade.
  const down =
    mix(block ? 0.981 : sweep ? 0.371 : backFoot ? 0.614 : loft ? 0.817 : 0.924, 0.055, high) +
    (sweep ? 0.312 : 0.151) * low -
    0.634 * ramp(y, 1.45, 1.99)
  const outward = clamp(
    (x - 0.265 - shift * 0.77) * 1.55 + high * 0.31 + (backFoot ? 0.487 * (1 - ramp(y, 1.07, 1.41)) : 0),
    -0.74,
    0.872,
  )
  const strike = v(
    outward,
    -down,
    -Math.sqrt(Math.max(block && !backFoot ? 0.025 : 0.106, 1 - down * down - outward * outward)),
  ).normalize()
  strike
    .lerp(
      v(
        0.704 + 0.24 * (x - 0.28) - low * (0.17 + 0.16 * (1 - ramp(x, -0.05, 0.38))),
        -0.321 - 0.35 * low,
        -0.323,
      ).normalize(),
      kneel,
    )
    .normalize()
  if (sweep) {
    // Dig out a skidding ball with a steeper blade so the inside
    // edge clears the turf before contact.
    const lowSweep = 1 - ramp(y, 0.055, 0.115)
    strike.lerp(v(0.272 + 0.178 * ramp(x, 0.85, 1.16), -0.954, -0.13).normalize(), lowSweep).normalize()
  }
  let spot = mix(
    mix(
      0.56 + 0.15 * low,
      mix(0.36, 0.584, ramp(x, 0.06, 1)) +
        0.086 * ramp(y, 1.75, 1.96) -
        0.093 * ramp(y, 0.95, 1.38) * (1 - ramp(y, 1.555, 1.888)) +
        0.038 * ramp(y, 1.758, 1.863) * ramp(x, 0.393, 0.82),
      high,
    ),
    0.338 + 0.362 * low + 0.148 * ramp(x, 0.89, 1.16) * (1 - low),
    kneel,
  )
  // Bring the handle through in front of the pad on a drive or block.
  // On the very lowest balls limit the lateral tilt too, so the outside
  // edge of the rounded toe can clear the turf.
  const vertical = cross ? 0 : 1 - ramp(y, 0.8, 1.05)
  let straight = 0
  if (vertical) {
    straight = vertical * ramp(x, -0.118, 0.135) * (1 - ramp(x, 0.82, 1.18))
    const forward = v(
      -0.215 + 0.6 * (x - 0.32),
      -0.97,
      block ? 0.065 : loft ? -0.066 + 0.052 * low : 0.02,
    ).normalize()
    strike.lerp(forward, straight).normalize()
    const limit = 0.31 + 0.25 * ramp(y, 0.036, 0.072)
    const wide = clamp(strike.x, -limit, limit)
    strike.lerp(v(wide, -Math.sqrt(1 - wide * wide), forward.z), vertical).normalize()
  }
  const across = Math.sin(aim)
  // Steer the shaft and face as a pair around the vertical. Keep some
  // reach in reserve for the widest lines, especially on a shorter player.
  const align = opts.deflection == null ? 0 : vertical
  let faceTurn = 0
  if (align) {
    const yaw = align * opts.deflection * (0.5 + 0.5 * straight) * (1 - ramp(x, 1.02, 1.175))
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const normalX = (sin * -strike.y) / Math.hypot(strike.y, strike.z)
    strike.set(strike.x * cos - strike.z * sin, strike.y, strike.z * cos + strike.x * sin)
    faceTurn = Math.asin(clamp(normalX / Math.hypot(strike.y, strike.z), -1, 1))
  }
  // Build the blade in the plane of the striking face. The cut angles
  // the toe back toward point, the pull takes it out in front.
  // A fine sweep needs the bat turned toward leg with the wrists.
  // Blend out near the turf to retain the grounded toe.
  const fine = sweep ? ramp(Math.max(-aim, -exit), 1.35, 1.63) : 0
  const plane = sweep ? fine * ramp(y, 0.21, 0.42) * (1 - ramp(x, 0.84, 1.09)) : square
  let squareFace
  if (plane) {
    // On a high cut lift the toe above the hands. Open the face farther
    // for a late cut so the ball can leave behind square.
    let angle = cut
      ? 0.22 + 0.16 * highCut + (0.38 + 0.115 * highCut) * ramp(exit, 1.32, 1.96)
      : sweep
        ? -0.84
        : clamp(opts.deflection ?? aim * 0.51, -0.89, -0.55)
    if (cut) angle = mix(angle, -0.32 - 0.38 * ramp(-exit, 1.36, 2), reverse)
    // A late glance can run well behind square, especially on a loft.
    // Leave room for the rebound to pass the edge of the face.
    if (cleanCut) angle = Math.sign(angle) * Math.max(Math.abs(angle), Math.min(0.98, Math.abs(exit) - 1.405))
    const lift = cut ? -0.21 + 0.24 * highCut : loft ? 0.12 : -0.05
    const slope = clamp(
      (1.22 - y) * 0.58 + 0.084 + (cut ? 0.3 : 0) - highCut * 0.94 * ramp(y, 1.42, 1.98),
      -0.23 - 0.65 * highCut,
      0.94,
    )
    const sn = Math.sin(angle),
      cs = Math.cos(angle)
    const side = Math.cos(slope),
      tip = Math.sin(slope)
    const up = Math.sin(lift)
    const flat = Math.cos(lift)
    const axis = v(cs * side + sn * up * tip, -flat * tip, sn * side - cs * up * tip)
    strike.lerp(axis, plane).normalize()
    squareFace = Math.atan2(-sn * flat, -up * axis.z - cs * flat * axis.y)
    if (!sweep)
      spot = mix(spot, cut ? 0.325 + 0.12 * ramp(x, 0.42, 1.07) : 0.435 + 0.09 * ramp(x, 0.4, 1), square)
  }
  // A wide cut needs the toe. Guide a fine cut closer to the splice.
  if (cleanCut) spot += 0.106 * stretch - 0.12 * highCut * ramp(exit, 1.56, 2.05)
  if (pull) spot = mix(spot, 0.304, legPull)
  if (cut) spot -= 0.048 * reverse * (1 - ramp(x, 0.75, 1))
  // Reach around the leg pad to guide the ball back towards off. Tilt
  // the shaft in the rebound plane, keeping the gloves above a low ball.
  const guide = sweep ? reverse : steer ? legPull : 0
  const guideAngle = 0.42 + 0.36 * ramp(exit, 1.36, 2)
  if (guide) {
    const side = clamp(0.97 * (x - 0.278), -0.71, 0.74)
    const drop = cut ? 1.4 - y : Math.max(0.18, 1.5 - y)
    const axis = v(side, -drop, side * Math.tan(guideAngle)).normalize()
    strike.lerp(axis, guide).normalize()
    spot = mix(spot, 0.31 + 0.32 * (1 - ramp(y, 0.08, 0.81)), guide)
  }
  if (opts.edgeSide) {
    // Reach around an inside edge, keep a high nick out in front and
    // stand the blade up for a yorker so the entire bevel clears the turf.
    const wide = ramp(x, 1.02, 1.32)
    const leg = 1 - ramp(x, -0.52, -0.18)
    const highEdge = ramp(y, 0.78, 1.08)
    strike.z *= 1 - 0.42 * highEdge
    strike.z -= 0.4 * wide + 0.08 * leg
    strike.x -= leg * (0.83 - 0.38 * ramp(y, 1.19, 1.7))
    strike.lerp(v(0, -1, 0), 1 - ramp(y, 0.038, 0.17)).normalize()
  }
  // Raise the hands with a climbing ball, then tilt the toe up once
  // the ball is above the gloves. Pointing the toe at the bowler here
  // would leave only the edge of the blade facing the rebound.
  const rising = cleanDrive ? ramp(y, 0.79, 1.02) : 0
  if (rising) {
    const angle = clamp(opts.deflection, -0.51, 0.51)
    const offset = clamp((x - 0.24 - shift * 0.5) * 1.5, -0.64, 0.75)
    const side = mix(offset, 0.56 + offset * 0.22 - 0.59 * (1 - ramp(x, -0.54, -0.18)), ramp(y, 1.1, 1.44))
    const axis = v(
      side,
      1.8 * (y - 1.52),
      -0.117 + 0.27 * side * angle - 0.245 * ramp(-exit, 1.34, 1.91),
    ).normalize()
    strike.lerp(axis, rising).normalize()
    spot = mix(spot, 0.31 + 0.21 * ramp(x, 0.57, 1.09), rising)
  }
  if (chase) {
    strike.z -= 0.275 * chase * ramp(y, 0.32, 0.81)
    strike.normalize()
  }
  const pitch = Math.atan2(-strike.z, -strike.y)
  const bank = Math.asin(strike.x)
  const squareRoll = Math.atan2(Math.sin(pitch) * strike.x, Math.cos(pitch))
  const roll = clamp(squareRoll, -1.52, 1.52)
  let face = (roll - (block ? 0.018 : 0.232 * across)) * (1 - align) - faceTurn
  if (plane) face = mix(face, squareFace, plane)
  if (opts.edgeSide)
    face = mix(face, clamp(squareRoll, -2.48, 2.48), Math.max(1 - ramp(x, -0.52, -0.15), ramp(y, 0.8, 1.25)))
  // On a skidding ball the shaft is already steep. Turn just the face.
  face += opts.exitAngle != null ? 0.43 * fine * (1 - plane) : 0.22 * fine * (1 - ramp(y, 0.055, 0.115))
  if (rising || guide) {
    // Project the intended rebound normal onto the plane perpendicular
    // to the handle. The bat and both gloves roll as one unit.
    const normal = guide
      ? v(Math.sin(guideAngle), 0, -Math.cos(guideAngle))
      : v(Math.sin(opts.deflection), loft ? 0.14 : -0.08, -Math.cos(opts.deflection))
    const edge = v(1, 0, 0).addScaledVector(strike, -strike.x).normalize()
    const front = v().crossVectors(edge, strike)
    face = mix(face, Math.atan2(-edge.dot(normal), front.dot(normal)), rising || guide)
  }
  const normal = bladeNormal(strike, face)
  const acrossBlade = v().crossVectors(strike, normal)
  // A rising cross-bat shot takes the top edge. Otherwise match the
  // inside or outside edge to the side the ball travels on.
  const nick = opts.edgeSide && acrossBlade.y > 0.5 && y > 0.81 ? 1 : opts.edgeSide || 0
  const ballOffset = nick ? 0 : 0.017 + radius
  const edgeOffset = nick * (0.054 + radius)
  // Slide the strike point down the face for a yorker. Set the grip
  // height from the toe first so the ground constraint in hold() never
  // has to move the bat off the ball at impact.
  if ((!cross || sweep) && y < 0.23) {
    const drop = toeDrop(-strike.y, acrossBlade.y, normal.y)
    const height = drop + normal.y * ballOffset + acrossBlade.y * edgeOffset
    const grounded = clamp((height + 0.005 - y) / -strike.y, sweep ? 0.338 : 0.56, sweep ? 0.72 : 0.718)
    spot = mix(sweep ? Math.max(spot, grounded) : grounded, spot, ramp(y, 0.12, 0.23))
  }
  // The full 108 mm blade width ends where the rounded toe begins.
  if (nick) spot = Math.min(spot, 0.703)
  const hands = v(x, y, z)
    .addScaledVector(strike, -spot)
    .addScaledVector(normal, -ballOffset)
    .addScaledVector(acrossBlade, -edgeOffset)
  const finish = block
    ? v(hands.x + 0.172 * (1 - ramp(x, -0.35, 0.06)), hands.y + 0.015, hands.z - 0.028)
    : sweep
      ? v(-0.374 + shift * 0.51, 0.946 + 0.188 * Number(loft), -0.559)
      : pull
        ? v(-0.457 + shift * 0.42, 1.361 + 0.18 * Number(loft), -0.383)
        : cut
          ? v(0.011 + 0.274 * across + 0.8 * Math.min(0, shift - 0.24), 1.483 + 0.112 * Number(loft), -0.534)
          : v(
              -0.062 + 0.209 * across,
              1.593 + (loft ? 0.177 : 0) - 0.133 * low,
              -0.636 - 0.109 * Math.cos(aim),
            )
  // Give with the ball after a defensive contact.
  const through = block
    ? v(hands.x, hands.y + 0.003, hands.z + 0.024)
    : sweep
      ? v(-0.262 + shift * 0.52, 0.656 + 0.16 * Number(loft), -0.746)
      : pull
        ? v(-0.301 + shift * 0.6, 1.024 + 0.204 * high, -0.637)
        : cut
          ? v(0.221 + shift * 0.7, 1.112 + 0.134 * high, -0.729)
          : v(0.16 + shift * 0.62 + 0.171 * across, 1.173 + 0.168 * high - 0.149 * low, -0.757)
  // On a straight drive the top hand guides the blade down beside the
  // back pad. Allow more of a loop for wide balls and leg-side reaches.
  const straightDrive = block ? 0 : straight * ramp(x, 0.12, 0.33) * (1 - ramp(x, 0.58, 0.95))
  // A forward block moves the hands toward the ball earlier and arrests
  // the swing close to the pad. When rushed, omit the extra loop behind
  // the shoulder and bring the hands forward from the common pickup.
  const grip = curve(t, [
    [0, pickup.grip.x, pickup.grip.y, pickup.grip.z],
    [0.16, 0.493, 1.017, 0.148],
    [0.166, 0.495, 1.021, 0.151],
    [
      0.259,
      0.55 + shift * 0.19 + 0.06 * wideDrive,
      (block ? 0.942 : 1.083 - 0.082 * hurry) + 0.132 * high,
      block ? -0.028 : 0.167 - 0.07 * hurry,
    ],
    [
      0.357,
      0.547 + shift * 0.41 + 0.06 * wideDrive,
      block ? mix(1.01, hands.y, 0.57) : 1.039 + 0.16 * high - 0.159 * kneel - 0.031 * low * straightDrive,
      block ? mix(-0.028, hands.z, 0.6) : 0.044 + 0.074 * back - 0.2 * straight - 0.09 * hurry,
    ],
    [
      0.402,
      mix(hands.x, 0.482, 0.404) +
        (block ? 0.03 : 0.115 - 0.052 * straightDrive) +
        0.073 * (1 - ramp(x, -0.022, 0.26)),
      mix(hands.y, 1.045 + 0.182 * high - 0.203 * kneel, 0.373),
      mix(hands.z, 0.11, block ? 0.112 : 0.311),
    ],
    [0.45, hands.x, hands.y, hands.z],
    [0.542, through.x, through.y, through.z],
    [0.731, finish.x, finish.y, finish.z],
    [1, finish.x + 0.023, finish.y - (block ? 0.024 : 0.096), finish.z + 0.034],
  ])
  const finishPitch = block ? pitch : cross ? 3.421 : 3.386
  const finishBank = block ? bank : sweep ? -1.031 : pull ? -0.927 : cut ? -0.431 : -0.521 + 0.275 * across
  const motion = curve(t, [
    [0, pickup.pitch, pickup.bank, 0],
    [0.16, -1.914, 0.18, -0.22],
    [0.166, -1.94, 0.182, -0.228],
    [
      0.251,
      block ? -1.417 : (backFoot ? -2.174 : -2.537) + 0.85 * hurry,
      0.222 + 0.114 * back,
      -0.405 + 0.145 * straightDrive,
    ],
    [
      0.325,
      block ? -0.78 : -2.105 + 0.76 * hurry + 0.032 * straightDrive,
      0.27 + 0.13 * back,
      -0.217 - 0.208 * straightDrive,
    ],
    [
      0.386,
      block ? mix(-0.4, pitch, 0.25) : -0.934 + 0.1 * straightDrive + 0.338 * high + 0.24 * hurry,
      block
        ? mix(0.196, bank, 0.6)
        : mix(0.334 + 0.653 * high + 0.412 * kneel, bank + 0.263 + 0.057 * low, straightDrive),
      face * 0.398,
    ],
    [0.45, pitch, bank, face],
    [
      0.526,
      block ? pitch : cross ? 1.844 : 1.342,
      block ? bank : cut ? 0.42 : sweep || pull ? -0.415 : 0.275 * across,
      block ? face : face * 0.457,
    ],
    [0.614, block ? pitch : cross ? 2.68 : 2.442, block ? bank : finishBank * 0.779, block ? face : -0.435],
    [0.744, finishPitch, finishBank, block ? face : -0.247],
    [1, block ? pitch : finishPitch + 0.214, finishBank, block ? face : -0.223],
  ])
  if (sweep) {
    // Start the turn in front of the back knee on a leg-side sweep.
    const around = ramp(t, 0.356, 0.406) * (1 - ramp(t, 0.406, 0.45)) * (1 - ramp(x, 0.06, 0.45))
    motion.x += 0.78 * around
    motion.y += 0.24 * around
    grip.z -= 0.105 * around
  }
  // Carry the hands with the chest until the bat starts down. Otherwise
  // the top arm straightens and the bottom wrist folds under the handle.
  const gather = loaded * (1 - ramp(t, 0.23, 0.374))
  grip.z -= 0.062 * gather
  // Keep the rear elbow tucked through the shared pickup. Open it only
  // as the chosen shot starts to pull the handle away from the ribs.
  const unfold = ramp(t, 0.16, 0.259)
  const top =
    mix(guardElbows[0], 2.94, unfold) +
    ((block ? 2.423 : backFoot ? 2.626 : sweep ? 2.318 : 2.185) - 2.94) * hit +
    follow * (block ? 0.066 : cross ? 0.39 : 0.739)
  const bottom =
    mix(guardElbows[1], -1.22 + 0.196 * loaded, unfold) + 0.008 * hit - follow * (block ? 0.05 : 1.154)
  const reach = ramp(t, 0.377, 0.45) * (1 - ramp(t, 0.45, 0.522))
  // Keep the upper elbow clear of the ribs while loading. On a cross-bat
  // shot, shorten the extension as the bottom wrist comes over the top.
  const load = ramp(t, 0, 0.266) * (1 - ramp(t, 0.32, 0.45))
  const drive = block ? 0 : ramp(t, 0.405, 0.51)
  const wristTurn = block ? 0 : ramp(t, 0.45, 0.606)
  const leadOut = block ? 0 : ramp(t, 0.555, 0.739)
  if (cross)
    grip.z +=
      (cut ? 0.094 : 0.137) * ramp(t, 0.45, 0.525) * (1 - ramp(t, 0.57, 0.7)) +
      0.103 * high * ramp(t, 0.45, 0.493) * (1 - ramp(t, 0.51, 0.59))
  // Keep a little space under the leading elbow as the drive clears the pad.
  else if (!block) grip.x += 0.043 * ramp(t, 0.45, 0.493) * (1 - ramp(t, 0.492, 0.589))
  const elbows = [
    top +
      load * 0.284 +
      0.095 * gather +
      0.36 * (cross || block ? 0 : 1) * ramp(t, 0.445, 0.49) * (1 - ramp(t, 0.491, 0.56)) +
      0.72 * ramp(t, 0.206, 0.29) * (1 - ramp(t, 0.383, 0.453)) +
      (cross ? 0.26 : -0.29) * drive +
      leadOut * 0.69,
    bottom -
      0.3 * load -
      0.124 * gather +
      (cross ? 1.24 : 1.03) * drive +
      wristTurn * 1.19 +
      leadOut * (sweep ? 1.29 : cross ? 0.53 : -0.16) +
      (backFoot ? 1.96 : 1.31) * ramp(t, 0.164, 0.33) * (1 - ramp(t, 0.356, 0.45)),
  ]
  motion.z += load * 0.19 + 1.82 * wristTurn - (cross ? 0.72 : 0.176) * leadOut
  const twist = [
    0.05 * load - (cross ? 0.18 : 0.09) * hit,
    -0.05 * load + (block ? 0.03 : cross ? 0.18 : 0.17) * hit,
  ]
  if (straight) {
    elbows[0] +=
      straight * (0.11 + 0.55 * ramp(y, 0.4, 0.82)) * ramp(t, 0.356, 0.45) * (1 - ramp(t, 0.49, 0.57))
    elbows[1] -= straight * 0.44 * ramp(t, 0.4, 0.47) * (1 - ramp(t, 0.482, 0.565))
  }
  if (straightDrive) {
    // Fold the rear elbow as the bat rises, then tuck it in again as
    // the handle passes the hip. Keep both gloves fixed to the shaft.
    const fold = ramp(t, 0.16, 0.246) * (1 - ramp(t, 0.273, 0.424))
    const tuck = ramp(t, 0.356, 0.438) * (1 - ramp(t, 0.45, 0.51))
    elbows[1] -= straightDrive * (0.95 * fold + 0.32 * tuck)
  }
  // After contact roll the whole bat between the elbows. Turning the gloves
  // independently pulls the thumbs apart and folds the leading wrist.
  if (!cross && !block && t > 0.45) {
    // Reach through the ball before bringing the handle up past the face.
    // A lofted finish needs more room outside the grille.
    const extend = ramp(t, 0.45, 0.542)
    const rollOver = ramp(t, 0.567, 0.775)
    grip.x -= 0.21 * ramp(t, 0.473, 0.64)
    // On a leg-side line the hips have shifted toward the ball. Bring the
    // finish across with them so the shaft clears the leading forearm.
    grip.x -= 0.3 * (1 - ramp(x, -0.06, 0.24)) * ramp(t, 0.55, 0.67)
    grip.y -= 0.162 * rollOver + 0.04 * extend - 0.078 * ramp(t, 0.51, 0.57) + 0.048 * ramp(t, 0.57, 0.64)
    grip.z -= 0.128 * ramp(t, 0.45, 0.512) - 0.155 * ramp(t, 0.51, 0.64) + 0.135 * ramp(t, 0.64, 0.756)
    if (rising) grip.z += 0.174 * ramp(y, 1.28, 1.65) * ramp(t, 0.45, 0.49) * (1 - ramp(t, 0.52, 0.62))
    motion.x -= 0.47 * extend
    // Keep the striking point on line until the hands start to turn over.
    motion.y += 0.61 * extend - 0.37 * straightDrive * ramp(t, 0.45, 0.521) * (1 - ramp(t, 0.52, 0.616))
    motion.z += 0.59 * extend + 1.62 * rollOver
    elbows[0] += 2.395 * extend
    elbows[1] -= 1.135 * ramp(t, 0.45, 0.516) - 0.96 * leadOut
    // Carry the loft over the leading shoulder. A grounded drive
    // finishes lower, with the blade still pointing down the pitch.
    if (loft) {
      grip.z += 0.098 * rollOver
      grip.x -= 0.072 * rollOver
      motion.x += 0.324 * rollOver
      motion.y -= 0.228 * rollOver
    } else {
      grip.y -= 0.131 * rollOver
      motion.x -= 0.405 * rollOver
    }
    twist[0] += 0.07 * rollOver
    twist[1] -= 0.07 * rollOver
  } else if (cross && t > 0.45) {
    // The hands travel across the chest. Delay the turnover until the
    // leading elbow has cleared the lower glove.
    const extend = ramp(t, 0.45, 0.55)
    const rollOver = ramp(t, 0.575, 0.691)
    const settle = ramp(t, 0.665, 0.76)
    grip.x += 0.145 * ramp(t, 0.45, 0.51) - 0.35 * ramp(t, 0.51, 0.66)
    grip.y += 0.21 * ramp(t, 0.45, 0.57) - 0.15 * settle + 0.08 * ramp(t, 0.755, 1)
    grip.z -= 0.24 * ramp(t, 0.51, 0.576) * (1 - ramp(t, 0.576, 0.67))
    motion.y += 0.618 * ramp(t, 0.45, 0.61)
    motion.x -= 0.5 * ramp(t, 0.5, 0.57) * (1 - ramp(t, 0.66, 0.755) + ramp(t, 0.755, 1))
    motion.z += 0.33 * extend + 2 * rollOver
    elbows[0] += 1.26 * extend + 1.2 * ramp(t, 0.57, 0.66) - 0.95 * settle
    elbows[1] += 0.75 * ramp(t, 0.51, 0.74) - ramp(t, 0.45, 0.51)
    if (sweep) {
      // Keep the toe below the forearm while the back knee is down.
      motion.x -= 0.425 * ramp(t, 0.53, 0.607) * (1 - ramp(t, 0.607, 0.68))
      elbows[1] -= 0.54 * ramp(t, 0.61, 0.69)
    } else {
      elbows[0] -= 0.31 * ramp(t, 0.59, 0.675) * (1 - ramp(t, 0.69, 0.79))
    }
    twist[0] += 0.22 * rollOver
    twist[1] -= 0.1 * rollOver
  }
  if (rising) {
    // Fold the leading elbow underneath the hands as the toe rises.
    const tip = ramp(y, 1.14, 1.52) * ramp(t, 0.36, 0.46) * (1 - ramp(t, 0.47, 0.585))
    elbows[0] += 2.07 * tip
    twist[0] += 0.12 * tip
  }
  if (cut) {
    // Carry the hands in front of the turning chest. Keep the leading
    // elbow outside the ribs until the blade flattens for contact.
    const carry = ramp(y, 0.44, 0.82) * ramp(t, 0.195, 0.346) * (1 - ramp(t, 0.38, 0.45))
    grip.z -= (0.115 + 0.21 * stretch) * carry
    elbows[0] -= (0.45 + 0.48 * stretch) * carry
    // Carry the blade across at shoulder height as the wrists roll over.
    if (highCut && t > 0.45) {
      const flat = highCut * ramp(t, 0.45, 0.493) * (1 - ramp(t, 0.493, 0.549))
      motion.y += (1.35 - motion.y) * flat
    }
    // Fold the lower elbow under the grip until the toe has cleared it.
    const pose = ramp(t, 0.32, 0.43) * (1 - ramp(t, 0.47, 0.56)) * square
    elbows[0] += (0.86 + 1.05 * highCut) * pose
    twist[0] += 0.28 * highCut * pose
    elbows[1] -= 1.89 * pose
  }
  if (legPull) {
    // Clear the helmet on pickup, then tuck the elbow as the bat comes across.
    grip.z -= 0.17 * legPull * ramp(t, 0.235, 0.37) * (1 - ramp(t, 0.38, 0.428))
    const tuck = legPull * ramp(t, 0.32, 0.425) * (1 - ramp(t, 0.47, 0.61))
    elbows[0] += (cut ? -2.25 : 1.06) * tuck
    twist[0] += 0.77 * tuck
  }
  if (opts.missed && backFoot && opts.timing > 0.103) {
    // A very late swing can leave the handle in the path of a bouncer.
    // Estimate the line of the raised shaft at ball height and draw both
    // gloves to the nearer clear side. Allow room for the padded fingers.
    const late = ramp(opts.timing, 0.103, 0.131) * ramp(y, 0.69, 0.86)
    const offset = x - (0.5 + 0.63 * Math.max(0, y - 1))
    const clearance = 0.159 + 0.044 * ramp(y, 1, 1.23)
    const dodge = (offset >= 0 ? 1 : -1) * Math.max(0, clearance - Math.abs(offset))
    const draw = late * ramp(t, 0.16, 0.201 + 0.03 * ramp(y, 1, 1.4)) * (1 - ramp(t, 0.28, 0.374))
    grip.x -= dodge * draw
    if (cut) elbows[0] -= 2.5 * Math.max(0, dodge) * draw
  }
  // Keep a rushed block close to the chest until the blade is upright.
  if (rising && block) grip.z += rising * 0.071 * ramp(t, 0.355, 0.408) * (1 - ramp(t, 0.408, 0.45))
  const direction = bladeDirection(motion.x, motion.y)
  if (opts.edgeBall && Math.abs(t - 0.45) < 0.08) {
    // Steer both hands together as the rim brushes the ball. Only guide
    // the blade while the ball is close to its plane, then release it.
    const faceNormal = bladeNormal(direction, motion.z)
    const side = v().crossVectors(direction, faceNormal).multiplyScalar(nick)
    const relative = v().subVectors(opts.edgeBall, grip)
    const depth = Math.abs(relative.dot(faceNormal))
    const clearance = Math.abs(edgeOffset) + 0.08 * depth
    const give = clamp(clearance - relative.dot(side), 0, 0.046)
    const weight = (1 - ramp(depth, 0.055, 0.15)) * (1 - ramp(Math.abs(t - 0.45), 0.025, 0.08))
    grip.addScaledVector(side, -give * weight)
  }
  // Allow the torso to follow a wide stride and the shoulder turn.
  // Keep the same arm length limit for every stroke.
  const lateCut = cleanCut ? 0.115 * ramp(Math.abs(exit), 2.08, 2.42) : 0
  const shoulderReach = Math.max(0.044 * highCut, 0.06 * reverse, steer ? 0.071 : 0, lateCut)
  const leanLimit = nick ? 0.084 : 0.054 + 0.056 * legPull + 0.116 * stretch + shoulderReach
  hold(rig, grip, direction, motion.z, elbows, reach, twist, !cross || sweep, leanLimit)
  const lead = backFoot ? ramp(t, 0.232, 0.408) : stride
  // Open the stride across the leg-side line. A straight step into a
  // wide ball leaves the knee and shin directly in the bat's path.
  const legSide = !cross && !backFoot ? 1 - ramp(x, -0.39, -0.035) : 0
  const frontX = backFoot
    ? shift * 0.5 - (pull ? 0.196 : 0.084)
    : shift - 0.161 - 0.255 * legSide - (block ? 0.074 * (1 - ramp(x, -0.097, 0.11)) : 0)
  const frontZ = backFoot
    ? pull
      ? -0.172
      : -0.2
    : -0.537 + 0.17 * legSide + 0.124 * high + (block ? 0.048 * (1 - ramp(x, -0.097, 0.11)) : 0)
  leg(
    rig,
    0,
    mix(frontBoot.x, frontX, lead) - 0.181 * kneel,
    (backFoot ? 0.034 : 0.079) * Math.sin(PI * lead),
    mix(frontBoot.z, frontZ, lead) - 0.061 * kneel,
    mix(frontBoot.yaw, cut ? -0.6 : -0.182 + 0.62 * legSide, lead) + 0.623 * kneel,
  )
  // Delay the rear knee turning in until the blade is past the pad.
  const yaw =
    mix(backBoot.yaw, -1.188, hit) -
    0.22 * legSide * hit * (1 - follow) +
    (block ? 0.084 : 0.551) * follow +
    (1.012 - 0.45 * follow) * kneel
  const heel = -0.146 * hit - (block ? 0.062 : 0.343) * follow - (0.994 - 0.328 * follow) * kneel
  // Pivot about the ball of the foot. Project the same point on the
  // outsole in guard and with the heel up, then offset the ankle.
  const sole = sweep ? 0.15 * Math.cos(heel) + 0.083 * Math.sin(heel) : 0
  leg(
    rig,
    1,
    sweep
      ? backBoot.x + sole * Math.sin(yaw) - 0.15 * Math.sin(backBoot.yaw)
      : mix(backBoot.x, 0.03, back) + shift * (backFoot ? back : 0.28 * stride) + (cut ? 0.057 * back : 0),
    0.066 * Math.sin(PI * back) - 0.021 * kneel,
    sweep ? backBoot.z + sole * Math.cos(yaw) - 0.15 * Math.cos(backBoot.yaw) : mix(backBoot.z, 0.357, back),
    yaw,
    heel,
  )

  return { angle: motion.z, elbows, twist, pitch: motion.x, bank: motion.y }
}

// A missed stroke can end at any point in its follow-through. Capture its
// targets once per evaluation so replays can seek in either direction.
function finishOfShot(rig, opts, release, target = guardElbows) {
  const { angle, elbows, twist, pitch, bank } = batting(rig, clamp(opts.fromShot ?? 1), opts)
  const { torso, head, bat } = rig
  return {
    angle,
    pitch,
    bank,
    twist: twist.map((a) => a * (1 - release)),
    elbows: elbows.map((start, i) => {
      // Unwrap around the raised guard first. Choosing the shortest
      // path to the lowered guard can take the elbow through the shaft.
      const turns = Math.round((guardElbows[i] - start) / (2 * PI))
      return mix(start + turns * 2 * PI, target[i], release)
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

// After a stroke the weight returns over the back leg before the lead
// boot comes home. There is no second pickup or skip as the bat settles.
function returnToGuard(rig, t, opts) {
  if (t >= 1) return guard(rig, 0, 0)
  const stance = guardTargets()
  const release = smooth(t)
  const shot = finishOfShot(rig, opts, release, stance.elbows)
  if (!t) return
  const balance = ramp(t, 0, 0.86)
  const arc = Math.sin(PI * release)
  const trunk = shot.body.map((x, i) => mix(x, stance.torso[i], i < 3 ? balance : release))
  trunk[1] -= 0.037 * arc
  if (opts.type === 'sweep') trunk[1] += 0.052 * Math.sin(PI * ramp(t, 0, 0.68))
  body(rig, ...trunk)
  for (let i = 0; i < 2; i++) {
    const [x, y, z, yaw, pitch] = shot.shoes[i]
    const boot = i ? backBoot : frontBoot
    const step = i ? ramp(t, 0, 0.32) : ramp(t, 0.32, 0.81)
    const travel = Math.hypot(x - boot.x, z - boot.z)
    const lift = Math.sin(PI * step) * (0.012 + Math.min(0.054, 0.15 * travel))
    leg(
      rig,
      i,
      mix(x, boot.x, step),
      y * (1 - step) + lift,
      mix(z, boot.z, step),
      mix(yaw, boot.yaw, step),
      pitch * (1 - step) - 1.6 * lift,
    )
  }
  const grip = shot.grip.lerp(stance.grip, release)
  const block = opts.type === 'defend'
  grip.x += (block ? 0.221 : 0.135) * arc
  grip.y += (block ? 0.175 : 0.031) * arc
  grip.z -= (block ? 0.205 : 0.315) * arc
  let blade
  if (block) {
    blade = shot.blade.lerp(stance.blade, release)
  } else {
    const down = ramp(t, 0.105, 0.854)
    const pitch = mix(shot.pitch, restPitch, down) - 0.23 * arc
    const bank = mix(shot.bank, restBank, down) + 1.06 * arc
    blade = bladeDirection(pitch, bank)
    shot.angle += 1.4 * arc
    shot.elbows[0] += 0.48 * arc
    shot.elbows[1] += 0.48 * arc
  }
  hold(rig, grip, blade, shot.angle * (1 - release), shot.elbows, 0, shot.twist, true)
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
  const settled = 1 - ramp(t, 0, 0.29) + ramp(t, 0.707, 1)
  const stance = guardTargets(t > 0.5 ? (opts.ready ?? 0) : 0)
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
  trunk.forEach((x, i) => (trunk[i] = mix(x, stance.torso[i], settled)))
  if (shot) trunk.forEach((x, i) => (trunk[i] = mix(shot.body[i], x, release)))
  if (shot && opts.type !== 'sweep') trunk[1] -= 0.132 * Math.sin(PI * ramp(t, 0, 0.37))
  body(rig, ...trunk)

  for (let i = 0; i < 2; i++) {
    // In reverse the rear shoe clears the popping crease in flight, then
    // grounds behind the line at t = 0.82. This also times stumpings.
    const first = i ? ramp(u, 0.18, 0.605) : ramp(u, 0.008, 0.416)
    const second = i ? ramp(u, 0.7, 0.986) : ramp(u, 0.505, 0.874)
    const anchor = i ? 0.736 : 0.546
    const step = first * anchor + second * (1 - anchor)
    const lift = Math.sin(PI * first) + Math.sin(PI * second)
    const boot = i ? backBoot : frontBoot
    const target = [
      boot.x + (i ? 0.044 : -0.024) * lift,
      0,
      boot.z,
      boot.yaw + (i ? 0.19 : 0.34) * lift,
      -0.21 * lift,
    ]
    if (shot) {
      target.forEach((x, k) => (target[k] = mix(x, shot.shoes[i][k], second)))
    }
    // Blend the starting stance first so the entire lifting arc survives
    // the first step back from a missed stroke.
    target[1] += (i ? 0.106 : 0.087) * lift
    target[2] += (smooth(u) - step) * distance
    leg(rig, i, ...target)
  }

  const grip = v(0.397 + 0.057 * motion, 0.812 + 0.15 * motion + 0.032 * bounce, 0.039 + 0.077 * motion)
  const blade = v(0.078 + 0.15 * motion, -0.861 + 0.56 * motion, 0.486 + 0.407 * motion)
  grip.lerp(stance.grip, settled)
  // Carry the blade outside the rising back knee as the heels come together.
  grip.x += 0.096 * Math.sin(PI * settled)
  blade.lerp(stance.blade, settled)
  if (shot) {
    // Bring the handle around the front of the body, clear of the helmet.
    const arc = Math.sin(PI * release)
    grip.lerp(shot.grip, 1 - release)
    grip.x += (opts.type === 'defend' ? 0.265 : 0.085) * arc
    blade.lerp(shot.blade, 1 - release)
    if (opts.type === 'defend') {
      grip.y += 0.14 * arc
      grip.z -= 0.384 * arc
      blade.y -= 0.445 * arc
    } else {
      // Drop the toe around the outside, keeping the shaft away from
      // both forearms even as the bat rotates through horizontal.
      const down = ramp(t, 0.105, 0.55)
      const pitch = mix(shot.pitch, -0.55, down) - 0.31 * arc
      const bank = mix(shot.bank, 0.13, down) + 1.16 * arc
      const arcBlade = bladeDirection(pitch, bank)
      blade
        .copy(arcBlade)
        .lerp(v(0.078 + 0.15 * motion, -0.861 + 0.56 * motion, 0.486 + 0.407 * motion), ramp(t, 0.55, 0.67))
      // Carry the handle out in front while lowering the toe. Unwind the
      // blade with both elbows so the top forearm stays behind the grip.
      grip.y -= 0.034 * arc
      grip.z -= 0.495 * arc
      shot.angle += 1.4 * arc
      shot.elbows[0] += 0.48 * arc
      shot.elbows[1] += 0.48 * arc
    }
  }
  const elbows = shot?.elbows ?? guardElbows.map((angle, i) => mix(angle, stance.elbows[i], settled))
  hold(rig, grip, blade, shot ? shot.angle * (1 - release) : 0, elbows, 0, shot?.twist)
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
    [0.595, 0.73, frontBoot.x, frontBoot.z, frontBoot.yaw],
  ],
  [
    [0, 0, -0.597, 2.218, -0.06],
    [0.175, 0.31, -0.568, 1.04, -0.17],
    [0.455, 0.59, backBoot.x, backBoot.z, backBoot.yaw],
  ],
]

function walkIn(rig, t) {
  if (t >= 0.78) {
    // Dip the shoulder and ground the toe, then join stance at zero breath.
    const tap = 1 - ramp(t, 0.78, 0.89)
    guard(rig, tap + 0.218 * Math.sin(PI * ramp(t, 0.89, 1)), 0)
    return
  }
  const stance = guardTargets(1)
  const offset = walkInOffset(t)
  const phase = (PI * (t - 0.03)) / 0.14
  const stride = Math.cos(phase)
  const turn = ramp(t, 0.34, 0.73)
  const settle = ramp(t, 0.52, 0.78)
  const walk = 1 - settle
  body(
    rig,
    0.025 * Math.sin(phase) * walk + stance.torso[0] * settle,
    mix(0.902 - 0.025 * Math.cos(phase * 2), stance.torso[1], settle) - 0.024 * Math.sin(PI * settle),
    stance.torso[2] * settle,
    stance.torso[3] * turn + 0.09 * walk * stride,
    mix(-0.082, stance.torso[4], settle),
    stance.torso[5] * settle - 0.025 * walk * Math.sin(phase),
    stance.torso[6] * settle - 0.47 * Math.sin(PI * ramp(t, 0.17, 0.78)),
    mix(-0.058, stance.torso[7], settle) - 0.33 * Math.sin(PI * ramp(t, 0.36, 0.78)),
    stance.torso[8] * settle,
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
  const grip = v(0.36 + 0.06 * turn, 0.94 + 0.025 * stride, -0.18 - 0.112 * stride).lerp(stance.grip, settle)
  grip.x += 0.056 * Math.sin(PI * settle)
  const blade = v(0.14, -1, -0.34 - 0.11 * stride)
    .lerp(stance.blade, ramp(t, 0.48, 0.78))
    .normalize()
  const up = v().copy(blade).negate()
  rig.bat.position.copy(grip)
  frame(rig.bat, up, v().crossVectors(v(1, 0, 0), up))
  arm(
    rig,
    1,
    v().copy(grip).addScaledVector(blade, spacing),
    v(0.65, -0.48, 1),
    rig.bat,
    mix(-1.98, guardElbows[1], join),
    1,
    0.12 * (1 - join),
  )
  const free = v(-0.274, 0.804 + 0.052 * stride, -0.104 + 0.19 * stride).lerp(
    v().copy(grip).addScaledVector(blade, -spacing),
    join,
  )
  free.z -= 0.25 * Math.sin(PI * join)
  rig.arms[0][2].rotation.set(0.8 - 0.36 * stride, 0.28, -1.08)
  arm(rig, 0, free, v(-0.6, -0.42, 0.79), rig.bat, mix(-2.138, -2 * PI + guardElbows[0], join), join)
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

// Ball centre in the bare hand, between the thumb and the two seam fingers.
// The palm faces local -Z. Use the same socket from the run-up to release.
const seamGrip = new Vector3(-0.01, 0.061, -0.06)
const deliveryFrame = new Object3D()

function bowling(rig, t, { runPhase, spin = false, tangent }) {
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
  // The authored arc passes through release. Match its tangent to this
  // delivery as the wrist snaps through, without moving either endpoint.
  if (tangent) {
    ball.lerp(tangent, (1 - Math.abs(t - 0.72) * (0.81 / 0.024)) ** 2)
    line.subVectors(ball, shoulder).normalize()
  }
  const hand = rig.arms[1][2]
  const turn = hand ? ramp(t, 0.537, 0.667) * (1 - ramp(t, 0.78, 0.883)) : 0
  const palm = v()
    .copy(ball)
    .addScaledVector(line, -0.034 * (1 - run))
  if (turn) {
    // Carry the palm around the arm circle, facing down the wicket
    // at release. The spinner rolls farther over the side of the ball.
    frame(deliveryFrame, line, v(0, -line.z, line.y))
    const snap = ramp(t, 0.677, 0.777)
    deliveryFrame.rotateY(spin ? 0.57 - 1.25 * snap : 0.12 - 0.31 * snap)
    deliveryFrame.rotateX(0.21 - 0.65 * snap)
    const socket = v().copy(seamGrip).applyQuaternion(deliveryFrame.quaternion)
    palm.lerp(v().subVectors(ball, socket), turn)
  }
  arm(rig, 1, palm, v(1, -0.398, 0.419).lerp(v(0.16, -1, 0.98), run))
  if (turn) hand.quaternion.slerp(deliveryFrame.quaternion, turn)
  rig.hand.position.copy(ball)
}

const carryUp = new Vector3(-0.135, 1, 0.64)
const carryFrame = new Object3D()
frame(carryFrame, carryUp, v(0, 0, 1))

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
      // Carry the handle forward of the elbow, clear of the trailing cuff.
      wrist.x += 0.13
      wrist.z = -0.38 + 0.19 * Math.cos(phase - 0.17)
      wrist.y = 1.09 + 0.08 * Math.sin(phase)
    }
    if (lunge) wrist.lerp(i ? v(0.256, 0.5304, -0.795) : v(-0.365, 1.023, 0.137), lunge)
    arm(
      rig,
      i,
      wrist,
      v(0.16 * (2 * i - 1), -1, 0.98),
      null,
      rig.bat && !i ? -1.93 - lunge * 0.39 : undefined,
    )
  }
  if (rig.bat) {
    rig.bat.position.copy(rig.hand.position)
    const up = v(0, 0, 0.19 * Math.sin(phase))
      .add(carryUp)
      .normalize()
    up.lerp(v(-0.109, 0.707, 0.699).normalize(), lunge)
    frame(rig.bat, up, v(0, 0, 1))
    arm(
      rig,
      1,
      rig.bat.position,
      v(mix(-0.15, 0.16, lunge), -1, 0.98),
      rig.bat,
      undefined,
      1,
      0.48 * (1 - lunge),
    )
  }
}

// The simulation positions the fielding root 63 cm short of the ball.
// Both gloves arrive together, cushion the take and transfer it to the
// throwing side. A wicketkeeper rises with the bounce instead of jumping
// directly from a crouch to an outstretched standing pose.
const mitt = new Object3D()
function gathering(rig, role, t, opts, throwing) {
  const keeper = role === 'keeper'
  const height = clamp((opts.height ?? 0.74) + 0.45, keeper ? 0.033 : 0.036, keeper ? 2.55 : 2.35)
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
  // Lead with the foot on the take side, then bring the trailing foot
  // underneath. Subtract the root travel while each boot is planted.
  function foot(i, x, y, z, yaw, pitch, diveStep, slideStep) {
    const move = opts.shuffle
    if (move) {
      const leading = i === Number(move.x > 0)
      const step = ramp(move.progress, leading ? 0 : 0.31, leading ? 0.72 : 1)
      const shift = step - smooth(move.progress)
      x += move.x * shift
      z += move.z * shift
      y += Math.min(0.083, Math.hypot(move.x, move.z) * 0.24) * Math.sin(PI * step)
    }
    x += opts.plantX ?? 0
    z += opts.plantZ ?? 0
    leg(rig, i, ...blend([x, y, z, yaw, pitch], dive ? diveStep : slideStep))
  }
  foot(
    0,
    -0.283 + 0.17 * wind,
    bounce + 0.107 * Math.sin(PI * wind),
    -0.114 - 0.153 * lift - 0.093 * step,
    0.22 + 0.04 * step,
    0,
    [-0.181, elevation + 0.051, 1.22, 0.058, -1.156],
    [-0.72, 0.024, -0.185, 0.938, 0.371],
  )
  foot(
    1,
    0.265 - 0.143 * wind,
    bounce + 0.178 * Math.sin(PI * follow),
    0.063 + 0.153 * low * lift + 0.206 * wind,
    -0.27 - 0.281 * wind,
    -0.24 * low * lift - 0.371 * step,
    [0.25, elevation + 0.124, 1.126, -0.234, -0.992],
    [0.38, 0.011, 0.598, -0.642, -0.71],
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
    if (keeper && rig.arms[i][2]) {
      // Present the pocket to the incoming ball. Turn the fingers down
      // for a low take and draw both heels in as the ball is cushioned.
      const open = 1 - ramp(reaches, 0.23, 0.6)
      const close = 1 - wind
      const angle = 2.72 - 2.31 * ramp(wrist.y, 0.57, 1.14) - 1.12 * (1 - ramp(wrist.y, 0.08, 0.21))
      mitt.rotation.set(0, s * (0.88 - 0.34 * open + 0.21 * gather), -s * angle, 'YXZ')
      const ground = Math.max(0, 0.083 - height) * lift * (1 - ramp(t, 0.6, 0.7))
      wrist.x += s * close * (0.004 + 0.002 * gather - 0.064 * ground)
      wrist.y -= 0.27 * ground * close
      wrist.z += close * 0.046
      const heel = v(0, -0.045, 0).applyQuaternion(mitt.quaternion).multiplyScalar(close)
      arm(rig, i, wrist.add(heel), v(s, -0.49, 0.516))
      const glove = rig.arms[i][2]
      glove.position.sub(heel)
      glove.quaternion.slerp(mitt.quaternion, close)
      continue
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

const restingBlade = new Vector3(-0.178, 0.866, -0.48)
const restingHand = (t, side) => 0.807 + 0.037 * Math.sin(t * 3 + side)

function carryAtSide(rig, up, face) {
  rig.bat.position.copy(rig.hand.position)
  frame(rig.bat, up, face)
  // Turn the palm into the thigh when the blade trails behind the hip.
  arm(rig, 1, rig.bat.position, v(1, -0.266, 0.753), rig.bat, undefined, 1, PI / 2)
}

// The first three footfalls after a dismissal are in pitch space. Subtract
// the same displacement used for the root so the standing boot stays put.
export function walkOffOffset(t) {
  const travel = t < 0.2 ? (t * t) / 0.32 : t > 0.8 ? 1 - (1 - t) ** 2 / 0.32 : (t - 0.1) / 0.8
  return { x: -0.4 * travel, z: -1.03 * travel }
}

function walkOff(rig, clock, t) {
  const { x, z } = walkOffOffset(t)
  const move = ramp(t, 0, 0.27)
  const stride = Math.sin(3 * PI * t)
  const swing = Math.sin(3 * PI * t - 0.95) * move * (1 - ramp(t, 0.79, 1))
  body(
    rig,
    0.025 * stride,
    0.941 + 0.009 * Math.sin(clock * 2.75) - move * 0.059 + stride ** 2 * 0.027,
    0,
    0.32 * move + 0.105 * swing,
    -0.351 + 0.14 * move,
    0.032 * stride,
    0.051 * Math.sin(clock * 1.934) + 0.415 * move,
    -0.69 + 0.205 * move,
  )
  const first = ramp(t, 0, 0.29)
  const second = ramp(t, 0.3, 0.63)
  const third = ramp(t, 0.64, 1)
  const step = (i, progress, side, along, yaw) => {
    const lift = Math.sin(PI * progress)
    leg(rig, i, side - x, 0.062 * lift, along - z, yaw, -0.32 * lift * (1 - progress))
  }
  step(
    0,
    first < 1 ? first : third,
    -0.168 - 0.128 * first - 0.253 * third,
    -0.056 - 0.364 * first - 0.718 * third,
    0.143 + 0.31 * first,
  )
  step(1, second, 0.168 - 0.326 * second, 0.056 - 0.896 * second, -0.143 + 0.359 * second)
  for (let i = 0; i < 2; i++) {
    const side = 2 * i - 1
    const wrist = v(
      side * (0.261 + (i ? 0.105 : -0.062) * move),
      restingHand(clock, side),
      -0.126 - side * 0.125 * swing,
    )
    arm(rig, i, wrist, v(side, -0.266, 0.753))
  }
  carryAtSide(
    rig,
    v()
      .copy(restingBlade)
      .add(v(-0.14 * move, 0, swing * 0.16)),
    v(0, 0, 1),
  )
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
    else hand = v(s * 0.261, restingHand(t, s), -0.126)
    arm(rig, i, hand, v(s, -0.266, 0.753))
  }
  if (rig.bat) carryAtSide(rig, restingBlade, v(0, 0, 1))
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
  arm(rig, 0, v(-0.261, restingHand(0, -1) + 0.087 * lift, -0.126), v(-1, -0.266, 0.753))
  const grip = v(
    0.261 + 0.266 * lift + 0.211 * reach,
    restingHand(0, 1) + 0.901 * lift,
    -0.126 - 0.241 * lift - 0.113 * reach,
  )
  arm(rig, 1, grip, v(1, -1, 0.2))
  // Rotate around the outside of the shoulder so the blade clears the cap.
  const up = v()
    .copy(restingBlade)
    .applyAxisAngle(v(0, 0, 1), lift * 2.58 + scan * 0.133)
  up.z += 0.58 * lift
  carryAtSide(rig, up, v(0.24 * lift, 0, 1))
}

const forward = new Vector3(0, 0, -1)
const transport = new Quaternion()
const identity = new Quaternion()

// Carry the elbow bend through a turn without interpolating the forearm
// independently of the wrist.
function bendAngle([upper, forearm, hand], i) {
  const axis = v()
    .copy(heels[i])
    .applyQuaternion(hand.quaternion)
    .add(hand.position)
    .sub(upper.position)
    .normalize()
  const pole = v()
    .subVectors(forearm.position, upper.position)
    .applyQuaternion(transport.setFromUnitVectors(axis, forward))
  return Math.atan2(pole.y, pole.x)
}

// Interpolate the carrying glove in handle space. It slides up from the
// lower grip on release and stays put when a runner turns or slows down.
function carryState({ bat, arms }) {
  const palm = arms[1][2]
  const inverse = inverseBat.copy(bat.quaternion).invert()
  return {
    offset: v().subVectors(palm.position, bat.position).applyQuaternion(inverse).y,
    wrist: heels[0].clone().applyQuaternion(arms[0][2].quaternion).add(arms[0][2].position),
    free: freeFist(new Quaternion(), arms[0][1]).invert().multiply(arms[0][2].quaternion),
    roll: new Quaternion().multiplyQuaternions(inverse, palm.quaternion),
    bend: arms.map(bendAngle),
  }
}

function blendCarry(rig, blend, start, end, running) {
  const { bat, torso } = rig
  const palm = rig.arms[1][2]
  // Clear the chest before folding the elbow back for the first stride.
  const held = -start.offset / spacing
  const release = held * Math.sin(PI * blend)
  const clearance = running ? 0.632 : 0.604
  bat.position.z -= Math.max(0, bat.position.z + clearance) * release
  palm.quaternion.copy(bat.quaternion).multiply(start.roll.slerp(end.roll, blend))
  palm.position
    .set(0, mix(start.offset, end.offset, blend), 0)
    .applyQuaternion(bat.quaternion)
    .add(bat.position)
  for (let i = 0; i < 2; i++) {
    const [upper, , hand] = rig.arms[i]
    const wrist = i
      ? v().copy(heels[i]).applyQuaternion(hand.quaternion).add(hand.position)
      : start.wrist.lerp(end.wrist, blend)
    if (!i && running) {
      // Draw the free wrist back before the handle swings across the chest.
      const withdraw = ramp(blend, 0, 0.076) * (1 - ramp(blend, 0.19, 0.58))
      wrist.addScaledVector(v(0, 0.06, 0.145), held * withdraw)
    }
    const turn = end.bend[i] - start.bend[i]
    const tuck = i ? release * (running ? 1.51 : 1.28) : 0
    const pole = v()
    elbowPole(
      pole,
      upper.position,
      wrist,
      start.bend[i] + blend * Math.atan2(Math.sin(turn), Math.cos(turn)) - tuck,
    )
    limb(
      rig.arms[i],
      upper.position,
      wrist,
      pole,
      v(0, 0, -1).applyQuaternion(torso.quaternion),
      0.315,
      0.348,
    )
    if (i) rig.hand.position.copy(wrist)
    else {
      freeFist(hand.quaternion, rig.arms[0][1]).multiply(start.free.slerp(end.free, blend))
      hand.position.copy(wrist).sub(v().copy(heels[0]).applyQuaternion(hand.quaternion))
    }
  }
}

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
  // Local targets are solved independently on every frame. Blend from a
  // freshly solved pose so a seek into the first stride works in reverse.
  let previous
  function solve(action = 'idle', t = 0, opts = {}) {
    if (opts.from) {
      const { from, blend, ...target } = opts
      solve(from.action, from.t, from.opts)
      const start = rig.bat && rig.arms[1][2] && carryState(rig)
      previous ??= rig.root.children.map(() => ({
        position: new Vector3(),
        quaternion: new Quaternion(),
        scale: new Vector3(),
      }))
      rig.root.children.forEach((joint, i) => {
        previous[i].position.copy(joint.position)
        previous[i].quaternion.copy(joint.quaternion)
        previous[i].scale.copy(joint.scale)
      })
      solve(action, t, target)
      const end = start && carryState(rig)
      rig.root.children.forEach((joint, i) => {
        joint.position.lerp(previous[i].position, 1 - blend)
        if (joint === rig.bat && action === 'run') {
          // Choose the turn from the fixed carry angle. Adding stride sway
          // afterwards keeps a high finish from switching arcs at 180°.
          const neutral = carryFrame.quaternion
          const sway = transport.copy(neutral).invert().multiply(joint.quaternion)
          joint.quaternion.slerpQuaternions(previous[i].quaternion, neutral, blend)
          joint.quaternion.multiply(sway.slerp(identity, 1 - blend))
        } else joint.quaternion.slerp(previous[i].quaternion, 1 - blend)
        joint.scale.lerp(previous[i].scale, 1 - blend)
      })
      if (start) blendCarry(rig, blend, start, end, action === 'run')
      return
    }
    cursor = 0
    if (rig.finger) rig.finger.visible = false
    if (rig.openHand) rig.openHand.scale.y = 1
    if (role === 'umpire' && signals.has(action)) signal(rig, action, clamp(t))
    else if (rig.bat && action === 'out' && opts.walkOff) walkOff(rig, t, opts.walkOff)
    else if (rig.bat && action === 'salute') salute(rig, clamp(t))
    else if (rig.bat && action === 'recover') returnToGuard(rig, clamp(t), opts)
    else if (rig.bat && action === 'walkIn') walkIn(rig, clamp(t))
    else if (rig.bat && (action === 'charge' || action === 'retreat'))
      advance(rig, clamp(t), opts, action === 'retreat')
    else if (action === 'run') running(rig, t, opts)
    else if (action === 'bowl') bowling(rig, clamp(t), opts)
    else if (rig.bat && (action === 'stance' || action === 'guard'))
      guard(rig, opts.ready ?? 0, action === 'stance' ? (opts.breath ?? 1) * Math.sin(1.84 * t) : 0)
    else if (rig.bat && action === 'shot') batting(rig, clamp(t), opts)
    else if (action === 'catch' || action === 'throw')
      gathering(rig, role, clamp(t), opts, action === 'throw')
    else fielding(rig, role, action, t)
  }
  function pose(action, t, opts, skin = true) {
    solve(action, t, opts)
    if (role === 'bowler' && (action === 'bowl' || action === 'run' || action === 'idle')) {
      const hand = rig.arms[1][2]
      if (hand) {
        rig.hand.position.copy(seamGrip).applyQuaternion(hand.quaternion).add(hand.position)
        rig.hand.quaternion.copy(hand.quaternion)
        rig.hand.rotateZ(PI / 2)
      }
    }
    // Only upload elbow geometry for the final pose, never a blend source.
    if (rig.bat && skin) for (const arm of rig.arms) arm.flex()
  }
  // Seed flight from the exact seam orientation at release, even when
  // jumping straight into a replay without rendering the run-up.
  if (role === 'bowler') {
    rig.hand.release = [false, true].map((spin) => {
      pose('bowl', 0.72, { spin })
      return new Quaternion().setFromAxisAngle(handleAxis, PI).multiply(rig.hand.quaternion)
    })
  }
  pose(rig.bat ? 'stance' : 'idle', 0)
  return { root: rig.root, pose, batTip, batBase, hand: rig.hand }
}
