// Coordinates in metres. The striker faces -Z and a right-hander's off side is +X.
// All times are simulation seconds. Speeds in the public API are in km/h.
const G = 9.81
const BALL = 0.036
const WICKET = 10.06
const HALF_WIDTH = 0.1143
const BAILS = 0.711
const CONTACT = 8.65
const RELEASE = { x: 0.55, y: 2.18, z: -8.7 }
const ROPE = 68
const STEP = 1 / 120
const RAD = Math.PI / 180
const AIR_DRAG = 0.0074
const BACKSPIN_LIFT = 0.0012
const windows = { club: 0.14, pro: 0.105, elite: 0.078 }

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(v, hi))
const mix = (a, b, f) => a + (b - a) * f
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const between = (a, b, f) => ({ x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f) })

function randomSource(seed) {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let v = Math.imul(state ^ (state >>> 15), state | 1)
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61)
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}

export function defaultField() {
  return [
    { x: 0, z: 14.8 }, // keeper
    { x: 1.35, z: -6.6 }, // bowler in follow-through
    { x: 3.9, z: 15.3 }, // slip
    { x: 25, z: 6 }, // point
    { x: 23, z: -9 }, // cover
    { x: 12, z: -21 }, // mid-off
    { x: -13, z: -20 }, // mid-on
    { x: -26, z: 9 }, // square leg
    { x: -46, z: -34 }, // deep midwicket
    { x: -24, z: -56 }, // long-on
    { x: 26, z: 52 }, // third man
  ]
}

// Approximate air resistance with a linear decrease in horizontal velocity
// over each short leg of the delivery. Invert that motion to find pitch time.
const decel = 0.18
const flightTime = (d, v) => (2 * d) / (v * (1 + Math.sqrt(1 - (2 * decel * d) / v)))
const travel = (v, t) => v * t * (1 - (decel * t) / 2)

function bounceHeight(v, t) {
  while (v > 0.2) {
    const duration = (2 * v) / G
    if (t < duration) return BALL + t * (v - (G * t) / 2)
    t -= duration
    v *= 0.48
  }
  return BALL
}

