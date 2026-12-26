import test from 'node:test'
import assert from 'node:assert/strict'
import { makeDelivery, resolveShot, defaultField, chooseShot } from '../src/sim.js'

const near = (v, expected, tolerance = 1e-7) =>
  assert.ok(Math.abs(v - expected) <= tolerance, v + ' differs from ' + expected)
const ground = { x: 0.55, y: 2.18, z: -8.7 }
const stock = { seed: 1, line: 0, length: 5.5, speed: 135, style: 'pace' }
const shot = (seed, timing, aim, loft = false) =>
  resolveShot({ delivery: makeDelivery({ seed }), timing, aim, loft })

test('delivery meets the target at any selected line, length and legal speed', () => {
  for (const style of ['pace', 'spin', 'swing', 'seam', 'slower']) {
    for (const speed of [65, 135, 160]) {
      for (const length of [-1.6, 3, 7.2, 8.55]) {
        const d = makeDelivery({ line: 0.42, speed, length, style })
        assert.deepEqual(d.at(0), ground)
        assert.deepEqual(d.at(-1), ground)
        assert.ok(d.bounceTime > 0 && d.bounceTime < d.contactTime && d.contactTime < d.wicketTime)
        near(d.bounce.y, 0.036)
        near(d.bounce.z, length)
        near(d.at(d.bounceTime - 1e-9).z, length)
        near(d.contact.x, 0.42)
        near(d.contact.z, 8.65)
        near(d.wicket.z, 10.06)
        for (let t = 0; t < d.timeAtZ(19); t += 0.01) assert.ok(d.at(t).y >= 0.036)
      }
    }
  }
})

test('spin turns on pitching and swing curves before pitching at the same target', () => {
  const spin = makeDelivery({ ...stock, style: 'spin', speed: 82 })
  const swing = makeDelivery({ ...stock, style: 'swing' })
  const pace = makeDelivery(stock)
  assert.ok(spin.contactTime > pace.contactTime + 0.25)
  assert.ok(Math.abs(spin.bounce.x - pace.bounce.x) > 0.15)
  assert.ok(Math.abs(swing.at(0.2).x - pace.at(0.2).x) > 0.05)
  near(spin.contact.x, swing.contact.x)
  assert.equal(spin.suggestedType, 'sweep')
  assert.equal(pace.suggestedType, 'drive')
  assert.equal(makeDelivery({ ...stock, length: 0 }).suggestedType, 'pull')
  assert.equal(makeDelivery({ ...stock, line: 0.36, length: 0 }).suggestedType, 'cut')
})

test('a leave carries through to the actual wicket or gloves', () => {
  const delivery = makeDelivery(stock)
  const bowled = resolveShot({ delivery, timing: null })
  assert.equal(bowled.wicket, 'Bowled')
  assert.equal(bowled.hit, false)
  assert.equal(bowled.fielderIndex, -1)
  assert.deepEqual(bowled.at(bowled.duration), delivery.wicket)
  const leave = resolveShot({ delivery: makeDelivery({ ...stock, line: 0.52 }), timing: null })
  assert.equal(leave.wicket, null)
  assert.equal(leave.outcome, 'Dot ball')
  assert.equal(leave.fielderIndex, 0)
  near(leave.fieldPoint.z, defaultField()[0].z)
  const short = resolveShot({ delivery: makeDelivery({ ...stock, length: 0 }), timing: null })
  assert.equal(short.wicket, null)
})

test('untouched wides award exactly one extra, a hit on the same ball is legal', () => {
  for (const line of [-0.84, 0.97]) {
    const delivery = makeDelivery({ ...stock, line })
    const wide = resolveShot({ delivery, timing: null })
    assert.equal(wide.extra, 'Wide')
    assert.equal(wide.legal, false)
    assert.equal(wide.batRuns, 0)
    assert.equal(wide.runs, 1)
    assert.equal(wide.wicket, null)
    const hit = resolveShot({ delivery, timing: 0 })
    assert.equal(hit.hit, true)
    assert.equal(hit.extra, null)
    assert.equal(hit.legal, true)
    assert.equal(hit.batRuns, hit.runs)
  }
})

