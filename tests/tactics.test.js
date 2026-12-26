import test from 'node:test'
import assert from 'node:assert/strict'
import { start, current, adjudicate, record } from '../src/match.js'
import {
  profile,
  options,
  usage,
  canBowl,
  selectBowler,
  hasChoice,
  bowlingParams,
  cpuStyle,
} from '../src/bowling.js'
import { resolveShot, makeDelivery } from '../src/sim.js'
import { callIndex, resultCall } from '../src/commentary.js'
import { tracking } from '../src/tracking.js'
import { cameraFor } from '../src/cameras.js'
import { Vector3 } from 'three'

const game = (overs) => start({ mode: 'match', overs, first: 'bowl' })
test('a change locks even on a wide, persists through reload and prohibits consecutive spells', () => {
  const m = game(5)
  assert.equal(hasChoice(m), true)
  assert.ok(selectBowler(m, 6))
  record(m, { extra: 'Wide', legal: false, runs: 1 })
  assert.equal(hasChoice(m), false)
  assert.equal(selectBowler(m, 8), false)
  const restored = JSON.parse(JSON.stringify(m))
  assert.equal(current(restored).bowler, 6)
  for (let j = 0; j < 6; j++) record(restored, { runs: 0 })
  assert.equal(hasChoice(restored), true)
  assert.equal(canBowl(restored, 6), false)
  assert.equal(usage(restored, 6), 6)
  assert.equal(current(restored).bowler, 10)
})
test('every available over length leaves at least one legal bowling change', () => {
  for (const overs of [1, 2, 5, 10, 20])
    for (let seed = 1; seed <= 40; seed++) {
      const m = game(overs)
      while (m.state === 'live') {
        const available = options.filter((k) => canBowl(m, k))
        assert.ok(available.length > 0)
        assert.ok(available.includes(current(m).bowler))
        const slot = available[Math.abs(Math.round(1e4 * Math.sin(m.i.balls + seed))) % available.length]
        assert.ok(selectBowler(m, slot))
        const prior = m.i.log.at(-1)?.bowler
        assert.notEqual(slot, prior)
        for (let j = 0; j < 6; j++) {
          assert.equal(current(m).bowler, slot)
          assert.ok(profile(m.c.home, slot).styles.includes(cpuStyle(m, seed + j)))
          record(m, { runs: 0 })
        }
      }
      for (const k of options) assert.ok(usage(m, k) <= 6 * Math.ceil(overs / 5))
    }
})
test('seamers, off-spin, leg-spin and variations have different release and turn', () => {
  const m = game(5)
  const bowl = (slot, style) => makeDelivery({ ...bowlingParams(m, slot, style, 21, true), seed: 21 })
  const pace = bowl(10, 'pace'),
    stock = bowl(8, 'spin')
  assert.ok(pace.speed > stock.speed + 40 && pace.keeperZ > stock.keeperZ + 2)
  assert.ok(stock.turn > 0 && bowl(6, 'spin').turn < 0)
  assert.ok(bowl(8, 'wrong').turn < 0)
  assert.ok(Math.abs(bowl(6, 'arm').turn) < 1)
  assert.equal(bowl(8, 'topspin').label, 'Topspinner')
})
test('a winning no ball ends the chase immediately and cannot add another six', () => {
  const m = start({ overs: 1 })
  record(m, { runs: 4 })
  record(m, { runs: 4 })
  const r = adjudicate(m, { noBall: true }, { runs: 6, batRuns: 6, boundary: 'Six' })
  record(m, r)
  assert.equal(m.i.runs, 9)
  assert.equal(m.i.players[0].sixes, 0)
  assert.equal(m.i.balls, 2)
  assert.equal(m.i.extras, 1)
  assert.equal(m.state, 'final')
})
test('tight run-out and a cancelled second run lead to different batting orders', () => {
  const d = makeDelivery({ seed: 13 })
  const r = resolveShot({ delivery: d, timing: 0, aim: 0, loft: true })
  assert.ok(r.maxRuns >= 2)
  const safe = start(),
    out = start()
  record(safe, adjudicate(safe, d, r.callRuns(1)))
  record(out, adjudicate(out, d, r.callRuns(2)))
  assert.equal(safe.i.runs, 1)
  assert.equal(out.i.runs, 1)
  assert.equal(out.i.wickets, 1)
  assert.notEqual(out.i.players[1].out, safe.i.players[1].out)
  assert.equal(out.i.log[0].dismissed, 1)
  assert.equal(out.i.striker, 0)
})
test('tracking highlights the actual pad projection and a missed wicket without awarding a wicket', () => {
  let found = 0
  for (let seed = 0; seed < 3500 && found < 3; seed++) {
    const d = makeDelivery({ seed })
    const r = resolveShot({ delivery: d, timing: null })
    if (!r.review) continue
    const out = r.review.out
    const html = tracking({ d, r })
    assert.ok(!/NaN|undefined|Infinity/.test(html))
    assert.equal(out, r.wicket === 'LBW')
    assert.ok(html.includes(out ? '>OUT<' : '>NOT OUT<'))
    assert.ok(html.includes(r.review.reason))
    found |= out ? 1 : 2
  }
  assert.equal(found, 3)
})
test('replay camera poses are deterministic after seeking across impact', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const d = makeDelivery({ seed })
    const r = resolveShot({ delivery: d, timing: 0, loft: seed % 2 })
    const from = new Vector3(),
      to = new Vector3()
    for (const angle of ['aerial', 'side', 'end', 'crease']) {
      const frame = (u) => {
        const fov = cameraFor(
          { angle, prefs: {}, batting: true, replay: true, d, r, time: u + d.contactTime },
          u,
          r.at(u),
          false,
          from,
          to,
        )
        assert.ok(fov > 1 && fov < 100)
        assert.ok(from.distanceTo(to) > 1)
        return [fov, ...from.toArray(), ...to.toArray()]
      }
      const first = frame(0.17)
      frame(r.duration)
      frame(r.fieldTime)
      assert.deepEqual(frame(0.17), first)
    }
  }
})
test('calls reflect the match state, rotate on sixes and stay quiet in practice', () => {
  const counters = {}
  assert.equal(new Set([1, 2, 3, 4].map(() => callIndex('six', counters))).size, 4)
  const m = start({ overs: 1 })
  const g = { r: { hit: true, boundary: 'Six' } }
  assert.equal(resultCall(m, g), 'six')
  record(m, { runs: 6 })
  record(m, { runs: 4 })
  assert.equal(resultCall(m, g), 'chased')
  assert.equal(resultCall(start({ mode: 'nets' }), g), null)
})