export function makeDelivery({ seed = 1, difficulty = 'club', style, line, length, speed } = {}) {
  const rnd = randomSource(seed)
  const choice = rnd()
  style ??=
    choice < 0.29
      ? 'pace'
      : choice < 0.52
        ? 'swing'
        : choice < 0.7
          ? 'seam'
          : choice < 0.9
            ? 'spin'
            : 'slower'
  const spin = style === 'spin'
  const sign = rnd() < 0.5 ? -1 : 1
  const pace = spin ? 76 + rnd() * 17 : style === 'slower' ? 104 + rnd() * 16 : 129 + rnd() * 15
  const depth = rnd()
  const target = spin
    ? 2.6 + 3.9 * rnd()
    : depth < 0.12
      ? 7.1 + 1.4 * rnd()
      : depth < 0.31
        ? -1.1 + 3.3 * rnd()
        : 2.3 + 4.6 * rnd()
  const width = rnd()
  const channel =
    width < 0.03 ? (sign === 1 ? 0.97 : -0.84) : width < 0.4 ? (rnd() - 0.5) * 0.3 : rnd() * 1.16 - 0.48
  speed = clamp(speed ?? pace + (difficulty === 'elite' ? 5 : difficulty === 'pro' ? 2 : 0), 65, 160)
  length = clamp(length ?? target, -1.6, 8.55)
  line = clamp(line ?? channel, -1.5, 1.5)

  const label =
    {
      spin: sign === 1 ? 'Leg break' : 'Off break',
      swing: sign === 1 ? 'Outswing' : 'Inswing',
      pace: 'Fast',
      seam: 'Seam',
      slower: 'Slower ball',
    }[style] ?? 'Fast'
  const swing = sign * (style === 'swing' ? 2.5 + rnd() * 2.8 : spin ? -0.62 : 0.36)
  const turn = sign * (spin ? 0.065 + rnd() * 0.075 : style === 'seam' ? 0.018 + rnd() * 0.045 : 0.005)
  const restitution = (spin ? 0.53 : 0.56) + 0.09 * rnd()
  const retention = (spin ? 0.74 : 0.8) + 0.06 * rnd()
  const pitchDistance = length - RELEASE.z

  // Solve launch elevation while preserving the selected release speed.
  let vz = speed / 3.6
  let vy, bounceTime
  for (let i = 0; i < 4; i++) {
    bounceTime = flightTime(pitchDistance, vz)
    vy = (BALL - RELEASE.y) / bounceTime + (G * bounceTime) / 2
    if (i < 3) vz = Math.sqrt((speed / 3.6) ** 2 - vy ** 2)
  }
  const vz2 = vz * (1 - decel * bounceTime) * retention
  const vy2 = (G * bounceTime - vy) * restitution
  const timeAtZ = (z) =>
    z < length ? flightTime(z - RELEASE.z, vz) : bounceTime + flightTime(z - length, vz2)
  const contactTime = timeAtZ(CONTACT)
  const wicketTime = timeAtZ(WICKET)
  const bend = (t) => {
    const a = Math.min(t, bounceTime)
    return swing * a * (a / 2 + (t - a) * retention)
  }
  // Separate the final line from the path to it. Swing curves in the air,
  // while seam and spin change horizontal direction only at impact.
  const slope = (line - RELEASE.x - bend(contactTime) - turn * (CONTACT - length)) / (CONTACT - RELEASE.z)
  function at(t) {
    t = clamp(t, 0, bounceTime + 1 / decel)
    const after = t - bounceTime
    const z = after < 0 ? RELEASE.z + travel(vz, t) : length + travel(vz2, after)
    const x = RELEASE.x + slope * (z - RELEASE.z) + bend(t) + turn * Math.max(0, z - length)
    const y = after < 0 ? RELEASE.y + t * (vy - (G * t) / 2) : bounceHeight(vy2, after)
    return { x, y: Math.max(BALL, y), z }
  }
  const contact = at(contactTime)
  const wicket = at(wicketTime)
  const wide = line < -0.72 || line > 0.88 || contact.y > 1.95
  const onTarget =
    Math.hypot(Math.max(0, Math.abs(wicket.x) - HALF_WIDTH), Math.max(0, wicket.y - BAILS)) <= BALL
  const suggestedType =
    contact.y > 0.79 ? (line > 0.21 ? 'cut' : 'pull') : spin && line < 0.24 ? 'sweep' : 'drive'
  const lengthLabel =
    length >= 7.1
      ? 'Yorker'
      : length >= 5.4
        ? 'Full'
        : length >= 2.4
          ? 'Good length'
          : length >= 0.8
            ? 'Short'
            : 'Bouncer'
  return {
    seed,
    difficulty,
    at,
    timeAtZ,
    contact,
    contactTime,
    wicket,
    wicketTime,
    bounceTime,
    bounce: at(bounceTime),
    speed,
    style,
    label,
    line,
    length,
    lengthLabel,
    suggestedType,
    onTarget,
    wide,
  }
}

function finish(result, delivery) {
  const { runs, extra, wicket, boundary } = result
  const label = extra === 'Leg bye' ? runs + (runs === 1 ? ' leg bye' : ' leg byes') : extra
  return {
    pad: false,
    padPoint: null,
    padTime: null,
    ...result,
    legal: !delivery.noBall && extra !== 'Wide',
    runningRuns: boundary || extra === 'Wide' ? 0 : runs,
    batRuns: extra ? 0 : runs,
    outcome: wicket || label || boundary || (runs === 0 ? 'Dot ball' : runs === 1 ? '1 run' : runs + ' runs'),
  }
}

