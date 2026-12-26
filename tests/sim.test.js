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
  const runout = shot(13, 0, 0, true)
  assert.equal(two.runs, 2)
  assert.equal(two.wicket, null)
  assert.equal(runout.wicket, 'Run out')
  assert.equal(runout.runs, 1)
  for (const r of [two, runout]) {
    assert.ok(r.landedAt < r.fieldTime && r.fieldTime < r.throwTime && r.throwTime < r.duration)
    assert.deepEqual(r.at(r.fieldTime), r.fieldPoint)
    near(r.at(r.throwTime).y, r.throwHeight)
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
    const runout = take(13, 0, true)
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

test('drag preserves the selected release vector and reduces speed before contact', () => {
  for (const style of ['pace', 'spin', 'swing', 'seam', 'slower']) {
    for (const length of [-1.6, 4.5, 8.55]) {
      const d = makeDelivery({ style, length, line: 0.87 })
      const speed = (time) => {
        const p = d.at(time)
        const q = d.at(time + 0.00001)
        return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) * 360000
      }
      assert.deepEqual(d.release, ground)
      near(speed(0), d.speed, 0.01)
      near(speed(d.contactTime), d.arrivalSpeed, 0.01)
      assert.ok(d.arrivalSpeed < d.speed)
      for (const z of [d.length, 8.65, 10.06, 16, 19]) near(d.at(d.timeAtZ(z)).z, z)
    }
  }
})

test('green wickets aid seam, dry surfaces grip spin and the old ball loses polish', () => {
  const delivery = (style, pitch, age = 0) => makeDelivery({ ...stock, style, pitch, age })
  const green = delivery('seam', 'green')
  const firm = delivery('seam', 'balanced')
  const dry = delivery('seam', 'dry')
  assert.ok(green.arrivalSpeed > firm.arrivalSpeed && firm.arrivalSpeed > dry.arrivalSpeed)
  assert.ok(green.contact.y > firm.contact.y && firm.contact.y > dry.contact.y)
  assert.ok(Math.abs(green.turn) > Math.abs(firm.turn) * 1.3)
  assert.ok(Math.abs(delivery('spin', 'dry').turn) > Math.abs(delivery('spin', 'green').turn) * 1.4)
  assert.ok(Math.abs(delivery('swing', 'green', 120).swing) < Math.abs(delivery('swing', 'green').swing) / 2)
  assert.ok(Math.abs(delivery('seam', 'green', 120).turn) < Math.abs(green.turn))
  assert.equal(delivery('spin', 'dry', 500).wear, 1)
  assert.equal(delivery('pace', 'balanced', -1).wear, 0)
  for (const d of [green, firm, dry]) near(d.contact.x, stock.line)
})

test('a top-spinner kicks, a googly turns in and an arm ball skids straight on', () => {
  const stockSpin = { ...stock, style: 'spin', speed: 86, length: 4.7 }
  const top = makeDelivery({ ...stockSpin, variation: 'topspin' })
  const arm = makeDelivery({ ...stockSpin, variation: 'arm' })
  const leg = makeDelivery({ ...stockSpin, direction: 1 })
  const wrong = makeDelivery({ ...stockSpin, variation: 'wrong' })
  assert.ok(top.contact.y > leg.contact.y && leg.contact.y > arm.contact.y)
  assert.ok(leg.turn > 0 && wrong.turn < 0)
  assert.ok(Math.abs(arm.turn) < Math.abs(leg.turn) * 0.15)
  assert.ok(arm.contactTime < top.contactTime)
  assert.ok(leg.keeperZ < makeDelivery(stock).keeperZ)
  assert.ok(makeDelivery({ ...stock, style: 'swing', direction: 1 }).swing > 0)
  assert.ok(makeDelivery({ ...stock, style: 'swing', direction: -1 }).swing < 0)
})

test('LBW tracking uses the uninterrupted delivery at impact and at the wicket', () => {
  const delivery = makeDelivery({ seed: 1 })
  const r = resolveShot({ delivery, timing: null })
  assert.deepEqual(r.review, {
    pitching: 'Outside off',
    impact: 'In line',
    wickets: 'Hitting',
    out: true,
    reason: 'LBW',
  })
  assert.deepEqual(delivery.at(delivery.contactTime + r.padTime), r.padPoint)
  near(delivery.at(delivery.wicketTime).z, 10.06)
  assert.equal(shot(31, null, 0).review.reason, 'Pitched outside leg')
  assert.equal(shot(94, null, 0).review.wickets, 'Clipping')
  const free = resolveShot({ delivery: { ...delivery, freeHit: true }, timing: null })
  assert.equal(free.review.reason, 'Free hit')
  assert.equal(free.review.out, false)
})