test('timing and shot selection affect contact, direction and power', () => {
  const delivery = makeDelivery(stock)
  const take = (timing, type = 'drive', difficulty = 'club') =>
    resolveShot({ delivery, timing, type, difficulty })
  assert.equal(take(0).timingLabel, 'Perfect')
  assert.ok(take(0).speed > take(0, 'pull').speed)
  assert.ok(take(0).quality > take(-0.07).quality)
  assert.ok(take(-0.06).aim < take(0.06).aim)
  assert.equal(take(0.11).hit, true)
  assert.equal(take(0.11, 'drive', 'pro').hit, false)
  assert.equal(take(0.09, 'drive', 'elite').hit, false)
  assert.equal(take(0.15, 'defend').hit, true)
  assert.equal(take(0.15).wicket, 'Bowled')
  assert.equal(take(-0.15).timingLabel, 'Too early')
})

test('the rope ends play and only a clean carry scores six', () => {
  const four = shot(1, 0, 0.66)
  const six = shot(1, 0, 0, true)
  assert.equal(four.boundary, 'Four')
  assert.equal(four.runs, 4)
  assert.ok(four.landedAt > 0 && four.landedAt < four.duration)
  assert.equal(six.boundary, 'Six')
  assert.equal(six.runs, 6)
  assert.equal(six.landedAt, null)
  assert.ok(six.distance > six.ropeDistance)
  for (const r of [four, six]) {
    const end = r.at(r.duration)
    near(Math.hypot(end.x, end.z), 68, 0.00001)
    assert.equal(r.wicket, null)
    assert.equal(r.fielderIndex, -1)
    assert.equal(r.throwTime, null)
    assert.deepEqual(r.at(100), end)
  }
})

test('a slip can take a thin edge before the first bounce', () => {
  const r = shot(8, 0.12, 0)
  assert.equal(r.edge, true)
  assert.equal(r.wicket, 'Caught')
  assert.equal(r.runs, 0)
  assert.equal(r.fielderIndex, 2)
  assert.equal(r.landedAt, null)
  assert.equal(r.duration, r.fieldTime)
  assert.deepEqual(r.fieldPoint, r.at(r.duration))
  const fielders = defaultField()
  fielders[2] = { x: -45, z: 20 }
  const unguarded = resolveShot({ delivery: makeDelivery({ seed: 8 }), timing: 0.12, fielders })
  assert.notEqual(unguarded.fielderIndex, 2)
  assert.notEqual(unguarded.wicket, 'Caught')
})

test('pickup, throw and completed runs follow the same flight clock', () => {
  const two = shot(2, 0, 0)
  const runout = shot(0, 0, 0, true)
  assert.equal(two.runs, 2)
  assert.equal(two.wicket, null)
  assert.equal(runout.wicket, 'Run out')
  assert.equal(runout.runs, 1)
  for (const r of [two, runout]) {
    assert.ok(r.landedAt < r.fieldTime && r.fieldTime < r.throwTime && r.throwTime < r.duration)
    assert.deepEqual(r.at(r.fieldTime), r.fieldPoint)
    near(r.at(r.throwTime).y, 1.83)
    near(r.at(r.duration).x, 0)
    near(r.at(r.duration).z, r.throwEnd * 10.06)
  }
})