function missed(delivery, fielders, timingLabel) {
  const wide = delivery.wide && !delivery.noBall
  const bowled = delivery.onTarget && !wide && !delivery.noBall && !delivery.freeHit
  const keeperZ = clamp(fielders[0]?.z ?? 14.8, 11.2, 19)
  const duration = (bowled ? delivery.wicketTime : delivery.timeAtZ(keeperZ)) - delivery.contactTime
  const at = (t) => delivery.at(delivery.contactTime + clamp(t, 0, duration))
  return finish(
    {
      at,
      duration,
      runs: wide ? 1 : 0,
      wicket: bowled ? 'Bowled' : null,
      extra: wide ? 'Wide' : null,
      timingLabel,
      quality: 0,
      speed: 0,
      distance: 0,
      ropeDistance: 0,
      hit: false,
      aim: null,
      edge: false,
      landedAt: null,
      boundary: null,
      throwTime: null,
      throwEnd: null,
      fielderIndex: bowled ? -1 : 0,
      fieldTime: duration,
      fieldPoint: bowled ? null : at(duration),
    },
    delivery,
  )
}

// Sweep the incoming ball against the two angled shin guards. These
// dimensions approximate the ankle/knee positions of the batting rig in
// stance, on the front foot and during the follow-through. The ball can
// pass over the knee, through the gap, or miss the pads on either side.
function padContact(delivery, timing) {
  const phase = Number.isFinite(timing) ? 0.45 + (0.02 - timing) / 0.63 : 0
  const stride = clamp((phase - 0.135) / 0.28)
  const follow = clamp((phase - 0.45) / 0.26)
  const shift = stride * clamp(delivery.line * 0.7, -0.32, 0.3)
  for (const front of [true, false]) {
    const ankleX = front ? -0.31 + shift - 0.04 * stride : -0.24 + 0.35 * shift
    const kneeX = front ? -0.18 + shift - 0.17 * stride : -0.088 + 0.35 * shift - 0.082 * follow
    const ankleZ = front ? 9.01 - 0.207 * stride : 9.51
    const kneeZ = front ? 8.97 - 0.17 * stride : 9.43 - 0.17 * follow
    const kneeY = front ? 0.49 + 0.04 * stride : 0.454 - 0.025 * follow
    // First contact takes priority even when the projected path crosses both.
    for (let z = Math.min(ankleZ, kneeZ) - 0.14; z < ankleZ + 0.14; z += 0.01) {
      const t = delivery.timeAtZ(z)
      const point = delivery.at(t)
      const h = clamp((point.y - 0.1) / (kneeY - 0.1))
      const dx = point.x - mix(ankleX, kneeX, h)
      const dy = point.y - mix(0.1, kneeY, h)
      const dz = point.z - mix(ankleZ, kneeZ, h)
      const radius = BALL + mix(0.077, 0.091, h)
      if (dx * dx + dy * dy + dz * dz <= radius ** 2) {
        return { point, time: t - delivery.contactTime, side: dx / radius }
      }
    }
  }
  return null
}

// MCC Laws 23 and 36. Only a missed stroke or a leave reaches this path.
// Give marginal projections to the batter rather than awarding a clipping LBW.
function offPads(delivery, timing, pad, fielders, timingLabel, rnd) {
  const { point, time, side } = pad
  const attempted = Number.isFinite(timing)
  const { bounce, wicket } = delivery
  const inLine = point.x >= -HALF_WIDTH && (point.x <= HALF_WIDTH || !attempted)
  const lbw =
    !delivery.noBall &&
    !delivery.freeHit &&
    bounce.x >= -HALF_WIDTH &&
    inLine &&
    Math.abs(wicket.x) <= HALF_WIDTH &&
    wicket.y <= BAILS
  const angle = clamp(side * 1.8 + rnd() * 0.28 - 0.14, -1.54, 1.54)
  const velocity = (delivery.speed / 3.6) * (0.14 + 0.18 * Math.abs(side))
  const track = trace(
    point,
    { angle, velocity, elevation: (rnd() - 0.6) * 0.33 },
    fieldersAtStart(fielders, rnd),
  )
  const duration = time + (lbw ? Math.min(0.5, track.fieldTime) : track.fieldTime)
  const at = (t) =>
    t < time ? delivery.at(delivery.contactTime + Math.max(0, t)) : track.at(Math.min(t, duration) - time)
  const result = {
    at,
    duration,
    runs: 0,
    wicket: lbw ? 'LBW' : null,
    extra: null,
    pad: true,
    padTime: time,
    padPoint: point,
    hit: false,
    aim: angle,
    edge: false,
    timingLabel,
    quality: 0,
    speed: 0,
    distance: 0,
    ropeDistance: 0,
    landedAt: track.landedAt != null && time + track.landedAt <= duration ? time + track.landedAt : null,
    boundary: null,
    throwTime: null,
    throwEnd: null,
    fieldTime: duration,
    fielderIndex: lbw ? -1 : track.fielderIndex,
    fieldPoint: lbw || track.fielderIndex < 0 ? null : track.last,
  }
  if (!lbw && attempted && track.fielderIndex !== -1) {
    // A deflection takes longer to locate than a deliberate stroke.
    Object.assign(result, runBetweenWickets({ at, last: track.last, fieldTime: duration }, rnd, false, 0.42))
    if (result.runs) result.extra = 'Leg bye'
  }
  return finish(result, delivery)
}