test('a ball that beats the keeper scores byes or multiple wides, with no bat runs', () => {
  const byes = shot(1199, null, 0)
  const wides = shot(16, null, 0)
  for (const r of [byes, wides]) {
    assert.equal(r.passedKeeper, true)
    assert.equal(r.hit, false)
    assert.equal(r.batRuns, 0)
    assert.equal(r.runningRuns, 0)
    assert.equal(r.boundary, 'Four')
    assert.equal(r.wicket, null)
    near(Math.hypot(r.at(r.duration).x, r.at(r.duration).z), 68, 0.0001)
  }
  assert.equal(byes.extra, 'Bye')
  assert.equal(byes.legal, true)
  assert.equal(byes.runs, 4)
  assert.equal(wides.extra, 'Wide')
  assert.equal(wides.legal, false)
  assert.equal(wides.runs, 5)
})

test('an inside edge is bowled only when the delivery permits that dismissal', () => {
  const d = makeDelivery({ seed: 9 })
  const r = resolveShot({ delivery: d, timing: 0.12 })
  assert.ok(r.hit && r.edge && r.playedOn)
  assert.equal(r.wicket, 'Bowled')
  near(r.at(r.duration).z, 10.06)
  for (const key of ['freeHit', 'noBall']) {
    const free = resolveShot({ delivery: { ...d, [key]: true }, timing: 0.12 })
    assert.equal(free.playedOn, false)
    assert.equal(free.wicket, null)
    assert.equal(free.fielderIndex, 0)
    assert.ok(free.duration > r.duration)
  }
})

test('declining a marginal second saves a wicket and leaves the throw unchanged', () => {
  const r = shot(13, 0, 0, true)
  assert.equal(r.attempts, 2)
  assert.equal(r.runTimes.length, 3)
  assert.ok(r.runMargin < 0)
  assert.equal(r.wicket, 'Run out')
  assert.ok(r.runProgress(r.duration) < 2)
  assert.ok(r.runProgress(r.duration) > 1.9)
  assert.equal(r.runProgress(r.duration + 1), r.runProgress(r.duration))
  const safe = r.callRuns(1)
  assert.equal(safe.runs, 1)
  assert.equal(safe.wicket, null)
  assert.equal(safe.runProgress(safe.duration), 1)
  assert.ok(safe.runMargin > 0)
  assert.deepEqual(safe.runTimes, r.runTimes)
  assert.deepEqual(safe.at(safe.throwTime), r.at(r.throwTime))
  near(safe.at(safe.throwBounce).y, 0.036)
  near(safe.at(safe.duration).z, safe.throwEnd * 10.06)
  const risk = safe.callRuns(2)
  assert.equal(risk.wicket, 'Run out')
  assert.equal(risk.runMargin, r.runMargin)
  assert.equal(risk.directHit, r.directHit)
})

test('a late call cannot undo a completed run, restart in the past or outrun the throw', () => {
  const r = shot(2, 0, 0)
  assert.equal(r.runs, 2)
  const hold = r.callRuns(0)
  assert.equal(hold.runProgress(1), 0)
  const call = hold.callRuns(1, 1)
  assert.equal(call.runStart, 1)
  assert.equal(call.runProgress(1), 0)
  assert.ok(call.runProgress(1.5) > 0)
  assert.equal(call.runWindow(1.5).min, 1)
  assert.equal(call.callRuns(0, 1.5).attempts, 1)
  const wait = r.callRuns(1)
  const late = wait.callRuns(2, wait.runTimes[0] + 0.2)
  assert.equal(late.runProgress(wait.runTimes[0] + 0.2), 1)
  assert.equal(hold.runWindow(hold.duration).max, 0)
  assert.equal(r.callRuns(3, r.duration).attempts, 2)
})

