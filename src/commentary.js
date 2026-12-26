// Audio bank has a quiet lead-in for each three-second call.
const calls = {
  opening: 0,
  twoDown: 1,
  power: 2,
  stroke: 3,
  air: 4,
  edge: 5,
  six: [6, 7, 8, 9],
  four: [10, 11, 12],
  Bowled: [13, 14],
  Caught: [15, 16],
  LBW: 17,
  'Run out': 18,
  survived: 19,
  single: 20,
  two: 21,
  miss: 22,
  stopped: 23,
  dot: 24,
  Wide: 25,
  'No ball': 26,
  fifty: 27,
  hundred: 28,
  last: 29,
  chased: 30,
  defended: 31,
  tie: 32,
  spinner: 33,
  over: 34,
}
export function callIndex(key, counters) {
  const ids = calls[key]
  if (!Array.isArray(ids)) return ids
  const n = counters[key] ?? 0
  counters[key] = n + 1
  return ids[n % ids.length]
}
export function resultCall(m, g) {
  const { i } = m,
    { r } = g
  if (m.c.mode === 'nets') return null
  if (m.state === 'final') return i.runs >= i.target ? 'chased' : i.runs === i.target - 1 ? 'tie' : 'defended'
  if (r.wicket) return r.wicket
  if (g.milestone === 100) return 'hundred'
  if (g.milestone === 50) return 'fifty'
  if (r.boundary && r.hit) return r.boundary === 'Six' ? 'six' : 'four'
  if (r.extra === 'No ball') return m.state === 'live' ? r.extra : null
  if (r.extra === 'Wide') return 'Wide'
  if (r.pad && !r.runs && r.review && !g.d.freeHit) return 'survived'
  if (m.state === 'live' && r.legal && i.balls % 6 === 0) return 'over'
  if (Math.abs(g.seed) % 4 !== 1) return null
  if (r.runs === 1) return 'single'
  if (r.runs === 2) return 'two'
  if (!r.runs) return r.hit ? 'stopped' : g.shot.timing == null ? 'dot' : 'miss'
  return null
}