function shotPenalty(type, { x, y }, aim) {
  const off = Math.sin(aim)
  switch (type) {
    case 'pull':
      return 0.45 * clamp((0.83 - y) / 0.7) + 0.22 * clamp(x * 2) + 0.18 * clamp(off)
    case 'cut':
      return 0.39 * clamp((0.74 - y) / 0.63) + 0.27 * clamp((0.2 - x) * 2) + 0.18 * clamp(-off)
    case 'sweep':
      return 0.55 * clamp((y - 0.62) / 0.64) + 0.2 * clamp(x * 1.8) + 0.16 * clamp(off)
    case 'defend':
      return 0
    default:
      return 0.47 * clamp((y - 0.76) / 0.67) + 0.085 * off ** 2
  }
}

// A straight bat can lift a full delivery. On shorter balls a horizontal
// bat gets its leverage square of the wicket, and a yorker leaves little
// room to get under the ball even with excellent timing.
function loftPenalty(type, { x, y }, aim) {
  const off = Math.sin(aim)
  const yorker = 0.16 * clamp((0.28 - y) / 0.2)
  if (type === 'drive') {
    const across = Math.max(0, Math.abs(x) - 0.22 - Math.sign(x) * off)
    return yorker + 0.14 * clamp(across / 0.36)
  }
  return yorker + 0.17 * clamp(1 - (type === 'cut' ? off : -off) * 1.8)
}

function batImpact(delivery, timing, aim, loft, type, difficulty, rnd) {
  if (timing == null || !Number.isFinite(timing)) return { timingLabel: 'Left alone' }
  const defend = type === 'defend'
  const pos = delivery.contact
  const reach = clamp((Math.abs(pos.x - 0.06) - 0.5) / 0.5) + clamp((pos.y - 1.35) / 0.6)
  const penalty =
    shotPenalty(type, pos, aim) + 0.22 * reach + (loft && !defend ? loftPenalty(type, pos, aim) : 0)
  const window = (windows[difficulty] ?? windows.club) * (defend ? 1.3 : 1) * (1 - 0.34 * penalty)
  const error = timing / window
  const off = Math.abs(error)
  if (off > 1 || Math.abs(pos.x - 0.04) > 1.0 || pos.y > 1.96) {
    return { timingLabel: timing < 0 ? 'Too early' : 'Too late' }
  }
  const timingLabel = off <= 0.19 ? 'Perfect' : off <= 0.42 ? 'Good' : timing < 0 ? 'Early' : 'Late'
  const quality = clamp(1 - off ** 1.65 - penalty)
  const edge = off > 0.83 || (off > 0.47 && quality < 0.28 && rnd() < 0.6)
  const jitter = rnd() * 2 - 1
  // Late contact opens the face to the off side. Thin edges can go back
  // through the cordon, keeping some pace from the incoming ball.
  if (edge) {
    const side = timing > 0 || pos.x > 0.24 ? 1 : -1
    const angle = side * (133 + 47 * rnd()) * RAD
    const velocity = (delivery.speed / 3.6) * (0.39 + 0.42 * rnd())
    return { timingLabel, quality, edge, angle, velocity, elevation: (jitter * 12 + (loft ? 11 : 4)) * RAD }
  }
  const angle = defend
    ? aim * 0.45 + jitter * 0.15
    : aim + error * 0.52 + jitter * (0.026 + 0.21 * (1 - quality))
  const power = loft ? 7 + 28 * quality + 2.6 * quality ** 3 : 7 + 29 * quality
  const velocity = defend
    ? 2 + rnd() * 3 + 4 * (1 - quality)
    : (power + jitter * 1.5) * (type === 'sweep' ? 0.94 : 1)
  const elevation = defend
    ? -18
    : loft
      ? 33 + 18 * (1 - quality) + 6 * jitter
      : (type === 'pull' ? 2 : type === 'cut' ? 1 : -0.5) + 5 * jitter + (1 - quality) * 8
  return { timingLabel, quality, edge, angle, velocity, elevation: elevation * RAD }
}

