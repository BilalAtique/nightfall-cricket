import test from 'node:test'
import assert from 'node:assert/strict'
import { start, record, current, verdict, changeEnds, career, overs } from '../src/match.js'
const score = (m, runs, other = {}) => record(m, { runs, ...other })
const dots = (m, n) => {
  for (let k = 0; k < n; k++) score(m, 0)
}
test('wide is an extra, seventh delivery completes over and exchanges ends', () => {
  const m = start()
  score(m, 1, { extra: 'Wide', legal: false })
  assert.equal(m.i.extras, 1)
  assert.equal(m.i.players[0].balls, 0)
  score(m, 1)
  assert.equal(m.i.striker, 1)
  dots(m, 5)
  assert.equal(m.i.striker, 0)
  assert.equal(overs(m.i.balls), '1.0')
  assert.equal(current(m).bowler, 9)
})
test('two innings, chase ends immediately with a six and does not score twice', () => {
  const m = start({ mode: 'match', overs: 1, first: 'bowl' })
  score(m, 4)
  dots(m, 5)
  assert.equal(m.state, 'interval')
  changeEnds(m)
  assert.equal(current(m).need, 5)
  score(m, 6, { boundary: 'Six', distance: 89 })
  score(m, 1)
  assert.equal(m.i.runs, 6)
  assert.ok(verdict(m).win)
  assert.equal(career(m).longest, 89)
})
test('defending and ties', () => {
  const m = start({ mode: 'match', overs: 1 })
  score(m, 1)
  dots(m, 5)
  changeEnds(m)
  const copy = structuredClone(m)
  dots(m, 6)
  assert.equal(verdict(m).win, true)
  score(copy, 1)
  dots(copy, 5)
  assert.ok(verdict(copy).tie)
})
test('wicket limit stops play, nets keep going', () => {
  for (const mode of ['nets', 'chase']) {
    const m = start({ mode })
    for (let n = 0; n < 19; n++) score(m, 0, { wicket: 'Caught' })
    assert.equal(m.i.wickets, mode === 'nets' ? 19 : 10)
    assert.equal(m.state, mode === 'nets' ? 'live' : 'final')
  }
})
import { adjudicate } from '../src/match.js'
import { newCup, completeRound, nextRound } from '../src/cup.js'
test('free hit survives a wide, leg bye swaps ends without crediting batter', () => {
  const m = start({})
  record(m, adjudicate(m, { noBall: true }, { runs: 0, batRuns: 0 }))
  assert.equal(m.i.freeHit, true)
  score(m, 1, { extra: 'Wide', legal: false })
  assert.equal(m.i.freeHit, true)
  score(m, 1, { batRuns: 0, runningRuns: 1, extra: 'Leg bye' })
  assert.equal(m.i.freeHit, false)
  assert.equal(m.i.striker, 1)
  assert.equal(m.i.extras, 3)
  assert.equal(m.i.balls, 1)
})
test('run out at the far end on the first run dismisses the striker', () => {
  const m = start()
  score(m, 0, { wicket: 'Run out', throwEnd: -1 })
  assert.equal(m.i.players[0].out, 'Run out')
  assert.equal(m.i.striker, 1)
  assert.equal(m.i.partner, 2)
})
test('a winning single stops play before a later run out', () => {
  const m = start({ overs: 1 })
  score(m, 4)
  score(m, 4)
  const r = adjudicate(m, {}, { runs: 2, batRuns: 2, runningRuns: 2, wicket: 'Run out' })
  record(m, r)
  assert.equal(m.i.wickets, 0)
  assert.equal(m.i.runs, 9)
  assert.equal(m.state, 'final')
})
test('cup plays each pairing once, records other matches and breaks a tied final', () => {
  let m = start({ mode: 'cup', overs: 1, home: 4, away: 3 })
  m.cup = newCup(m.c)
  assert.equal(new Set(m.cup.rounds.flat().map((pair) => [...pair].sort().join())).size, 15)
  for (let k = 0; k < 6; k++) {
    if (k < 5 && current(m).batting) score(m, 6)
    dots(m, 6)
    changeEnds(m)
    if (k < 5 && current(m).batting) score(m, 6)
    dots(m, 6)
    completeRound(m)
    completeRound(m)
    assert.equal(m.cup.history.length, k + 1)
    m = nextRound(m)
  }
  assert.equal(m.cup.table[0].points, 10)
  assert.equal(
    m.cup.table.reduce((n, t) => n + t.points, 0),
    30,
  )
  assert.equal(m.c.decider, true)
  score(m, 6)
  dots(m, 5)
  changeEnds(m)
  score(m, 0, { wicket: 'Caught' })
  score(m, 0, { wicket: 'Caught' })
  completeRound(m)
  assert.equal(m.cup.result, 'Cup champions')
})
import { score as scoreboard } from '../src/screens.js'
test('the previous over stays on the result only, then new marks start empty', () => {
  const m = start({ overs: 2 })
  dots(m, 6)
  const marks = (done) => scoreboard(m, done).split('class="marks">')[1].split('</div>')[0]
  assert.equal((marks(true).match(/•/g) || []).length, 6)
  assert.equal(marks(false), '')
  score(m, 1)
  assert.equal((marks(false).match(/<i /g) || []).length, 1)
})

test('the replay names the pair who faced the ball until the next batter takes strike', () => {
  const m = start({ home: 0, away: 1, first: 'bat', mode: 'match' })
  const pair = current(m)
  score(m, 1)
  assert.match(scoreboard(m, true, pair), /Azad\* <b>1 \(1\)/)
  assert.match(scoreboard(m), /Raza\* <b>0 \(0\)/)
  const next = current(m)
  score(m, 0, { wicket: 'Bowled' })
  assert.match(scoreboard(m, true, next), /Raza\* <b>0 \(1\)/)
  assert.match(scoreboard(m), /Zain\*/)
})