test('a risky first run is decided by the same race as an automatic call', () => {
  const r = shot(1, 0.05, 0.76)
  assert.equal(r.attempts, 0)
  assert.deepEqual(r.runWindow(0), { min: 0, max: 1 })
  const desperate = r.callRuns(1)
  assert.equal(desperate.wicket, 'Run out')
  assert.equal(desperate.runningRuns, 0)
  assert.equal(desperate.throwEnd, -1)
  near(desperate.runMargin, r.duration - r.runTimes[0])
  assert.equal(r.wicket, null)
})

test('a relay reaches the receiver before the bails, irrespective of the running call', () => {
  const r = shot(2, 0, 0)
  assert.equal(r.directHit, false)
  assert.equal(r.receiverIndex, 1)
  assert.ok(r.throwTime < r.collectTime && r.collectTime < r.duration)
  for (const ball of [r, r.callRuns(0), r.callRuns(1)]) {
    const p = ball.at(ball.collectTime)
    near(p.x, ball.collectPoint.x)
    near(p.y, ball.collectPoint.y)
    near(p.z, ball.collectPoint.z)
    near(p.z, 10.06 * ball.throwEnd)
    near(ball.at(ball.duration).x, 0)
  }
})

test('a bowler attacks repeated leaves and adjusts the line to a favourite scoring side', () => {
  let attacked = 0,
    cramp = 0
  const leaves = [{ hit: false }, { hit: false }]
  const cuts = Array.from({ length: 3 }, () => ({ hit: true, angle: 1.4 }))
  for (let seed = 1; seed <= 100; seed++) {
    const a = makeDelivery({ seed, style: 'pace', history: leaves })
    const b = makeDelivery({ seed, style: 'pace', history: cuts })
    if (a.length > 5.5 && Math.abs(a.line) < 0.18) attacked++
    if (b.line < 0.08) cramp++
  }
  assert.ok(attacked > 60 && cramp > 70)
})

test('changing guard preserves the delivered ball and classifies movement relative to the batter', () => {
  for (const [style, rightLabel, leftLabel] of [
    ['swing', 'Outswing', 'Inswing'],
    ['seam', 'Away seamer', 'In seamer'],
    ['spin', 'Leg break', 'Leg break'],
  ]) {
    const args = { ...stock, line: 0.36, direction: 1, style, speed: style === 'spin' ? 82 : 135 }
    const right = makeDelivery(args)
    const left = makeDelivery({ ...args, hand: -1 })
    assert.equal(right.hand, 1)
    assert.equal(left.hand, -1)
    assert.equal(right.label, rightLabel)
    assert.equal(left.label, leftLabel)
    assert.equal(left.direction, right.direction)
    assert.equal(left.swing, right.swing)
    assert.equal(left.turn, right.turn)
    for (const t of [0, 0.1, right.bounceTime, right.contactTime, right.wicketTime]) {
      assert.deepEqual(left.at(t), right.at(t))
    }
  }
})

test('leg-side wide, pull, cut and sweep channels follow the striker’s guard', () => {
  for (const hand of [1, -1]) {
    const bowl = (line, options) => makeDelivery({ ...stock, hand, line: line * hand, ...options })
    assert.equal(resolveShot({ delivery: bowl(-0.8), timing: null }).extra, 'Wide')
    assert.equal(resolveShot({ delivery: bowl(0.8), timing: null }).extra, null)
    const off = bowl(0.36, { length: 0 })
    assert.equal(off.suggestedType, 'cut')
    assert.equal(bowl(-0.36, { length: 0 }).suggestedType, 'pull')
    assert.equal(bowl(-0.36, { style: 'spin', speed: 82 }).suggestedType, 'sweep')
    assert.equal(bowl(0.36, { style: 'spin', speed: 82 }).suggestedType, 'drive')
    const cut = (aim) => resolveShot({ delivery: off, timing: 0, aim, loft: true, type: 'cut' })
    assert.ok(cut(1.2 * hand).quality > cut(-1.2 * hand).quality)
  }
})

test('left-handed pads can save a bowled dismissal or concede LBW on the same physical line', () => {
  for (const seed of [24, 93]) {
    const delivery = makeDelivery({ seed, hand: -1 })
    const r = resolveShot({ delivery, timing: null })
    assert.ok(r.pad && r.padPoint.x > 0)
    assert.deepEqual(r.padPoint, delivery.at(delivery.contactTime + r.padTime))
    assert.equal(r.review.impact, 'In line')
    assert.equal(r.review.wickets, 'Hitting')
    if (seed === 24) {
      assert.equal(r.review.pitching, 'In line')
      assert.equal(r.wicket, 'LBW')
    } else {
      assert.ok(delivery.bounce.x > 0.1143)
      assert.equal(r.review.reason, 'Pitched outside leg')
      assert.equal(r.wicket, null)
    }
    const right = makeDelivery({ seed, line: delivery.line })
    assert.equal(resolveShot({ delivery: right, timing: null }).wicket, 'Bowled')
  }
})