function fieldersAtStart(fielders, rnd) {
  return fielders.map(({ x, z }, i) => ({
    x,
    z,
    reaction: i === 0 ? 0.09 : i === 1 ? 0.36 : 0.19 + 0.12 * rnd(),
    reach: (i === 0 ? 1.12 : i === 1 ? 0.66 : 0.84) + rnd() * 0.32,
    pace: 6.9 + 1.3 * rnd(),
  }))
}

function intercept(fielders, p, t) {
  if (p.y > 2.35) return -1
  for (let i = 0; i < fielders.length; ++i) {
    const f = fielders[i]
    const moving = Math.max(0, t - f.reaction)
    // Accelerate to a sprint over 1.3 seconds. A fielder reaching above
    // shoulder height cannot also dive horizontally at full stretch.
    const run = f.pace * (moving < 1.3 ? moving ** 2 / 2.6 : moving - 0.65)
    const radius = run + f.reach * (1 - 0.55 * clamp((p.y - 1.5) / 0.85))
    if ((p.x - f.x) ** 2 + (p.z - f.z) ** 2 <= radius ** 2) return i
  }
  return -1
}

// Keep live play inside the ground, but display carry for a six as the
// distance it would travel before landing on flat turf beyond the rope.
function extraCarry(y, h, vy) {
  let d = 0
  while (y > BALL) {
    const drag = AIR_DRAG * Math.hypot(h, vy) * STEP
    const oldY = vy
    vy = vy * (1 - drag) - (G - BACKSPIN_LIFT * h * h) * STEP
    h *= 1 - drag
    const dy = ((oldY + vy) * STEP) / 2
    d += h * STEP * (y + dy < BALL ? (BALL - y) / dy : 1)
    y += dy
  }
  return d
}

// Integrate once per shot so replay and live play can sample the same path
// at any frame rate. The rope terminates play before a fielder outside it.
function trace(start, impact, fielders) {
  const { angle, elevation, velocity } = impact
  const horizontal = Math.cos(elevation) * velocity
  let vx = Math.sin(angle) * horizontal
  let vz = -Math.cos(angle) * horizontal
  let vy = Math.sin(elevation) * velocity
  let rolling = false
  let landedAt = null
  let boundary = null
  let carry = 0
  let fielderIndex = -1
  let t = 0
  let p = start
  const path = [start]
  while (t < 12) {
    const h = Math.hypot(vx, vz)
    const speed = Math.hypot(h, vy)
    const drag = rolling
      ? Math.min(1, (1.95 / Math.max(h, 0.01) + 0.002 * h) * STEP)
      : AIR_DRAG * speed * STEP
    const lift = landedAt === null ? BACKSPIN_LIFT * h * h : 0
    const oldY = vy
    vx *= 1 - drag
    vz *= 1 - drag
    vy = rolling ? 0 : vy * (1 - drag) - (G - lift) * STEP
    const next = { x: p.x + vx * STEP, z: p.z + vz * STEP, y: p.y + ((oldY + vy) * STEP) / 2 }
    const radius = Math.hypot(next.x, next.z)
    let fraction = 1
    if (radius >= ROPE) {
      const before = Math.hypot(p.x, p.z)
      fraction = (ROPE - before) / (radius - before)
    }
    if (!rolling && next.y <= BALL) {
      const contact = (p.y - BALL) / (p.y - next.y)
      if (contact <= fraction) {
        landedAt ??= t + STEP * contact
        vy = -vy * 0.46
        rolling = vy < 0.65
        vx *= 0.82
        vz *= 0.82
        next.y = BALL
        if (rolling) vy = 0
      }
    }
    t += STEP * fraction
    p = fraction < 1 ? between(p, next, fraction) : next
    path.push(p)
    if (radius >= ROPE) {
      boundary = landedAt === null ? 'Six' : 'Four'
      if (landedAt === null) carry = extraCarry(p.y, Math.hypot(vx, vz), vy)
      break
    }
    fielderIndex = intercept(fielders, p, t)
    if (fielderIndex !== -1 || (rolling && h < 0.01 && !fielders.length)) break
  }
  function at(time) {
    if (time >= t) return { ...p }
    const i = Math.min(Math.floor(Math.max(0, time) / STEP), path.length - 2)
    const segment = i === path.length - 2 ? t - i * STEP : STEP
    return between(path[i], path[i + 1], clamp((time - i * STEP) / segment))
  }
  return { at, fieldTime: t, last: p, fielderIndex, boundary, landedAt, carry }
}

