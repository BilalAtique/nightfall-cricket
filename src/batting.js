const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// Measure from the instant the ball reaches the striker. The live batter
// doesn't know the chosen shot until the tap. A replay does, so both must
// share the same pickup until that instant.
export function battingPose(g, u, scale, clock) {
  const { d, shot, r } = g
  const hand = d.hand ?? 1
  const guard = -0.32 * hand
  const distance = (d.advance || 0) / scale.z
  const start = distance ? -0.25 : -0.285
  const lift = distance ? -0.78 : start - 0.35
  const z = 9.3 - (d.advance || 0)
  if (g.phase === 'setup' || u < lift) {
    // Let the player tap twice while waiting. As the bowler approaches,
    // settle on delivery time so a replay always shows the same pickup.
    const elapsed = Math.max(0, clock - (g.guardStart ?? 0))
    const phase = (elapsed + 0.46) % 3.35
    const tap = (at) => 1 - smooth(Math.abs(phase - at) / 0.31)
    const idle = 0.32 * (1 - tap(0.46) - tap(1.12))
    const breath = g.phase === 'setup' ? 1 : 1 - smooth((u + 1.52) / 0.48)
    const set = 0.32 * smooth((lift - u) / 0.33)
    const ready = idle * breath + set * (1 - breath)
    return { z: 9.3, action: 'stance', t: elapsed, opts: { breath, ready } }
  }
  if (u < start) {
    const t = clamp((u - lift) / (start - lift))
    if (distance) return { z: 9.3 - d.advance * smooth(t), action: 'charge', t, opts: { distance, ready: 1 } }
    return { z, action: 'guard', t: 0, opts: { ready: t } }
  }
  const swung = shot?.timing != null
  const delay = swung && !(r || g.pending)?.hit ? Math.max(-0.126, Math.min(0.145, shot.timing)) : 0
  const cue = swung ? Math.max(start, Math.min(-0.001, shot.timing - 0.145)) : Infinity
  const pickup = (time) => 0.16 * clamp((time - start) / (-0.145 - start))
  const finish = (time) => clamp(0.45 + (time - delay) / 0.63)
  const opts = {
    ...shot,
    aim: hand * (shot?.aim ?? 0),
    contact: { x: (d.contact.x - guard) / scale.x, y: d.contact.y / scale.y, z: -0.65 / scale.z },
  }
  const recover = r?.stumping?.recover
  if (recover != null && u >= recover) {
    const t = clamp((u - recover) / 0.53)
    return {
      z: z + d.advance * smooth(t),
      action: 'retreat',
      t,
      opts: { ...opts, distance, fromShot: swung ? finish(recover) : undefined },
    }
  }
  const reaction = r?.duration + 0.16
  if (r?.wicket && u > reaction && !g.technique) {
    const blend = smooth((u - reaction) / 0.36)
    const from = blend < 1 ? battingPose(g, reaction, scale, clock) : null
    return { z, action: 'out', t: clock, opts: { from, blend } }
  }
  if (u < cue) {
    // Shoulder arms, then replace the toe. A batter stranded out of the
    // crease has less time to lower the blade before diving back.
    const leave = recover == null ? 0.44 : recover
    const f = clamp(u / leave)
    if (f >= 0.32) return { z, action: 'guard', t: 0, opts: { ready: (1 - f) / 0.68 } }
    return { z, action: 'shot', t: pickup(u) * (1 - smooth(f / 0.32)), opts: { contact: opts.contact } }
  }
  if (u < delay) {
    const from = pickup(cue)
    const fraction = clamp((u - cue) / (delay - cue))
    return { z, action: 'shot', t: from + (0.45 - from) * fraction, opts }
  }
  if (u < delay + 0.5) return { z, action: 'shot', t: finish(u), opts }
  return { z, action: 'recover', t: clamp((u - delay - 0.5) / 0.72), opts: { ...opts, fromShot: 1 } }
}
