import { stance } from './lineup.js'
// Five specialist bowlers per side. Slots correspond to the batting order.
const roles = {
  10: ['Fast', 147, ['pace', 'swing', 'seam', 'slower']],
  9: ['Fast medium', 138, ['swing', 'pace', 'seam', 'slower']],
  8: ['Leg spin', 83, ['spin', 'wrong', 'topspin']],
  7: ['Medium', 129, ['seam', 'swing', 'pace', 'slower']],
  6: ['Off spin', 90, ['spin', 'arm', 'topspin']],
}
export const options = [10, 9, 8, 7, 6]
export function profile(team, slot) {
  const [role, speed, styles] = roles[slot]
  const variation = ((team * 5 + slot * 3) % 7) - 3
  return { role, speed: speed + variation, styles, spin: slot === 6 || slot === 8 }
}
export function usage(m, slot) {
  const balls = m.i.log.filter((b) => b.bowler === slot && b.legal !== false)
  return balls.length
}
export function canBowl(m, slot) {
  if (!options.includes(slot)) return false
  const last = m.i.log.at(-1)
  if (last && Math.floor(last.ball / 6) === Math.floor(m.i.balls / 6)) return last.bowler === slot
  if (last?.bowler === slot) return false
  const cap = Math.ceil(m.c.overs / 5)
  const remaining = m.c.overs - Math.floor(m.i.balls / 6) - 1
  if (usage(m, slot) >= 6 * cap) return false
  // Never leave the final two overs to a single remaining bowler.
  if (m.c.overs % 5 === 0) {
    for (const id of options) {
      const needed = cap - usage(m, id) / 6 - Number(id === slot)
      if (needed > Math.floor((remaining + Number(id !== slot)) / 2)) return false
    }
  }
  return true
}
export function bowlerFor(m) {
  const { i, c } = m
  const over = Math.floor(i.balls / 6)
  const last = i.log.at(-1)
  if (last && Math.floor(last.ball / 6) === over) return last.bowler
  if (i.selection?.over === over && canBowl(m, i.selection.slot)) return i.selection.slot
  const cycle = c.pitch === 'dry' ? [10, 8, 6, 9, 7] : c.pitch === 'green' ? [10, 9, 7, 8, 6] : options
  if (c.mode === 'nets' || over >= c.overs) return last?.bowler ?? 10
  // Choosing by use
  // first also prevents the automatic captain exhausting a specialist early.
  return (
    cycle.filter((slot) => canBowl(m, slot)).sort((a, b) => usage(m, a) - usage(m, b))[0] ?? cycle[over % 5]
  )
}
export function selectBowler(m, slot) {
  if (m.i.team === m.c.home || m.state !== 'live' || !canBowl(m, slot)) return false
  m.i.selection = { over: Math.floor(m.i.balls / 6), slot }
  return true
}
export function cpuStyle(m, seed) {
  const slot = bowlerFor(m)
  const p = profile(m.c.away, slot)
  const v = (Math.imul(seed, 2654435761) >>> 0) / 4294967296
  const tail = m.c.overs * 6 - m.i.balls <= Math.min(24, m.c.overs * 1.5)
  const k = v < (tail && !p.spin ? 0.35 : 0.14) ? p.styles.length - 1 : v < 0.69 ? 0 : v < 0.89 ? 1 : 2
  return p.styles[k]
}
export const styleNames = {
  pace: 'Pace',
  swing: 'Swing',
  seam: 'Seam',
  slower: 'Slower ball',
  spin: 'Stock ball',
  wrong: 'Googly',
  topspin: 'Topspin',
  arm: 'Arm ball',
}
export function bowlingParams(m, slot, style, seed, controlled = false, direction = 1) {
  const hand = stance(m)
  const p = profile(m.i.team === m.c.home ? m.c.away : m.c.home, slot)
  const change = { swing: -8, seam: -6, slower: -28, arm: 5, topspin: 3, wrong: -3 }[style] ?? 0
  const jitter = (Math.sin(seed * 13.93) + Math.cos(seed * 1.84)) * 2.3
  const spin = p.spin || ['spin', 'arm', 'wrong', 'topspin'].includes(style)
  return {
    hand,
    style: spin ? 'spin' : style,
    variation: spin ? style : undefined,
    direction: spin ? (slot === 6 || style === 'wrong' ? -1 : 1) : controlled ? direction * hand : undefined,
    speed: p.speed + change + jitter + (controlled ? 0 : { club: -6, pro: -2, elite: 1 }[m.c.difficulty]),
    age: m.i.balls,
    pitch: m.c.pitch,
  }
}
export function hasChoice(m) {
  return (
    m.state === 'live' &&
    m.i.team !== m.c.home &&
    !m.i.log.some((b) => Math.floor(b.ball / 6) === Math.floor(m.i.balls / 6))
  )
}