function runBetweenWickets(track, rnd, defend, hesitation = 0) {
  const { last: p, fieldTime } = track
  const throwEnd = p.z > 0 ? 1 : -1
  const target = { x: 0, z: throwEnd * WICKET, y: 0.5 }
  const range = distance(p, target)
  const throwTime = fieldTime + 0.44 + rnd() * 0.25
  const flight = range / (25 + rnd() * 7) + 0.08
  const duration = throwTime + flight
  const first = 2.66 + rnd() * 0.25 + (defend ? 0.55 : hesitation)
  const turn = 2.85 + rnd() * 0.22
  const runs = clamp(Math.floor((duration - first) / turn) + 1, 0, 3)
  const margin = first + runs * turn - duration
  const wicket = !defend && margin >= 0 && margin < 0.09 && runs < 3 && rnd() < 0.14 ? 'Run out' : null
  function at(t) {
    if (t <= fieldTime) return track.at(t)
    if (t < throwTime) {
      const f = (t - fieldTime) / (throwTime - fieldTime)
      return { ...p, y: mix(p.y, 1.83, f * f * (3 - 2 * f)) }
    }
    const f = clamp((t - throwTime) / flight)
    const ball = between({ ...p, y: 1.83 }, target, f)
    ball.y += (G * flight ** 2 * f * (1 - f)) / 2
    return ball
  }
  return { at, duration, throwTime, throwEnd, runs, wicket }
}

export function resolveShot({
  delivery,
  timing,
  aim = 0,
  loft = false,
  type = 'drive',
  seed = delivery.seed,
  difficulty = delivery.difficulty,
  fielders = defaultField(),
}) {
  const rnd = randomSource(seed ^ 0x76fa8972)
  const impact = batImpact(delivery, timing, aim, loft, type, difficulty, rnd)
  if (impact.velocity == null) {
    const pad = padContact(delivery, timing)
    return pad
      ? offPads(delivery, timing, pad, fielders, impact.timingLabel, rnd)
      : missed(delivery, fielders, impact.timingLabel)
  }
  const track = trace(delivery.contact, impact, fieldersAtStart(fielders, rnd))
  const { last, fieldTime, fielderIndex, boundary, landedAt } = track
  const fielded = fielderIndex !== -1
  const ropeDistance = distance(delivery.contact, last)
  const caught = fielded && landedAt === null && !delivery.noBall && !delivery.freeHit
  const result = {
    at: track.at,
    duration: fieldTime,
    runs: boundary === 'Six' ? 6 : boundary === 'Four' ? 4 : 0,
    wicket: caught ? 'Caught' : null,
    extra: null,
    timingLabel: impact.timingLabel,
    quality: impact.quality,
    hit: true,
    aim: impact.angle,
    edge: impact.edge,
    speed: impact.velocity * 3.6,
    distance: ropeDistance + track.carry,
    ropeDistance,
    landedAt,
    boundary,
    throwTime: null,
    throwEnd: null,
    fielderIndex,
    fieldTime,
    fieldPoint: fielded ? last : null,
  }
  if (fielded && !caught) Object.assign(result, runBetweenWickets(track, rnd, type === 'defend'))
  return finish(result, delivery)
}

