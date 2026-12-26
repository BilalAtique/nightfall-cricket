// Coordinates in metres. The striker faces -Z. Multiplying world X or an
// angle by hand (+1 right, -1 left) makes the off side positive for either
// stance. Delivery paths, fielder positions and all public angles stay world-space.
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

export function defaultField(keeperZ = 14.8, hand = 1) {
  return [
    { x: 0, z: keeperZ }, // keeper
    { x: 1.35, z: -6.6 }, // bowler in follow-through
    { x: 3.9 * hand, z: 15.3 }, // slip
    { x: 25 * hand, z: 6 }, // point
    { x: 23 * hand, z: -9 }, // cover
    { x: 12 * hand, z: -21 }, // mid-off
    { x: -13 * hand, z: -20 }, // mid-on
    { x: -26 * hand, z: 9 }, // square leg
    { x: -46 * hand, z: -34 }, // deep midwicket
    { x: -24 * hand, z: -56 }, // long-on
    { x: 26 * hand, z: 52 }, // third man
  ]
}

// Integrate speed-dependent drag by distance, so two balls with different
// release speeds lose a similar fraction of their pace over the same pitch.
const flightTime = (d, v) => Math.expm1(AIR_DRAG * d) / (AIR_DRAG * v)
const travel = (v, t) => Math.log1p(AIR_DRAG * v * t) / AIR_DRAG
const velocityAt = (v, t) => v / (1 + AIR_DRAG * v * t)

function bounceHeight(v, t) {
  while (v > 0.2) {
    const duration = (2 * v) / G
    if (t < duration) return BALL + t * (v - (G * t) / 2)
    t -= duration
    v *= 0.48
  }
  return BALL
}

// Game calibration, relative to a firm, even pitch with a new ball.
// Seam movement, grip and loss of pace are independent of swing in flight.
const surfaces = {
  balanced: { seam: 1, grip: 1, bounce: 1, retention: 1 },
  green: { seam: 1.64, grip: 0.81, bounce: 1.12, retention: 1.04 },
  dry: { seam: 0.72, grip: 1.43, bounce: 0.91, retention: 0.94 },
}

function bowlingPlan(history, spin, rnd, hand) {
  const shots = history.slice(-5).filter((x) => x.hit && !x.wicket)
  const recent = history.slice(-2)
  if (recent.length === 2 && recent.every((b) => !b.hit && !b.wicket && !b.extra) && rnd() < 0.72) {
    // Make the batter play after consecutive leaves or misses.
    return { length: (spin ? 4.8 : 5.6) + 2 * rnd(), line: 0.24 * rnd() - 0.08 }
  }
  if (shots.length < 2) return null
  // Bring in the field by cramping a favourite stroke, rather than
  // reducing its power just because it scored on a previous ball.
  const offAngle = (shot) => shot.angle * (shot.hand ?? hand)
  const last = offAngle(shots.at(-1))
  const repeats = shots.filter((x) => Math.abs(offAngle(x) - last) < 0.45).length
  if (repeats < 2 || rnd() > (repeats >= 3 ? 0.81 : 0.52)) return null
  if (Math.abs(last) < 0.46 && !spin && rnd() < 0.62)
    return { length: 0.7 + 2.4 * rnd(), line: -0.18 + rnd() * 0.33 }
  if (Math.abs(last) < 0.46) return { length: 6.6 + 1.7 * rnd(), line: 0.28 + rnd() * 0.33 }
  return {
    length: spin ? 3.4 + 3.5 * rnd() : 4.1 + 4.2 * rnd(),
    line: last > 0 ? -0.3 + 0.36 * rnd() : 0.32 + 0.41 * rnd(),
  }
}

