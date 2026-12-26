const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// The first tap rebounds into the second. The longer pause has a gentle
// waggle at the wrists. The rig itself eases the blade onto the turf.
function waitingLift(elapsed) {
  const beat = elapsed % 3.35
  if (beat < 0.66) return 0.29 * Math.sin((Math.PI * beat) / 0.66)
  const rise = Math.min(1, (beat - 0.66) / 0.41, (3.35 - beat) / 0.49)
  const hover = 0.3 + 0.035 * Math.sin((beat - 0.66) * 4.2)
  return hover * Math.sin(Math.PI * 0.5 * rise)
}

function pickup(time, start) {
  // Accelerate from the raised guard, then coast to a stop if the
  // player leaves the ball. Integrate a trapezoidal velocity profile.
  const duration = -0.129 - start
  const t = Math.min(duration, Math.max(0, time - start))
  const ramp = 0.021
  const rate = 0.16 / (duration - ramp)
  const edge = Math.min(t, duration - t)
  const travel = edge < ramp ? (edge * edge) / (2 * ramp) : edge - ramp / 2
  const phase = t < duration / 2 ? rate * travel : 0.16 - rate * travel
  return { phase, speed: rate * Math.min(1, edge / ramp) }
}

// A very late hit can leave less than a display frame until contact.
// Stretch only the committed portion in automatic playback. Preserve
// explicit replay rates and any time in this frame before the tap.
export function battingStep(g, u, dt, rate) {
  const step = dt * rate
  if (u >= 0 || !(g.r || g.pending)?.hit || !(g.shot?.timing > 0) || (g.replay && g.rate)) return step
  const remaining = Math.max(0.001, 0.145 - g.shot.timing)
  const limit = remaining / 0.125
  if (limit >= rate || u + step <= -remaining) return step
  const beforeTap = Math.max(0, -remaining - u)
  return beforeTap + (dt - beforeTap / rate) * limit
}

// A hit is locked to contact. A missed bat passes the crease early or late.
// Use this same origin for the swing, its follow-through and the replay trail.
export function swingDelay({ shot, r, pending }) {
  return shot?.timing != null && !(r || pending)?.hit ? Math.max(-0.126, Math.min(0.145, shot.timing)) : 0
}

