// Seeded calibration against a balanced field, independently of input latency.
// Throw if the totals or dismissals disagree with the individual scorecard.
import assert from 'node:assert/strict'
import { attackSpin, makeDelivery, chooseShot, resolveShot } from '../src/sim.js'
import { start, current, record, adjudicate } from '../src/match.js'
import { cpuStyle, bowlingParams } from '../src/bowling.js'
import { formation } from '../src/controls.js'

function innings(pitch, difficulty, k) {
  const m = start({
    home: k % 6,
    away: (k + 3) % 6,
    pitch,
    mode: 'match',
    first: 'bowl',
    difficulty,
    overs: 20,
  })
  let previous
  while (m.state === 'live') {
    const seed = (k * 4777119 + 91417 * m.i.log.length) | 0
    const { bowler, limit, left, striker } = current(m)
    const options = bowlingParams(m, bowler, cpuStyle(m, seed), seed)
    const d = attackSpin(m, makeDelivery({ seed, difficulty, ...options, history: m.i.log }))
    d.noBall = !!m.i.log.length && Math.abs(seed % 83) === 8
    d.freeHit = !!m.i.freeHit
    const fielders = formation('balanced', m.i.log, d.hand)
    fielders[0].z = d.keeperZ
    const shot = chooseShot({
      delivery: d,
      previous,
      history: m.i.log,
      wickets: m.i.wickets,
      fielders,
      slot: m.i.striker,
      faced: striker.balls,
      left,
      limit,
    })
    record(m, adjudicate(m, d, resolveShot({ delivery: d, ...shot, fielders })))
    previous = d
    assert.ok(m.i.balls <= 120 && m.i.wickets <= 10 && m.i.log.length < 300)
  }
  assert.equal(m.i.runs, m.i.players.reduce((a, p) => a + p.runs, 0) + m.i.extras)
  assert.equal(m.i.wickets, m.i.players.filter((p) => p.out).length)
  return m.i
}

const report = []
for (const pitch of ['balanced', 'green', 'dry']) {
  for (const difficulty of ['club', 'pro', 'elite']) {
    const games = 100
    let deliveries = 0,
      balls = 0,
      runs = 0,
      wickets = 0
    for (let k = 1; k <= games; k++) {
      const i = innings(pitch, difficulty, k)
      deliveries += i.log.length
      balls += i.balls
      runs += i.runs
      wickets += i.wickets
    }
    report.push({
      pitch,
      difficulty,
      games,
      deliveries,
      runRate: ((6 * runs) / balls).toFixed(2),
      meanRuns: (runs / games).toFixed(1),
      meanWickets: (wickets / games).toFixed(1),
    })
  }
}
console.table(report)
console.log(
  report.reduce((sum, row) => sum + row.deliveries, 0),
  'deliveries',
)