export function makeDelivery({
  seed = 1,
  difficulty = 'club',
  style,
  line,
  length,
  speed,
  pitch = 'balanced',
  age = 0,
  direction,
  variation,
  history,
  hand = 1,
} = {}) {
  hand = hand === -1 ? -1 : 1
  const rnd = randomSource(seed)
  const plan = randomSource(seed ^ 0x28db9f6c)
  const surface = surfaces[pitch] ?? surfaces.balanced
  age = Math.max(0, age)
  const wear = clamp(age / 120) ** 0.75
  const choice = rnd()
  const seamShare = pitch === 'green' ? 0.15 : pitch === 'dry' ? -0.14 : 0
  style ??=
    choice < 0.29
      ? 'pace'
      : choice < 0.52
        ? 'swing'
        : choice < 0.7 + seamShare
          ? 'seam'
          : choice < 0.9
            ? 'spin'
            : 'slower'
  const spin = style === 'spin'
  const movement = rnd() < 0.5 ? -1 : 1
  const sign = direction === 1 || direction === -1 ? direction : variation === 'wrong' ? -1 : movement
  if (spin && !variation && history?.length) {
    const change = plan()
    if (change < 0.17) variation = 'topspin'
    else if (change < 0.32) variation = 'arm'
  }
  const top = spin && variation === 'topspin'
  const arm = spin && variation === 'arm'
  const cutter = style === 'slower'
  const pace = spin ? 76 + rnd() * 17 : cutter ? 104 + rnd() * 16 : 129 + rnd() * 15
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
  const response = history && bowlingPlan(history, spin, plan, hand)
  const effort = difficulty === 'elite' ? 5 : difficulty === 'pro' ? 2 : 0
  speed = clamp(speed ?? pace + effort + (arm ? 6 : 0), 65, 160)
  length = clamp(length ?? response?.length ?? target, -1.6, 8.55)
  // The CPU chooses a channel relative to the striker. A bowler targeting
  // a specific point on the pitch has already selected a world coordinate.
  line = clamp(line ?? hand * (response?.line ?? channel), -1.5, 1.5)
  const offLine = hand * line

  const label =
    {
      spin: top
        ? 'Topspinner'
        : arm
          ? 'Arm ball'
          : variation === 'wrong'
            ? 'Googly'
            : sign === 1
              ? 'Leg break'
              : 'Off break',
      swing: sign === hand ? 'Outswing' : 'Inswing',
      pace: 'Fast',
      seam: sign === hand ? 'Away seamer' : 'In seamer',
      slower: sign === 1 ? 'Leg cutter' : 'Off cutter',
    }[style] ?? 'Fast'
  const curve =
    style === 'swing'
      ? (2.5 + rnd() * 2.8) * (1 - 0.62 * wear)
      : arm
        ? 0.95
        : spin
          ? top
            ? -0.13
            : -0.62
          : 0.36 * (1 - 0.5 * wear)
  const grip = surface.grip * (1 + 0.14 * wear)
  const seam = surface.seam * (1 - 0.36 * wear)
  const deviation = spin
    ? (0.065 + rnd() * 0.075) * (arm ? 0.06 : top ? 0.16 : grip)
    : style === 'seam'
      ? (0.018 + rnd() * 0.045) * seam
      : cutter
        ? (0.014 + plan() * 0.033) * grip
        : 0.005 * seam
  const spinBounce = top ? 1.2 : arm ? 0.8 : 1
  const restitution = (spin ? 0.53 : 0.56) + 0.09 * rnd()
  const retention =
    ((spin ? 0.74 : 0.8) + 0.06 * rnd()) *
    surface.retention *
    (1 - 0.045 * wear) *
    (arm ? 1.08 : cutter ? 0.96 : 1)
  const pitchDistance = length - RELEASE.z
  const gravity = G + (top ? 1.75 : spin && !arm ? 0.48 : cutter ? 0.27 : 0)
  // Solve the release vector for the chosen speed, pitch distance and
  // final line. Curvature before the bounce changes the incoming tangent,
  // seam movement then turns it through a separate angle at the surface.
  let vz = speed / 3.6
  let vy, bounceTime, swing, slope, turn
  for (let i = 0; i < 6; i++) {
    bounceTime = flightTime(pitchDistance, vz)
    vy = (BALL - RELEASE.y) / bounceTime + (gravity * bounceTime) / 2
    swing = 0.5 * sign * curve * bounceTime ** 2
    turn = sign * deviation + (2 * swing) / pitchDistance
    slope = (line - RELEASE.x - swing - turn * (CONTACT - length)) / (CONTACT - RELEASE.z)
    if (i < 5) vz = Math.sqrt(((speed / 3.6) ** 2 - vy ** 2) / (1 + slope ** 2))
  }
  const vz2 = velocityAt(vz, bounceTime) * retention
  const vy2 = (gravity * bounceTime - vy) * restitution * spinBounce * surface.bounce * (1 - 0.065 * wear)
  const timeAtZ = (z) =>
    z < length ? flightTime(z - RELEASE.z, vz) : bounceTime + flightTime(z - length, vz2)
  const contactTime = timeAtZ(CONTACT)
  const wicketTime = timeAtZ(WICKET)
  function at(t) {
    t = Math.max(0, t)
    const after = t - bounceTime
    const z = after < 0 ? RELEASE.z + travel(vz, t) : length + travel(vz2, after)
    const bend = after < 0 ? swing * ((z - RELEASE.z) / pitchDistance) ** 2 : swing + turn * (z - length)
    const x = RELEASE.x + slope * (z - RELEASE.z) + bend
    const y = after < 0 ? RELEASE.y + t * (vy - (gravity * t) / 2) : bounceHeight(vy2, after)
    return { x, y: Math.max(BALL, y), z }
  }
  const contact = at(contactTime)
  const wicket = at(wicketTime)
  const wide = offLine < -0.72 || offLine > 0.88 || contact.y > 1.95
  const onTarget =
    Math.hypot(Math.max(0, Math.abs(wicket.x) - HALF_WIDTH), Math.max(0, wicket.y - BAILS)) <= BALL
  const suggestedType =
    contact.y > 0.79 ? (offLine > 0.21 ? 'cut' : 'pull') : spin && offLine < 0.24 && !arm ? 'sweep' : 'drive'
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
  const arrivalSpeed = 3.6 * speedAt(at, contactTime)
  return {
    seed,
    difficulty,
    hand,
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
    pitch,
    age,
    wear,
    variation,
    direction: sign,
    release: { ...RELEASE },
    arrivalSpeed,
    swing,
    turn: (Math.atan(slope + turn) - Math.atan(slope + (2 * swing) / pitchDistance)) / RAD,
    keeperZ: spin ? 11.65 : cutter ? 14.4 : clamp(14.8 + (speed - 135) * 0.105, 13, 18.2),
  }
}

// Advancing changes the intercept point, never the flight the bowler released.
// A full-toss can therefore be met before the nominal pitching point.
export function stepOut(d) {
  if (d.style !== 'spin' || d.advance) return d
  const advance = 1.18
  const contactTime = d.timeAtZ(CONTACT - advance)
  const contact = d.at(contactTime)
  return {
    ...d,
    advance,
    contact,
    contactTime,
    arrivalSpeed: speedAt(d.at, contactTime) * 3.6,
    suggestedType: contact.y < 0.83 ? 'drive' : d.suggestedType,
  }
}