const batting = {
  club: { target: 8, spread: 0.4, aggression: 0.2, read: 0.73, options: 2, caution: 0.108 },
  pro: { target: 11, spread: 0.35, aggression: 0.28, read: 0.84, options: 3, caution: 0.052 },
  elite: { target: 14, spread: 0.285, aggression: 0.37, read: 0.94, options: 5, caution: 0.035 },
}

// Estimate whether a fielder can cut off this line. A loft can beat the
// ring, but gives a deep fielder much more time to get under it.
function coverage(fielders, contact, aim, loft) {
  const x = Math.sin(aim),
    z = -Math.cos(aim)
  let risk = 0
  for (const f of fielders) {
    const dx = f.x - contact.x,
      dz = f.z - contact.z
    const along = dx * x + dz * z
    if (along < (loft ? 32 : 0)) continue
    const across = Math.abs(dx * z - dz * x)
    const radius = loft ? 22 : Math.max(1.6, 0.27 * along - 3)
    risk = Math.max(risk, 1 - across / radius)
  }
  return risk
}

// Decide on a stroke before simulating it. There is no outcome reroll or
// hidden score adjustment. Timing and placement errors use the human rules.
export function chooseShot({
  delivery,
  difficulty = delivery.difficulty,
  seed = delivery.seed,
  requiredRate = null,
  previous = null,
  fielders = defaultField(),
}) {
  const rnd = randomSource(seed ^ 0x93678bc1)
  const profile = batting[difficulty] ?? batting.club
  const pressure = clamp((requiredRate ?? profile.target) / profile.target - 1, -1, 1.5)
  const { contact, suggestedType, style, length, line } = delivery
  const repeat =
    previous?.style === style &&
    Math.abs(previous.line - line) < 0.22 &&
    Math.abs(previous.length - length) < 1.5
  const change = previous && previous.style !== style && (style === 'spin' || style === 'slower')
  const yorker = clamp((0.3 - contact.y) / 0.25)
  const challenge =
    1 +
    0.4 * yorker +
    0.18 * clamp(contact.y - 0.9) +
    0.18 * Math.abs(line) +
    (change ? 0.2 : 0) -
    (repeat ? 0.23 : 0)
  if (delivery.wide && rnd() < profile.read) return { timing: null, aim: 0, loft: false, type: 'drive' }
  const misread = rnd() > profile.read + (repeat ? 0.1 : 0)
  const danger = delivery.onTarget ? 0.1 : 0
  const caution = profile.caution + danger + 0.26 * yorker - 0.25 * pressure - (repeat ? 0.11 : 0)
  const defend = rnd() < clamp(caution, 0, 0.75)
  const type = defend ? 'defend' : misread ? 'drive' : suggestedType
  const aggression = profile.aggression + 0.35 * pressure + (repeat ? 0.13 : 0) - 0.25 * yorker
  const loft = !defend && rnd() < clamp(aggression, 0.03, 0.9)

  let aim = 0,
    best = -Infinity
  for (let i = 0; !defend && i < profile.options; i++) {
    const angle =
      type === 'drive' ? (rnd() - 0.5) * 2.5 + 0.42 * line : (type === 'cut' ? 1 : -1) * (0.5 + 1.2 * rnd())
    const risk = coverage(fielders, contact, angle, loft)
    const score = rnd() * 0.38 - risk - 2 * (loft ? loftPenalty(type, contact, angle) : 0)
    if (score > best) {
      best = score
      aim = angle
    }
  }
  const error = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
  const timing =
    (windows[difficulty] ?? windows.club) * (error * profile.spread * challenge - (change ? 0.12 : 0))
  return { timing, aim, loft, type }
}