test('replays are deterministic and every sampled ball stays above the turf', () => {
  const fielders = defaultField()
  const seen = new Set()
  for (let seed = 0; seed < 500; seed++) {
    const delivery = makeDelivery({ seed })
    const options = {
      delivery,
      aim: 1.6 * Math.sin(seed),
      timing: 0.15 * Math.sin(seed / 7),
      type: delivery.suggestedType,
      loft: seed % 2 === 0,
      fielders,
    }
    const a = resolveShot(options)
    const b = resolveShot(options)
    assert.equal(a.outcome, b.outcome)
    assert.equal(a.duration, b.duration)
    assert.deepEqual(a.at(0), delivery.contact)
    assert.ok(a.duration > 0 && a.duration < 15)
    assert.ok(a.quality >= 0 && a.quality <= 1)
    assert.ok(!a.boundary || !a.wicket)
    seen.add(a.outcome)
    for (let step = 0; step <= 40; ++step) {
      const t = (a.duration * step) / 40
      const p = a.at(t)
      assert.ok(p.y >= 0.036 && Math.hypot(p.x, p.z) <= 68.00001)
      assert.deepEqual(p, b.at(t))
    }
  }
  assert.deepEqual(fielders, defaultField())
  for (const outcome of [
    'Wide',
    'Bowled',
    'Caught',
    'Six',
    'Four',
    'Dot ball',
    '1 run',
    '2 runs',
    '3 runs',
  ]) {
    assert.ok(seen.has(outcome), outcome)
  }
})

test('a deep straight fielder rewards a square stroke on short balls', () => {
  const fielders = defaultField()
  fielders[9] = { x: 7, z: -58 }
  const delivery = makeDelivery({ ...stock, length: 0, line: 0.34 })
  const type = delivery.suggestedType
  assert.equal(type, 'cut')
  const take = (aim) => resolveShot({ delivery, timing: 0, loft: true, aim, type, fielders })
  assert.equal(take(0).wicket, 'Caught')
  assert.equal(take(0).fielderIndex, 9)
  assert.equal(take(1.25).boundary, 'Six')
  const full = resolveShot({ delivery: makeDelivery(stock), timing: 0, loft: true, fielders })
  assert.equal(full.boundary, 'Six')
})

test('CPU responds to chase pressure and repeated deliveries', () => {
  let low = 0,
    high = 0,
    familiar = 0,
    surprise = 0
  const previous = { style: 'pace', line: -0.5, length: 1 }
  const delivery = makeDelivery({ ...stock, style: 'slower' })
  for (let seed = 1; seed <= 350; seed++) {
    low += chooseShot({ delivery, seed, requiredRate: 3 }).loft
    high += chooseShot({ delivery, seed, requiredRate: 20 }).loft
    familiar += Math.abs(chooseShot({ delivery, seed, previous: delivery }).timing)
    surprise += Math.abs(chooseShot({ delivery, seed, previous }).timing)
  }
  assert.ok(high > low + 100)
  assert.ok(surprise > familiar * 1.2)
})

test('CPU plays the same engine at progressively higher scoring rates', () => {
  let last = 0
  for (const [difficulty, target] of [
    ['club', 8],
    ['pro', 11],
    ['elite', 14],
  ]) {
    let previous,
      legal = 0,
      runs = 0,
      wickets = 0
    for (let seed = 1; seed <= 1200; seed++) {
      const delivery = makeDelivery({ seed, difficulty })
      const attempt = chooseShot({ delivery, previous })
      const r = resolveShot({ delivery, ...attempt })
      previous = delivery
      legal += r.legal
      runs += r.runs
      wickets += Boolean(r.wicket)
    }
    const rate = (6 * runs) / legal
    assert.ok(wickets > 0 && wickets < legal / 6)
    near(rate, target, 1.5)
    assert.ok(rate > last + 1.5)
    last = rate
  }
})

test('the same delivery can meet the back pad, clear the leg or hit the bat first', () => {
  const delivery = makeDelivery({ seed: 1 })
  const leave = resolveShot({ delivery, timing: null })
  assert.equal(leave.wicket, 'LBW')
  assert.equal(leave.hit, false)
  assert.equal(leave.pad, true)
  assert.equal(leave.runs, 0)
  assert.equal(leave.legal, true)
  assert.ok(leave.padTime > 0 && leave.padTime < delivery.wicketTime - delivery.contactTime)
  assert.deepEqual(leave.at(leave.padTime), leave.padPoint)
  assert.deepEqual(leave.at(0), delivery.contact)
  assert.ok(leave.padPoint.z > 9.2 && leave.padPoint.z < 9.6)
  assert.ok(leave.at(leave.duration).z < leave.padPoint.z)
  const through = resolveShot({ delivery, timing: -0.15 })
  assert.equal(through.pad, false)
  assert.equal(through.wicket, 'Bowled')
  const struck = resolveShot({ delivery, timing: 0, loft: true })
  assert.equal(struck.pad, false)
  assert.equal(struck.boundary, 'Six')
})