export function attackSpin(m, d) {
  if (d.style !== 'spin') return d
  const balls = m.c.overs * 6 - m.i.balls
  const pressure = m.i.target && m.i.target - m.i.runs > balls * 1.62
  const risk = m.i.freeHit ? 0.56 : pressure ? 0.41 : m.i.wickets > 6 ? 0.08 : 0.19
  // Decide on footwork before the ball turns, without reading its trajectory.
  return randomSource(d.seed ^ 0x1f7765b)() < risk ? stepOut(d) : d
}

function speedAt(at, t) {
  const a = at(t - 0.0001),
    b = at(t)
  return 10000 * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
}

function finish(result, delivery) {
  const { runs, extra, wicket, boundary } = result
  const label =
    extra === 'Wide' && runs > 1
      ? runs + ' wides'
      : extra === 'Leg bye' || extra === 'Bye'
        ? runs + ' ' + extra.toLowerCase() + (runs === 1 ? '' : 's')
        : extra
  return {
    passedKeeper: false,
    review: null,
    fieldAction: null,
    throwBounce: null,
    directHit: false,
    receiverIndex: -1,
    collectTime: null,
    collectPoint: null,
    pad: false,
    padPoint: null,
    padTime: null,
    ...result,
    legal: !delivery.noBall && extra !== 'Wide',
    runningRuns: boundary ? 0 : runs - Number(extra === 'Wide'),
    batRuns: extra ? 0 : runs,
    outcome: wicket || label || boundary || (runs === 0 ? 'Dot ball' : runs === 1 ? '1 run' : runs + ' runs'),
  }
}

// A genuine miss keeps its incoming line, including any late seam or turn.
// A keeper can move towards it while it travels from the bat to the gloves.
function missed(delivery, fielders, timingLabel, rnd) {
  const wide = delivery.wide && !delivery.noBall
  const bowled = delivery.onTarget && !wide && !delivery.noBall && !delivery.freeHit
  const keeperZ = clamp(fielders[0]?.z ?? delivery.keeperZ, 11.2, 20) - (delivery.advance ? 0.63 : 0)
  const takenAt = bowled ? delivery.wicketTime : delivery.timeAtZ(keeperZ)
  const duration = takenAt - delivery.contactTime
  const at = (t) => delivery.at(delivery.contactTime + clamp(t, 0, duration))
  const point = at(duration)
  const lateral = Math.abs(point.x - (fielders[0]?.x ?? 0))
  const reach = 1.08 + 1.75 * duration
  const over = point.y > 2.42 - 0.34 * clamp(lateral - 0.45)
  const result = {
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
    fieldPoint: bowled ? null : point,
    fieldAction: bowled ? null : lateral > 0.91 ? 'dive' : 'collect',
  }
  if (bowled || (!over && lateral <= reach)) {
    if (delivery.advance && !bowled && !delivery.noBall && !delivery.freeHit && lateral <= 1.19) {
      // Compare the actual gather and sweep to the rear boot landing.
      // A wider take or a keeper standing deep buys recovery time.
      const sweep = 0.194 + 0.142 * Math.hypot(point.x, point.y - 0.7, keeperZ - WICKET)
      const broken = duration + sweep
      const recover = timingLabel === 'Left alone' ? 0.126 : 0.317
      const grounded = recover + 0.82 * 0.53
      const bails = { x: Math.sign(point.x) * 0.054, y: 0.708, z: WICKET }
      result.stumping = { recover, grounded }
      result.duration = broken
      result.wicket = grounded > broken ? 'Stumped' : null
      result.at = (t) => {
        if (t < duration) return at(t)
        const progress = clamp((t - duration) / sweep)
        return between(point, bails, progress ** 2 * (3 - 2 * progress))
      }
    }
    return finish(result, delivery)
  }

  // Carry the actual velocity past the keeper. A ball untouched by the bat
  // can earn byes or additional wides, never a six or a catch.
  const before = at(duration - 0.001)
  const dx = point.x - before.x,
    dy = point.y - before.y,
    dz = point.z - before.z
  const angle = Math.atan2(dx, -dz)
  const velocity = 1000 * Math.hypot(dx, dy, dz)
  const elevation = Math.atan2(dy, Math.hypot(dx, dz))
  const chase = fieldersAtStart(fielders, rnd)
  if (chase[0]) chase[0].recover = 0.56
  const track = trace(point, { angle, velocity, elevation }, chase)
  const boundary = track.boundary ? 'Four' : null
  Object.assign(result, {
    at: (t) => (t < duration ? at(t) : track.at(t - duration)),
    duration: duration + track.fieldTime,
    fieldTime: duration + track.fieldTime,
    fieldAction: track.fielderIndex < 0 ? null : 'pickup',
    fieldPoint: track.fielderIndex < 0 ? null : track.last,
    fielderIndex: track.fielderIndex,
    passedKeeper: true,
    aim: angle,
    boundary,
    landedAt: track.landedAt == null ? null : duration + track.landedAt,
  })
  if (boundary) {
    result.runs += 4
    if (!wide) result.extra = 'Bye'
  } else if (track.fielderIndex >= 0) return runBetweenWickets(result, delivery, rnd, false, 0.38)
  return finish(result, delivery)
}