// Measure from the instant the ball reaches the striker. The live batter
// doesn't know the chosen shot until the tap. A replay does, so both must
// share the same pickup until that instant.
export function battingPose(g, u, scale, clock) {
  const { d, shot, r } = g
  const hand = d.hand ?? 1
  const guard = -0.32 * hand
  const distance = (d.advance || 0) / scale.z
  const start = distance ? -0.25 : -0.285
  // Against slower bowling there is time for a longer, less hurried lift.
  // Keep the two skips down the wicket tied to their original footfalls.
  const flight = smooth((d.contactTime - 0.55) / 0.45)
  const lift = distance ? -0.78 : start - 0.35 - 0.115 * flight
  const z = 9.3 - (d.advance || 0)
  if (g.phase === 'setup' || u < lift) {
    // Blend away the live idle clock before release, even for the slowest
    // spinner. Full replay starts at release and Bat cam at -0.97 s.
    const elapsed = Math.max(0, clock - (g.guardStart ?? 0))
    const settled = -Math.max(1.04, d.contactTime + 0.08)
    const breath = g.phase === 'setup' ? 1 : smooth((settled - u) / 0.48)
    const set = 0.31 * Math.sin(Math.PI * 0.5 * clamp((lift - u) / 0.32))
    const ready = waitingLift(elapsed) * breath + set * (1 - breath)
    return { z: 9.3, action: 'stance', t: elapsed, opts: { breath, ready } }
  }
  if (u < start) {
    const t = clamp((u - lift) / (start - lift))
    if (distance) return { z: 9.3 - d.advance * smooth(t), action: 'charge', t, opts: { distance, ready: 1 } }
    return { z, action: 'guard', t: 0, opts: { ready: t } }
  }
  const swung = shot?.timing != null
  const result = r || g.pending
  const delay = swingDelay(g)
  const cue = swung ? Math.max(start, Math.min(-0.001, shot.timing - 0.145)) : Infinity
  // Estimate the horizontal face normal from the change in ball velocity.
  // Both speeds are in km/h. An edge glances away from the face.
  let deflection
  if (
    result?.hit &&
    !result.edge &&
    result.speed &&
    (shot?.type === 'drive' ||
      shot?.type === 'defend' ||
      shot?.type === 'pull' ||
      shot?.type === 'cut' ||
      shot?.type === 'sweep')
  ) {
    const lateral = hand * result.speed * Math.sin(result.aim)
    const forward = d.arrivalSpeed + result.speed * Math.cos(result.aim)
    const limit = shot.type === 'pull' || shot.type === 'cut' ? 0.9 : 0.58
    deflection = Math.max(-limit, Math.min(limit, Math.atan2(lateral, forward)))
  }
  const finish = (time) => {
    const elapsed = time - delay
    // A glancing stroke still follows through as the ball runs past.
    let rate = result?.edge ? 0.64 : 1
    if (deflection != null) {
      // Let the ball clear the bat on a checked stroke. Compare its pace
      // along the swing with the rig's exit speed at the lower blade (m/s).
      const pace = (result.speed / 3.6) * Math.cos(hand * result.aim - deflection * 0.55)
      // Sweeps strike nearer the toe on low balls, where the longer
      // lever moves faster for the same amount of wrist rotation.
      const sweep = shot.type === 'sweep'
      const blade = (shot.type === 'defend' ? 5 : sweep ? 40 : 27) * scale.z
      // A ball guided behind square can have almost no forward speed.
      // Check the wrists until it has passed the edge of the blade.
      const fine =
        sweep || shot.type === 'cut' || shot.type === 'pull'
          ? smooth((Math.abs(result.aim) - 1.29) / 0.37)
          : 0
      rate = Math.max((sweep ? 0.14 : 0.22) * (1 - fine) + 0.02 * fine, clamp(pace / blade))
      if (shot.type === 'drive') {
        // Check the extension on a square drive at chest height or full
        // reach until the ball clears the side of the blade.
        const raised = smooth((opts.contact.y - 0.86) / 0.34)
        const wide = smooth((opts.contact.x - 0.93) / 0.31)
        rate *= 1 - 0.87 * Math.max(raised, wide) * smooth((Math.abs(result.aim) - 0.8) / 0.46)
      }
    }
    // Keep the separation speed until the ball clears the blade. Then
    // ease to rest exactly as the feet start back to guard. Match the
    // incoming slope so a checked shot never races to catch up.
    const clear = 0.035
    if (elapsed <= clear) return 0.45 + (elapsed * rate) / 0.63
    const atClearance = 0.45 + (clear * rate) / 0.63
    const duration = 0.5 - clear
    const t = clamp((elapsed - clear) / duration)
    return atClearance + (1 - atClearance) * smooth(t) + ((rate * duration) / 0.63) * t * (1 - t) ** 2
  }
  // A late tap leaves less than the normal 145 ms to reach the ball.
  // A block already has a short pickup. A miss can finish after the ball.
  const hurry = swung && !delay && shot.type !== 'defend' ? smooth((shot.timing - 0.016) / 0.074) : 0
  // Use the recorded exit side in the batter's local frame. Never move
  // the ball or change the shot result to fit the rendered bat.
  const edgeSide = result?.edge ? Math.sign(hand * result.aim) : 0
  const nearby = edgeSide && Math.abs(u) < 0.1 && (u < 0 ? d.at(d.contactTime + u) : result.at(u))
  const opts = {
    ...shot,
    missed: swung && result?.hit === false,
    deflection,
    exitAngle: deflection == null ? undefined : hand * result.aim,
    edgeSide,
    edgeBall: nearby
      ? { x: (nearby.x - guard) / scale.x, y: nearby.y / scale.y, z: (nearby.z - z) / scale.z }
      : null,
    hurry,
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
    return {
      z,
      action: 'shot',
      t: pickup(u, start).phase * (1 - smooth(f / 0.32)),
      opts: { contact: opts.contact },
    }
  }
  if (u < delay) {
    const { phase, speed } = pickup(cue, start)
    const duration = delay - cue
    const fraction = clamp((u - cue) / duration)
    const travel = 0.45 - phase
    // Start the downswing sooner on a late tap. Match the incoming speed
    // at the tap and fade that correction before the strike.
    const early = 0.55 * hurry
    const correction = (speed * duration - travel * (1 + early)) * Math.max(0, 1 - fraction / 0.3) ** 2
    const t = phase + fraction * (travel * (1 + early * (1 - fraction)) + correction)
    return { z, action: 'shot', t, opts }
  }
  if (u < delay + 0.5) return { z, action: 'shot', t: finish(u), opts }
  return { z, action: 'recover', t: clamp((u - delay - 0.5) / 0.72), opts: { ...opts, fromShot: 1 } }
}