test('late strokes and thin edges travel to the off side for either hand', () => {
  for (const timing of [0.06, 0.12]) {
    const strike = (hand) => resolveShot({ delivery: makeDelivery({ ...stock, hand }), timing, aim: 0 })
    const right = strike(1)
    const left = strike(-1)
    assert.equal(left.edge, timing === 0.12)
    assert.ok(right.aim > 0 && left.aim < 0)
    near(left.aim, -right.aim)
    near(left.at(0.02).x, -right.at(0.02).x)
  }
})

test('explicit left-handed aim, interception and return stay in world space', () => {
  const delivery = makeDelivery({ ...stock, hand: -1 })
  const args = { delivery, timing: 0, aim: 0.7, type: 'drive' }
  const p = resolveShot({ ...args, fielders: [] }).at(0.8)
  assert.ok(p.x > 0)
  const field = (x) => resolveShot({ ...args, fielders: [...defaultField().slice(0, 2), { x, z: p.z }] })
  const r = field(p.x)
  assert.equal(r.fielderIndex, 2)
  assert.ok(r.fieldPoint.x > 0 && r.at(r.throwTime).x > 0)
  near(r.at(r.duration).x, 0)
  assert.equal(field(-p.x).fielderIndex, -1)
})

test('the CPU mirrors its stock field, pull and response to mixed-handed off-side attacks', () => {
  const right = defaultField(12)
  const left = defaultField(12, -1)
  assert.deepEqual(left.slice(0, 2), right.slice(0, 2))
  for (let i = 2; i < left.length; i++) assert.deepEqual(left[i], { x: -right[i].x, z: right[i].z })
  const pull = (hand) => chooseShot({ delivery: makeDelivery({ ...stock, hand, length: 0 }), seed: 2 })
  assert.equal(pull(-1).type, 'pull')
  assert.ok(pull(-1).aim > 0)
  near(pull(-1).aim, -pull(1).aim)
  const cuts = (hands) => hands.map((hand) => ({ hit: true, angle: 1.4 * hand, hand }))
  for (let seed = 1; seed <= 20; seed++) {
    const a = makeDelivery({ seed, history: cuts([1, 1, 1]) })
    const b = makeDelivery({ seed, history: cuts([-1, 1, -1]), hand: -1 })
    near(b.line, -a.line)
    near(b.length, a.length)
  }
})

test('CPU settles in, conserves its final wicket and accelerates in the closing overs', () => {
  const delivery = makeDelivery({ ...stock, difficulty: 'pro' })
  function sample(options) {
    let lofts = 0,
      blocks = 0
    for (let seed = 1; seed <= 500; seed++) {
      const shot = chooseShot({ delivery, seed, left: 60, limit: 120, slot: 0, faced: 10, ...options })
      lofts += shot.loft
      blocks += shot.type === 'defend'
    }
    return { lofts, blocks }
  }
  const middle = sample({})
  const start = sample({ left: 110 })
  const end = sample({ left: 4 })
  const fresh = sample({ faced: 0 })
  const lastPair = sample({ wickets: 9 })
  assert.ok(start.lofts > middle.lofts && end.lofts > start.lofts)
  assert.ok(fresh.lofts < middle.lofts && fresh.blocks > middle.blocks)
  assert.ok(lastPair.lofts < middle.lofts && lastPair.blocks > middle.blocks)
  assert.ok(sample({ left: 2, limit: 12, wickets: 9 }).lofts > lastPair.lofts)
})

test('an established opener places and times the same deliveries better than a tailender', () => {
  const total = (slot) => {
    let runs = 0,
      error = 0
    for (let seed = 1; seed <= 500; seed++) {
      const delivery = makeDelivery({ seed, difficulty: 'pro' })
      const attempt = chooseShot({ delivery, slot, faced: 10, left: 42, limit: 120 })
      error += Math.abs(attempt.timing)
      runs += resolveShot({ delivery, ...attempt }).runs
    }
    return { runs, error }
  }
  const opener = total(0)
  const tailender = total(10)
  assert.ok(opener.runs > tailender.runs && opener.error < tailender.error)
})

