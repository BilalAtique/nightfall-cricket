import { Vector3 } from 'three'
const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const mix = (a, b, u) => a + (b - a) * u
const target = new Vector3()

// Field cameras occupy fixed positions around the rope. Pan to the play,
// widen on a long throw and cut to the crease in a close race. The camera
// depends only on delivery time so a paused replay can be scrubbed backwards.
export function cameraFor(g, u, pos, signal, from, to, head, grip) {
  const { batting, replay, r, angle, prefs } = g
  const hand = g.d.hand ?? 1
  const high = prefs.camera === 'wide'
  const endOn = prefs.camera === 'tv'
  if (g.phase === 'intro') {
    if (g.intro < 2.28) {
      const arc = 1.06 - (0.48 * g.intro) / 2.28
      from.set(46 * Math.sin(arc), 31 - 4.7 * g.intro, 46 * Math.cos(arc))
      to.set(0, 2.1, -5)
      return 39 - g.intro * 2.4
    }
    const t = clamp((g.intro - 2.28) / 3.2)
    head.getWorldPosition(target)
    from.set(hand * (2.71 + 0.44 * t), 1.16 - 0.19 * t, 7.77 - 1.42 * t)
    to.set(target.x + hand * 0.44, 1.14 - 0.13 * t, target.z)
    return 20 + 11 * smooth(t)
  }
  // Keep the striker and crease fixed while comparing frames of a shot.
  if (g.technique) {
    const z = 9.05 - (g.d.advance || 0)
    if (angle === 'grip') {
      // Look over the leading forearm so both gloves stay visible on a pull.
      grip.getWorldPosition(to)
      from.set(to.x + hand * 0.65, to.y + 0.9, to.z - 1.53)
      to.y -= 0.031
      return 20.75
    }
    if (angle === 'blade') {
      // Hold the point of impact for individual frames. Widen to show the
      // feet and hands as the player scrubs away from the ball.
      const c = g.d.contact
      const wide = smooth((Math.abs(u) - 0.011) / 0.155)
      to.set(mix(c.x, -0.05 * hand, wide), mix(c.y - 0.025, 0.86, wide), mix(c.z, z, wide))
      from.set(
        to.x + hand * mix(1.26, 3.69, wide),
        to.y + mix(0.13, 0.38, wide),
        to.z - mix(1.64, 3.42, wide),
      )
      return mix(24, 36.4, wide)
    }
    if (angle === 'front') from.set(0.57 * hand, 1.09, z - 5.13)
    else if (angle === 'behind') from.set(2.46 * hand, 1.65, z + 4.42)
    else from.set(4.94 * hand, 1.27, z - 0.79)
    to.set(-0.05 * hand, 0.86, z)
    return 36.4
  }
  let fov = 41
  if (replay) {
    const q = clamp((g.time + 0.26) / 1.2)
    if (angle === 'end') {
      from.set(0.12, 2.74, -14.5)
      to.set(0, 1.12, 8.8)
      fov = 14.5
    } else if (angle === 'crease') {
      from.set(1.7 * hand, 0.45, 11.19)
      to.set(0.05, 0.77, 9.05)
      fov = 48
    } else if (angle === 'aerial') {
      const f = smooth(u / 0.64)
      const focus = mix(2, pos.z * 0.83, f)
      from.set(pos.x * 0.83 * f, 21 + smooth(u * 0.56) * 28, focus + 1)
      to.set(pos.x * 0.83 * f, 0, focus)
      return 66
    } else {
      from.set((5.17 - q * 0.48) * hand, 1.37, 6.3 + q * 2.5 - (g.d.advance || 0))
      to.set(0, 0.93, 8.78 - (g.d.advance || 0))
      fov = 38
    }
  } else if (batting && prefs.camera === 'helmet' && u < 0.105) {
    // Move the eye clear of the lead elbow as the delivery arrives.
    // Look down for a yorker, leave more room in front on a bouncer.
    const close = smooth((u + 0.18) / 0.15)
    const c = g.d.contact
    const rising = smooth((c.y - 0.64) / 0.71)
    head.getWorldPosition(from)
    from.x = mix(from.x, c.x + hand * 0.12, close * 0.59) + hand * 0.11 * close
    from.y += 0.072 + 0.15 * close
    from.z = mix(from.z - 0.126, c.z - 0.256 + rising * 0.67, close * 0.86)
    const focus = smooth((u + 0.27) / 0.3) * 0.98
    const ball = u < 0 ? g.d.at(Math.max(0, g.time)) : c
    const dz = from.z - ball.z
    const pitch = Math.min(1.46, Math.atan2(from.y - ball.y, Math.hypot(0.1, Math.max(0, dz - 0.085))))
    const yaw = Math.atan2(ball.x - from.x, Math.max(0.92, dz))
    let tilt = mix(0.073, pitch, focus)
    let pan = yaw * focus
    // Ease toward the ball's exit line. A nick or a miss should pass
    // behind the batter without pulling the view around to the keeper.
    if (u > 0 && r?.hit && !r.edge) {
      const chase = smooth(u / 0.094)
      const out = u < 0.068 ? r.at(0.068) : pos
      const dx = out.x - from.x
      const depth = from.z - out.z
      tilt = mix(tilt, Math.atan2(from.y - out.y, Math.max(0.12, Math.hypot(dx, depth))), chase)
      pan = mix(pan, Math.atan2(dx, Math.max(0.64, depth)), chase)
    }
    to.set(from.x + Math.sin(pan), from.y - Math.tan(tilt), from.z - Math.cos(pan))
    fov = 62 + 17 * close
  } else if (batting && !endOn) {
    if (high) {
      from.set(0.38 * hand, 4.32, 20.2)
      to.set(0.03, -0.15, 0.3)
      fov = 38
    } else {
      from.set(2.48 * hand, 1.94, 13.97)
      to.set(-0.46 * hand, 0.19, 1.7)
      fov = 42
    }
  } else {
    const push = smooth((g.time + 1.42) / 1.86)
    from.set(mix(1.48, -0.45, push), mix(7.6, 7.26, push), -39.8)
    to.set(0.05, mix(-0.92, 0.36, push), mix(-1, 4.7, push))
    fov = mix(18.9, 10.2, push)
  }
  if (!r) return fov
  if (signal) {
    const pan = smooth((u - r.duration - 0.25) / 2)
    if (signal === 'salute') {
      from.set((3 + pan * 0.45) * hand, 1.42, 6.5 + pan * 0.45)
      to.set(0.39 * hand, 1.28, 9.4)
    } else {
      from.set(-1.43 + pan * 0.78, 1.22, -7.72 - pan * 0.28)
      to.set(0.44, 1.08, -11.7)
    }
    return 39
  }
  // Hold the side-on view for a close look at the bails on a replay.
  if (r.wicket === 'Bowled' && u > (replay ? 0.32 : 0.13)) {
    const pan = smooth((u - 0.15) / 2)
    from.set((3.25 - pan * 0.62) * hand, 0.61, 10.87 - pan * 0.45)
    to.set(-0.46 * hand, 0.68, 9.76)
    return 39
  }
  if (r.stumping && (g.check || u >= 0.105)) {
    from.set(7.6 * hand, 1.08, 8.84)
    to.set(0, 0.92, 9.37)
    return 19
  }
  if (!r.hit && !r.pad && !r.passedKeeper) {
    if (g.phase === 'result' || (!replay && batting && prefs.camera === 'helmet' && u >= 0.105)) {
      from.set(4.6 * hand, 1.12, 11.94)
      to.set(-0.84 * hand, 1.03, 9.57)
      return 31
    }
    return fov
  }
  const cut = replay
    ? angle === 'crease'
      ? 0.51
      : 0.36
    : prefs.camera === 'helmet' && batting
      ? 0.105
      : 0.225
  const end = r.throwEnd
  const close = r.throwTime != null && (r.wicket === 'Run out' || (r.attempts && r.runMargin < 0.42))
  const finish = g.check || (end && u >= Math.max(r.throwTime, r.duration - (close ? 0.72 : 0.48)))
  if (finish) {
    // Looking square along the popping crease makes a tight finish legible.
    const left = (r.attempts % 2 === 1) === (end === -1)
    from.set((left ? -1 : 1) * (close ? 9.8 : 14), close ? 1.38 : 2.24, end * 8.84)
    to.set(0, 0.87, end * (close ? 9.28 : 9.74))
    return close ? 21 : 22
  }
  if (u < cut || (r.fieldTime < 0.25 && r.throwTime == null)) return fov
  const dir = r.aim ?? Math.PI
  const dx = Math.sin(dir),
    dz = -Math.cos(dir)
  const side = (replay ? -1 : 1) * (dx < 0 ? -1 : 1)
  const tower = replay ? 0.85 : 0.56
  const lateral = Math.sqrt(1 - tower * tower) * side
  const range = Math.max(0, Math.hypot(pos.x, pos.z - 8.65))
  const dist = Math.min(1, range / 35)
  from.set(66 * (dx * tower - dz * lateral), replay ? 4.6 : 13.5, 66 * (dz * tower + dx * lateral))
  const aim = r.at(Math.min(r.duration, Math.max(0, u + 0.087)))
  to.set(aim.x, Math.max(1.06, aim.y * 0.94), aim.z)
  // Preserve a strip of turf in the frame at the top of a towering drive.
  const lift = clamp((pos.y - 3) / 13)
  const gather = r.fielderIndex >= 0 ? smooth((u - r.fieldTime + 0.74) / 0.74) : 0
  const throwing = r.throwTime == null ? 0 : smooth((u - r.throwTime + 0.32) / 0.46)
  if (gather > 0) to.lerp(target.set(pos.x, Math.max(0.88, pos.y * 0.85), pos.z), gather * (1 - throwing))
  const width = mix(mix(10.5 + dist * 1.9 + lift * 12.5, 5.7, gather), 13.6, throwing)
  return (2 * Math.atan(width / (2 * from.distanceTo(to))) * 180) / Math.PI
}