test('outside leg, clipping the stumps and missing the wicket are not plumb LBW', () => {
  const outside = makeDelivery({ seed: 31 })
  const leave = resolveShot({ delivery: outside, timing: null })
  assert.ok(outside.bounce.x < -0.1143 && Math.abs(leave.padPoint.x) < 0.1143)
  assert.equal(outside.onTarget, true)
  assert.equal(leave.wicket, null)
  const leg = shot(610, 0.15, 0)
  assert.ok(leg.padPoint.x < -0.1143)
  assert.equal(leg.wicket, null)
  const clipping = makeDelivery({ seed: 94 })
  assert.ok(clipping.onTarget && Math.abs(clipping.wicket.x) > 0.1143)
  assert.equal(resolveShot({ delivery: clipping, timing: null }).wicket, null)
  const missing = makeDelivery({ seed: 83 })
  assert.equal(missing.onTarget, false)
  const appeal = resolveShot({ delivery: missing, timing: null })
  assert.equal(appeal.pad, true)
  assert.equal(appeal.wicket, null)
})

test('only attempted shots can turn a deflection into a leg bye', () => {
  const delivery = makeDelivery({ seed: 9 })
  const leave = resolveShot({ delivery, timing: null })
  assert.equal(leave.pad, true)
  assert.equal(leave.runs, 0)
  assert.equal(leave.extra, null)
  const lb = resolveShot({ delivery, timing: 0.15 })
  assert.equal(lb.pad, true)
  assert.equal(lb.hit, false)
  assert.equal(lb.extra, 'Leg bye')
  assert.equal(lb.legal, true)
  assert.equal(lb.runs, 1)
  assert.equal(lb.batRuns, 0)
  assert.equal(lb.runningRuns, 1)
  assert.equal(lb.outcome, '1 leg bye')
  assert.ok(lb.throwTime > lb.fieldTime && lb.fieldTime > lb.padTime)
  assert.deepEqual(lb.at(lb.fieldTime), lb.fieldPoint)
  assert.equal(shot(4, 0.15, 0).runs, 0)
})

test('free hits and no-balls suppress LBW, bowled and catches but allow run-outs', () => {
  for (const key of ['noBall', 'freeHit']) {
    const take = (seed, timing, loft = false) => {
      const delivery = makeDelivery({ seed })
      delivery[key] = true
      return resolveShot({ delivery, timing, loft })
    }
    const pad = take(1, null)
    assert.equal(pad.pad, true)
    assert.equal(pad.wicket, null)
    const bowled = take(1, -0.15)
    assert.equal(bowled.wicket, null)
    assert.equal(bowled.fielderIndex, 0)
    const caught = take(8, 0.12)
    assert.equal(caught.wicket, null)
    assert.ok(caught.throwTime > caught.fieldTime)
    const runout = take(0, 0, true)
    assert.equal(runout.wicket, 'Run out')
    assert.equal(runout.runningRuns, 1)
    const six = take(1, 0, true)
    assert.equal(six.legal, key === 'freeHit')
    assert.equal(six.batRuns, 6)
    assert.equal(six.runningRuns, 0)
    // The match layer adds the no-ball penalty exactly once.
    const missed = take(12, null)
    assert.equal(missed.extra, key === 'noBall' ? null : 'Wide')
    assert.equal(missed.legal, false)
    assert.equal(missed.runs, key === 'noBall' ? 0 : 1)
    assert.equal(missed.runningRuns, 0)
  }
})