test('CPU plays for a winning single or a necessary six, even with nine wickets down', () => {
  const delivery = makeDelivery(stock)
  const wide = makeDelivery({ ...stock, line: 1 })
  for (let seed = 1; seed <= 100; seed++) {
    const pick = (need, left, ball = delivery) =>
      chooseShot({
        delivery: ball,
        seed,
        slot: 10,
        wickets: 9,
        faced: 0,
        left,
        requiredRate: (6 * need) / left,
      })
    const single = pick(1, 1)
    assert.notEqual(single.type, 'defend')
    assert.equal(single.loft, false)
    assert.equal(pick(1, 1, wide).timing, null)
    assert.equal(pick(6, 1).loft, true)
    assert.equal(pick(11, 2).loft, true)
    assert.notEqual(pick(4, 1).type, 'defend')
    assert.deepEqual(pick(7, 4), pick(7, 4))
  }
})

test('a full ball rewards the aligned cover or on-drive, with no step in power across middle stump', () => {
  for (const hand of [1, -1]) {
    const drive = (line, aim, loft = false) =>
      resolveShot({
        delivery: makeDelivery({ ...stock, hand, line: hand * line }),
        timing: 0,
        aim: hand * aim,
        loft,
        fielders: [],
      })
    for (const side of [1, -1]) {
      const aligned = drive(side * 0.44, side * 0.77)
      const dragged = drive(side * 0.44, -side * 0.77)
      assert.ok(aligned.quality > 0.98 && aligned.speed > dragged.speed * 1.25)
      assert.equal(aligned.boundary, 'Four')
      assert.notEqual(drive(side * 0.44, -side * 1.1, true).boundary, 'Six')
    }
    near(drive(-0.001, 0.85, true).quality, drive(0.001, 0.85, true).quality, 0.001)
  }
})

test('a back-foot cut needs width and a pull needs room to turn through the leg side', () => {
  for (const hand of [1, -1]) {
    const swing = (line, type, aim) =>
      resolveShot({
        delivery: makeDelivery({ ...stock, hand, length: 0, line: line * hand }),
        timing: 0,
        aim: aim * hand,
        type,
        loft: true,
        fielders: [],
      })
    const cut = swing(0.42, 'cut', 1.2)
    const pull = swing(0, 'pull', -1.2)
    assert.equal(cut.boundary, 'Six')
    assert.equal(pull.boundary, 'Six')
    assert.ok(cut.speed > swing(0, 'cut', 1.2).speed * 1.2)
    assert.ok(pull.speed > swing(0.45, 'pull', -1.2).speed * 1.2)
    assert.ok(cut.speed > swing(0.42, 'drive', 1.2).speed)
    assert.ok(hand * cut.aim > 1 && hand * pull.aim < -1)
  }
})

test('at full stretch even perfectly timed cuts and pulls lose enough power to land inside the rope', () => {
  for (const hand of [1, -1]) {
    for (const [type, line, aim] of [
      ['cut', 0.97, 1.24],
      ['pull', -0.84, -1.25],
    ]) {
      for (let seed = 1; seed <= 24; seed++) {
        const delivery = makeDelivery({ ...stock, seed, speed: 160, hand, line: hand * line, length: 0 })
        const hit = resolveShot({ delivery, type, timing: 0, aim: aim * hand, loft: true, fielders: [] })
        assert.equal(hit.timingLabel, 'Perfect')
        assert.ok(hit.hit && hit.legal && hit.landedAt > 0)
        assert.notEqual(hit.boundary, 'Six')
      }
    }
  }
})

test('the toe digs out a yorker on a lower trajectory than a full ball', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const drive = (length) => {
      const delivery = makeDelivery({ ...stock, seed, length, speed: 160 })
      return resolveShot({ delivery, timing: 0, loft: true, fielders: [] })
    }
    const full = drive(5.5)
    const yorker = drive(8.5)
    assert.equal(full.boundary, 'Six')
    assert.notEqual(yorker.boundary, 'Six')
    assert.equal(yorker.timingLabel, full.timingLabel)
    assert.ok(yorker.speed < full.speed * 0.8)
    assert.ok(yorker.at(0.3).y < full.at(0.3).y * 0.65)
  }
})