// Sweep the incoming ball against the two angled shin guards. These
// dimensions approximate the ankle/knee positions of the batting rig in
// stance, on the front foot and during the follow-through. The ball can
// pass over the knee, through the gap, or miss the pads on either side.
function padContact(delivery, timing) {
  const phase = Number.isFinite(timing) ? 0.45 + (0.02 - timing) / 0.63 : 0
  const stride = clamp((phase - 0.135) / 0.28)
  const follow = clamp((phase - 0.45) / 0.26)
  const hand = delivery.hand ?? 1
  const shift = stride * clamp(hand * delivery.line * 0.7, -0.32, 0.3)
  for (const front of [true, false]) {
    const ankleX = front ? -0.31 + shift - 0.04 * stride : -0.24 + 0.35 * shift
    const kneeX = front ? -0.18 + shift - 0.17 * stride : -0.088 + 0.35 * shift - 0.082 * follow
    const ankleZ = (front ? 9.01 - 0.207 * stride : 9.51) - (delivery.advance || 0)
    const kneeZ = (front ? 8.97 - 0.17 * stride : 9.43 - 0.17 * follow) - (delivery.advance || 0)
    const kneeY = front ? 0.49 + 0.04 * stride : 0.454 - 0.025 * follow
    // First contact takes priority even when the projected path crosses both.
    for (let z = Math.min(ankleZ, kneeZ) - 0.14; z < ankleZ + 0.14; z += 0.01) {
      const t = delivery.timeAtZ(z)
      const point = delivery.at(t)
      const h = clamp((point.y - 0.1) / (kneeY - 0.1))
      const dx = hand * point.x - mix(ankleX, kneeX, h)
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
  const { bounce, wicket, hand = 1 } = delivery
  const location = (x) => (x < -HALF_WIDTH ? 'Outside leg' : x > HALF_WIDTH ? 'Outside off' : 'In line')
  const pitching = point.z < bounce.z ? 'Full toss' : location(hand * bounce.x)
  const impact = location(hand * point.x)
  const wickets = !delivery.onTarget
    ? 'Missing'
    : Math.abs(wicket.x) > HALF_WIDTH || wicket.y > BAILS
      ? 'Clipping'
      : 'Hitting'
  const reason = delivery.noBall
    ? 'No ball'
    : delivery.freeHit
      ? 'Free hit'
      : pitching === 'Outside leg'
        ? 'Pitched outside leg'
        : impact === 'Outside leg'
          ? 'Impact outside leg'
          : attempted && impact === 'Outside off'
            ? 'Impact outside off'
            : wickets === 'Clipping'
              ? 'Clipping'
              : wickets === 'Missing'
                ? 'Missing wickets'
                : 'LBW'
  const lbw = reason === 'LBW'
  const review = { pitching, impact, wickets, reason, out: lbw }
  const angle = hand * clamp(side * 1.8 + rnd() * 0.28 - 0.14, -1.54, 1.54)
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
    review,
    fieldAction: lbw ? null : 'pickup',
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
    return runBetweenWickets(result, delivery, rnd, false, 0.42)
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
function loftPenalty(type, { x, y }, aim, side = clamp(x / 0.18, -1, 1)) {
  const off = Math.sin(aim)
  const yorker = 0.16 * clamp((0.28 - y) / 0.2)
  if (type === 'drive') {
    const across = Math.max(0, Math.abs(x) - 0.22 - side * off)
    return yorker + 0.14 * clamp(across / 0.36)
  }
  return yorker + 0.17 * clamp(1 - (type === 'cut' ? off : -off) * 1.8)
}

// Contact can be on time but well away from the middle of the blade.
// Work in the batter's frame, where positive x and face point to the off side.
// The same reach can cause several of these effects, so use the largest loss.
function bladeLoss(type, { x, y }, aim, loft) {
  if (type === 'defend') return 0
  const face = Math.sin(aim)
  const square = Math.abs(face)
  // The arms need space to rotate for a square stroke. At full extension
  // the ball can still be reached, but the wrists cannot whip through it.
  const stretch = clamp((Math.abs(x - 0.05 - 0.03 * square) - 0.53) / (0.37 - 0.08 * square))
  const shoulder = clamp((y - 1.48) / 0.4)
  const glance = type === 'drive' ? clamp((Math.abs(aim) - 1.25) / 0.63) : 0
  const toe = clamp((0.2 - y) / 0.15)
  const across = clamp((-x * face - (type === 'sweep' ? 0.18 : 0.055)) / 0.32)
  // A cut needs room outside off. Pulling from outside off is possible,
  // but the bat has to travel farther to meet the ball out in front.
  const cramped = type === 'cut' ? clamp((0.22 - x) / 0.36) : 0
  return Math.max(
    0.39 * stretch ** 2,
    0.4 * shoulder,
    0.25 * glance,
    (loft ? 0.32 : 0.17) * toe,
    (type === 'pull' ? 0.34 : 0.42) * across,
    0.48 * cramped,
  )
}

// Unversioned v1.1 highlights used the timing penalty for all contact.
export const SIM_VERSION = 2

function batImpact(delivery, timing, worldAim, loft, type, difficulty, rnd, simVersion) {
  if (timing == null || !Number.isFinite(timing)) return { timingLabel: 'Left alone' }
  const defend = type === 'defend'
  const { hand = 1, contact } = delivery
  const pos = { x: hand * contact.x, y: contact.y }
  const aim = hand * worldAim
  const reach = clamp((Math.abs(pos.x - 0.06) - 0.5) / 0.5) + clamp((pos.y - 1.35) / 0.6)
  const base = shotPenalty(type, pos, aim) + 0.22 * reach
  // Keep the timing window on the original side of the stroke. Once hit,
  // the face can open or close smoothly on either side of middle stump.
  const lifting = loft && !defend
  const difficultyLoss = base + (lifting ? loftPenalty(type, pos, aim, Math.sign(pos.x)) : 0)
  // A late change in line leaves less time to align the blade.
  const move = Math.abs(delivery.turn) * Math.max(0, contact.z - delivery.length) * RAD
  const adjustment = 0.08 * clamp((move - 0.12) / 0.56) + 0.04 * clamp(Math.abs(delivery.swing) / 0.38)
  const window =
    (windows[difficulty] ?? windows.club) * (defend ? 1.3 : 1) * (1 - 0.34 * difficultyLoss - adjustment)
  const error = timing / window
  const off = Math.abs(error)
  if (off > 1 || Math.abs(pos.x - 0.04) > 1.0 || pos.y > 1.96) {
    return { timingLabel: timing < 0 ? 'Too early' : 'Too late' }
  }
  const timingLabel = off <= 0.19 ? 'Perfect' : off <= 0.42 ? 'Good' : timing < 0 ? 'Early' : 'Late'
  let contactLoss = difficultyLoss,
    twist = 0,
    toe = 0
  if (simVersion >= 2) {
    const penalty = base + (lifting ? loftPenalty(type, pos, aim) : 0)
    const loss = bladeLoss(type, pos, aim, loft)
    // Reward a front foot planted on the line of a drive without widening
    // the timing window. A strike off the toe twists the bat and flies flatter.
    const through =
      type === 'drive' ? clamp(1 - Math.abs(aim - 1.75 * pos.x) / 0.5) * clamp((0.84 - pos.y) / 0.25) : 0
    contactLoss = Math.max(penalty - 0.068 * through * Math.sin(aim) ** 2, loss)
    twist = Math.max(0, loss - penalty)
    toe = 16 * clamp((0.2 - pos.y) / 0.15)
  }
  const quality = clamp(1 - off ** 1.65 - contactLoss)
  const edge = off > 0.83 || (off > 0.47 && quality < 0.28 && rnd() < 0.6)
  const jitter = rnd() * 2 - 1
  // Late contact opens the face to the off side. Thin edges can go back
  // through the cordon, keeping some pace from the incoming ball.
  if (edge) {
    const side = timing > 0 || pos.x > 0.24 ? 1 : -1
    const angle = side * (133 + 47 * rnd()) * RAD
    const velocity = (delivery.arrivalSpeed / 3.6) * (0.52 + 0.43 * rnd())
    return {
      timingLabel,
      quality,
      edge,
      angle: hand * angle,
      velocity,
      elevation: (jitter * 12 + (loft ? 11 : 4)) * RAD,
    }
  }
  const angle = defend
    ? aim * 0.45 + jitter * 0.15
    : aim + error * 0.52 + jitter * (0.026 + 0.21 * (1 - quality) + 0.24 * twist)
  // A glance or ramp behind square redirects incoming pace. It cannot
  // carry the same power as a front-foot drive through the line.
  const ramp = clamp((Math.abs(aim) - 1.47) / 1.1)
  const pace = clamp((delivery.arrivalSpeed - 98) / 520, -0.09, 0.055)
  const stride = delivery.advance && type === 'drive' ? 1 + 0.085 * quality : 1
  const leverage = stride * (1 + pace) * (1 + (loft ? 0.04 : 0)) * (1 - ramp * (loft ? 0.33 : 0.17))
  const power = loft ? 7 + 28 * quality + 2.6 * quality ** 3 : 7 + 29 * quality
  const velocity = defend
    ? 2 + rnd() * 3 + 4 * (1 - quality)
    : (power + jitter * 1.5) * leverage * (type === 'sweep' ? 0.96 : 1)
  // Late lofts catch the base of the blade before it opens.
  const elevation = defend
    ? -18
    : loft
      ? 33 + 12 * (1 - quality) + 6 * jitter - clamp((error - 0.08) / 0.6) * 30 - 12 * ramp - toe
      : (type === 'pull' ? 2 : type === 'cut' ? 1 : -0.5) + 5 * jitter + (1 - quality) * 8
  return { timingLabel, quality, edge, angle: hand * angle, velocity, elevation: elevation * RAD }
}

function fieldersAtStart(fielders, rnd) {
  return fielders.map(({ x, z }, i) => ({
    x,
    z,
    recover: 0,
    reaction: i === 0 ? 0.09 : i === 1 ? 0.36 : 0.19 + 0.12 * rnd(),
    reach: (i === 0 ? 1.12 : i === 1 ? 0.66 : 0.84) + rnd() * 0.32,
    pace: 6.9 + 1.3 * rnd(),
  }))
}

function intercept(fielders, p, t, airborne) {
  if (p.y > 2.35) return -1
  for (let i = 0; i < fielders.length; ++i) {
    const f = fielders[i]
    if (t < f.recover) continue
    const moving = Math.max(0, t - f.reaction)
    // Accelerate to a sprint over 1.3 seconds. A fielder reaching above
    // shoulder height cannot also dive horizontally at full stretch.
    const run = f.pace * (moving < 1.3 ? moving ** 2 / 2.6 : moving - 0.65)
    const reach = f.reach * clamp(t / f.reaction, 0.48, 1)
    // Track a high catch at a controlled run rather than a flat sprint.
    const radius =
      run * (airborne ? 0.84 : 1) + reach * (airborne ? 0.95 : 1) * (1 - 0.55 * clamp((p.y - 1.5) / 0.85))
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
function trace(start, impact, fielders, delivery) {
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
  let playedOn = false
  let fieldAction = null
  const bounces = new Map()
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
    if (delivery && !delivery.freeHit && !delivery.noBall && p.z < WICKET && next.z >= WICKET) {
      const f = (WICKET - p.z) / (next.z - p.z)
      const hit = between(p, next, f)
      if (Math.abs(hit.x) <= HALF_WIDTH + BALL && hit.y <= BAILS + BALL) {
        fraction = f
        playedOn = true
      }
    }
    if (!rolling && next.y <= BALL) {
      const contact = (p.y - BALL) / (p.y - next.y)
      if (contact <= fraction) {
        landedAt ??= t + STEP * contact
        const landing = { ...between(p, next, contact), y: BALL }
        bounces.set(path.length - 1, { landing, contact: contact / fraction })
        const onStrip = Math.abs(landing.x) < 1.52 && Math.abs(landing.z) < WICKET
        const surface = surfaces[delivery?.pitch] ?? surfaces.balanced
        vy = -vy * (onStrip ? 0.51 * surface.bounce : 0.46)
        rolling = vy < 0.65
        const retain = onStrip ? 0.86 * surface.retention : 0.82
        vx *= retain
        vz *= retain
        if (rolling) vy = 0
        next.y = BALL + vy * (1 - contact) * STEP
      }
    }
    t += STEP * fraction
    p = fraction < 1 ? between(p, next, fraction) : next
    path.push(p)
    if (playedOn) break
    if (radius >= ROPE) {
      boundary = landedAt === null ? 'Six' : 'Four'
      if (landedAt === null) carry = extraCarry(p.y, Math.hypot(vx, vz), vy)
      break
    }
    fielderIndex = intercept(fielders, p, t, landedAt === null)
    if (fielderIndex !== -1) {
      const f = fielders[fielderIndex]
      const chase = distance(f, p)
      const closing = ((f.x - p.x) * vx + (f.z - p.z) * vz) / Math.max(0.001, chase * h)
      const stretched = chase > 0.8 && closing < 0.65 && chase > (t - f.reaction - 0.65) * f.pace + 0.63
      fieldAction =
        landedAt === null
          ? stretched && p.y < 1.2
            ? 'dive'
            : 'catch'
          : chase > 3 && h > 5 && stretched
            ? 'slide'
            : 'pickup'
      break
    }
    if (rolling && h < 0.01 && !fielders.length) break
  }
  function at(time) {
    if (time >= t) return { ...p }
    const i = Math.min(Math.floor(Math.max(0, time) / STEP), path.length - 2)
    const segment = i === path.length - 2 ? t - i * STEP : STEP
    const f = clamp((time - i * STEP) / segment)
    const bounce = bounces.get(i)
    if (!bounce) return between(path[i], path[i + 1], f)
    const { contact, landing } = bounce
    if (f === contact) return { ...landing }
    return f < contact
      ? between(path[i], landing, f / contact)
      : between(landing, path[i + 1], (f - contact) / (1 - contact))
  }
  return { at, fieldTime: t, last: p, fielderIndex, boundary, landedAt, carry, playedOn, fieldAction }
}

// Flight from a fielder's hand to the wicket. Close work uses an underarm
// release. Deep returns can skip on the outfield and lose pace on the bounce.
function returnThrow(base, rnd) {
  const { at, fieldPoint: p, fieldTime, fielderIndex } = base
  const throwEnd = p.z > 0 ? 1 : -1
  const target = { x: 0, z: throwEnd * WICKET, y: 0.5 }
  const range = distance(p, target)
  const short = range < 13
  const recovery = base.fieldAction === 'slide' || base.fieldAction === 'dive' ? 0.24 : 0
  const throwHeight = short ? 0.76 + 0.41 * rnd() : 1.64 + 0.22 * rnd()
  const throwTime = fieldTime + recovery + (short ? 0.28 : 0.44) + 0.2 * rnd()
  const speed = short ? 15 + 5 * rnd() : 27 + 6 * rnd()
  const skip = range > 34 && rnd() < 0.65
  const directHit = fielderIndex === (throwEnd === 1 ? 0 : 1) || rnd() < (short ? 0.48 : 0.18)
  const receiverIndex = directHit ? -1 : throwEnd === 1 ? 0 : 1
  const collect = directHit ? 0 : 0.11 + 0.08 * rnd()
  const start = { ...p, y: throwHeight }
  const glove = directHit ? target : { x: rnd() < 0.5 ? -0.26 : 0.26, y: 0.78, z: target.z }
  const skid = skip ? { ...between(start, glove, 0.76), y: BALL } : glove
  const first = Math.max(0.065, distance(start, skid) / speed)
  const second = skip ? distance(skid, glove) / (speed * 0.79) : 0
  const throwBounce = skip ? throwTime + first : null
  const duration = throwTime + first + second + collect

  function arc(from, to, elapsed, flight) {
    const f = clamp(elapsed / flight)
    const pos = between(from, to, f)
    pos.y += (G * flight ** 2 * f * (1 - f)) / 2
    return pos
  }
  function ball(t) {
    if (t <= fieldTime) return at(t)
    if (t < throwTime) {
      const f = (t - fieldTime) / (throwTime - fieldTime)
      return between(p, start, f * f * (3 - 2 * f))
    }
    if (t >= duration) return { ...target }
    if (t <= throwTime + first) return arc(start, skid, t - throwTime, first)
    if (skip && t < throwBounce + second) return arc(skid, glove, t - throwBounce, second)
    return between(glove, target, clamp(1 - (duration - t) / collect))
  }
  return {
    at: ball,
    duration,
    throwTime,
    throwHeight,
    throwEnd,
    throwBounce,
    directHit,
    receiverIndex,
    collectTime: directHit ? null : duration - collect,
    collectPoint: directHit ? null : glove,
  }
}

// Run times are crease crossings, in the same seconds-from-contact clock
// as the throw. A call changes only the runners, never the fielding result.
function runBetweenWickets(base, delivery, rnd, defend = false, hesitation = 0) {
  const field = returnThrow(base, rnd)
  const { duration } = field
  const start = 0.28 + 0.09 * rnd() + (defend ? 0.55 : hesitation)
  const first = start + 2.36 + 0.26 * rnd() - (delivery.advance || 0) / 7.6
  const turn = 2.8 + 0.24 * rnd()
  const arrivals = [first, first + turn, first + turn * 2 + 0.08]
  const expected = duration + (defend ? -0.1 : rnd() * 0.35 - 0.235)
  const automatic = arrivals.filter((time) => time < expected).length
  const wide = base.extra === 'Wide'
  const bonus = wide ? 1 : 0

  function decide(attempts, runTimes, starts) {
    const runStart = starts[0]
    const runMargin = attempts ? duration - runTimes[attempts - 1] : null
    const out = attempts > 0 && runMargin < 0
    const completed = attempts - Number(out)
    const maxRuns = runTimes.filter((time) => time <= duration + 0.46).length
    const result = finish(
      {
        ...base,
        ...field,
        runStart,
        runStarts: starts,
        runTimes,
        runMargin,
        attempts,
        maxRuns,
        runs: completed + bonus,
        wicket: out ? 'Run out' : null,
        extra: wide ? 'Wide' : completed && !base.hit ? (base.pad ? 'Leg bye' : 'Bye') : null,
      },
      delivery,
    )
    const depart = (i) => starts[i] ?? Infinity
    result.runProgress = (time) => {
      const count = result.runningRuns + Number(result.wicket === 'Run out')
      const now = Math.min(time, duration)
      let i = 0
      while (i < count && now >= runTimes[i]) i++
      if (i === count || now <= depart(i)) return i
      const f = (now - depart(i)) / (runTimes[i] - depart(i))
      // Accelerate out of the crease and after each turn.
      return i + (f < 0.18 ? f ** 2 / 0.36 : f - 0.09) / 0.91
    }
    result.runWindow = (time = 0) => {
      let min = 0
      while (min < attempts && time > depart(min)) min++
      const wait = Math.max(0, time - depart(attempts))
      let max = attempts
      while (max < maxRuns && runTimes[max] + wait <= duration + 0.46) max++
      return { min, max }
    }
    result.callRuns = (count, time = 0) => {
      const { min, max } = result.runWindow(time)
      const call = clamp(Math.round(count), min, max)
      const wait = call > attempts ? Math.max(0, time - depart(attempts)) : 0
      const times = runTimes.map((arrival, i) => (i < attempts ? arrival : arrival + wait))
      const departures = starts.map((departure, i) => (i < attempts ? departure : departure + wait))
      return decide(call, times, departures)
    }
    return result
  }
  return decide(automatic, arrivals, [start, first, first + turn])
}

export function resolveShot({
  delivery,
  simVersion = SIM_VERSION,
  timing,
  aim = 0,
  loft = false,
  type = 'drive',
  seed = delivery.seed,
  difficulty = delivery.difficulty,
  fielders = defaultField(delivery.keeperZ, delivery.hand),
}) {
  const rnd = randomSource(seed ^ 0x76fa8972)
  const impact = batImpact(delivery, timing, aim, loft, type, difficulty, rnd, simVersion)
  if (impact.velocity == null) {
    const pad = padContact(delivery, timing)
    return pad
      ? offPads(delivery, timing, pad, fielders, impact.timingLabel, rnd)
      : missed(delivery, fielders, impact.timingLabel, rnd)
  }
  const track = trace(delivery.contact, impact, fieldersAtStart(fielders, rnd), delivery)
  const { last, fieldTime, fielderIndex, boundary, landedAt } = track
  const fielded = fielderIndex !== -1
  const ropeDistance = distance(delivery.contact, last)
  const caught = fielded && landedAt === null && !delivery.noBall && !delivery.freeHit
  const result = {
    at: track.at,
    duration: fieldTime,
    runs: boundary === 'Six' ? 6 : boundary === 'Four' ? 4 : 0,
    wicket: track.playedOn ? 'Bowled' : caught ? 'Caught' : null,
    playedOn: track.playedOn,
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
    fieldAction: track.fieldAction,
    fieldPoint: fielded ? last : null,
  }
  if (fielded && !caught) return runBetweenWickets(result, delivery, rnd, type === 'defend')
  return finish(result, delivery)
}

const batting = {
  club: { target: 8, spread: 0.324, aggression: 0.1, read: 0.73, options: 2, caution: 0.108 },
  pro: { target: 10, spread: 0.294, aggression: 0.16, read: 0.84, options: 3, caution: 0.052 },
  elite: { target: 12, spread: 0.268, aggression: 0.216, read: 0.94, options: 5, caution: 0.035 },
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
  history = [],
  wickets = 0,
  slot = 0,
  faced = 6,
  left = null,
  limit = 120,
  fielders = defaultField(delivery.keeperZ, delivery.hand),
}) {
  const rnd = randomSource(seed ^ 0x93678bc1)
  const profile = batting[difficulty] ?? batting.club
  const pressure = clamp((requiredRate ?? profile.target) / profile.target - 1, -1, 1.5)
  const need = left != null && requiredRate != null ? Math.round((requiredRate * left) / 6) : null
  const lastBall = left === 1 && !delivery.noBall
  const rotate = need != null && need <= left && left <= 12
  const single = need === 1
  // If even a four followed by sixes cannot win, look for the rope now.
  const mustClear = need != null && !delivery.noBall && need > (left - 1) * 6 + 4
  const fraction = left == null ? 0.5 : left / limit
  const opening = fraction > 0.7
  const death = clamp((0.27 - fraction) / 0.2) * (requiredRate == null ? 1 : clamp((requiredRate - 6) / 5))
  // The cost of losing a wicket falls as the available balls run out.
  // New batters play themselves in, except when the chase cannot wait.
  const preserve = clamp((wickets - 5) / 4) * clamp((left ?? 30) / 18)
  const settling = clamp(1 - faced / 6) * (1 - death)
  const tail = clamp((slot - 4) / 5)
  const read = profile.read - 0.14 * tail
  const { contact, suggestedType, style, length, line, hand = 1 } = delivery
  const pos = { x: hand * contact.x, y: contact.y }
  const switched =
    previous &&
    ((previous.variation && previous.variation !== delivery.variation) ||
      (previous.direction && previous.direction !== delivery.direction && Math.abs(delivery.turn) > 1))
  const repeat =
    !switched &&
    previous?.style === style &&
    (previous.hand ?? hand) === hand &&
    Math.abs(previous.line - line) < 0.22 &&
    Math.abs(previous.length - length) < 1.5
  const change =
    switched || (previous && previous.style !== style && (style === 'spin' || style === 'slower'))
  const yorker = clamp((0.3 - contact.y) / 0.25)
  const challenge =
    1 +
    0.4 * yorker +
    0.18 * clamp(contact.y - 0.9) +
    0.18 * Math.abs(line) +
    (change ? 0.2 : 0) -
    (repeat ? 0.23 : 0)
  if (delivery.wide && (single || rnd() < read)) return { timing: null, aim: 0, loft: false, type: 'drive' }
  const misread = rnd() > read + (repeat ? 0.1 : 0)
  const danger = delivery.onTarget ? 0.1 : 0
  const dots = history.slice(-3).filter((ball) => ball.runs === 0 && !ball.wicket).length
  const free = delivery.freeHit || delivery.noBall
  const urgency =
    (dots >= 2 ? 0.05 : 0) +
    (free ? 0.46 : 0) +
    (opening ? 0.035 : 0) +
    0.26 * death -
    0.18 * preserve -
    0.13 * settling
  const caution = profile.caution + danger + 0.26 * yorker - 0.25 * pressure - (repeat ? 0.11 : 0) - urgency
  const defend =
    !lastBall &&
    !mustClear &&
    !single &&
    !rotate &&
    !free &&
    rnd() < clamp(repeat ? caution * 0.3 : caution, 0, 0.75)
  const type = defend ? 'defend' : misread ? 'drive' : suggestedType
  const aggression =
    profile.aggression +
    (delivery.advance ? 0.27 : 0) +
    0.35 * pressure +
    (repeat ? 0.13 : 0) -
    0.25 * yorker +
    urgency -
    (rotate ? 0.23 : 0)
  const loft =
    !defend &&
    !single &&
    (mustClear || rnd() < clamp(repeat && yorker > 0.5 ? aggression * 0.35 : aggression, 0.02, 0.9))

  let aim = 0,
    best = -Infinity
  const options = profile.options - Math.round(tail * (profile.options - 1)) + (repeat ? 2 : 0)
  for (let i = 0; !defend && i < options; i++) {
    const angle =
      repeat && yorker > 0.5 && Math.abs(line) > 0.25
        ? Math.sign(pos.x) * (0.35 + rnd() * 1.42)
        : type === 'drive'
          ? (rnd() - 0.5) * 2.5 + 0.42 * pos.x
          : (type === 'cut' ? 1 : -1) * (0.5 + 1.2 * rnd())
    const risk = coverage(fielders, contact, hand * angle, loft)
    const loss = Math.max(bladeLoss(type, pos, angle, loft), loft ? loftPenalty(type, pos, angle) : 0)
    const score = rnd() * 0.38 - risk - 2 * loss
    if (score > best) {
      best = score
      aim = hand * angle
    }
  }
  const error = Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
  // A batter fooled by a change of pace or by a large break starts late.
  // This can leave the pads exposed, even with an otherwise sensible shot.
  const movement = Math.abs(delivery.turn) * Math.max(0, contact.z - length) * RAD + Math.abs(delivery.swing)
  const deception = clamp(0.09 + movement + (change ? 0.26 : 0))
  const lateRead = !repeat && rnd() < deception * (0.045 + 0.18 * (1 - read))
  // Taking a shorter backswing for a ground stroke improves control, most
  // noticeably for batters who struggle to time a full swing.
  const control = loft ? 0 : 0.25 * (1 - read) + 0.07 * preserve + (rotate ? 0.06 : 0)
  const spread = profile.spread * (1 + 0.19 * tail + 0.06 * settling - control)
  const timing =
    (windows[difficulty] ?? windows.club) *
    (error * spread * challenge - (change ? 0.12 : 0) + (lateRead ? 1.24 : 0))
  return { timing, aim, loft, type }
}
