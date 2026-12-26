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

import { formation } from '../src/controls.js'
import { stance, bats } from '../src/lineup.js'
import { stepOut, attackSpin } from '../src/sim.js'

test('changing ends switches the off side and outswing but preserves stock leg spin', () => {
  const m = game(5)
  for (const [hand, runs] of [
    [1, 1],
    [-1, 1],
  ]) {
    assert.equal(stance(m), hand)
    const swing = makeDelivery({ ...bowlingParams(m, 10, 'swing', 121, true) })
    assert.equal(swing.label, 'Outswing')
    assert.equal(Math.sign(swing.swing), hand)
    assert.equal(bowlingParams(m, 8, 'spin', 31, true).direction, 1)
    for (const kind of ['balanced', 'deep', 'attack']) {
      const f = formation(kind, [], hand)
      assert.equal(Math.sign(f[3].x), hand)
      assert.ok(f[1].x > 0)
    }
    record(m, { runs })
  }
  assert.deepEqual(
    m.i.log.map((x) => x.hand),
    [1, -1],
  )
  assert.equal(stance(JSON.parse(JSON.stringify(m))), bats(1, 0))
})
test('charging changes the timing and the sweet spot, never the released ball', () => {
  for (const hand of [1, -1]) {
    const d = makeDelivery({ style: 'spin', hand, seed: 14, line: 0.14 * hand, length: 4.8 })
    const advanced = stepOut(d)
    assert.equal(stepOut(advanced), advanced)
    assert.ok(advanced.contactTime < d.contactTime)
    assert.ok(Math.abs(advanced.contact.z - d.contact.z + 1.18) < 0.0001)
    assert.deepEqual(advanced.at(d.wicketTime), d.wicket)
    const play = (delivery) => resolveShot({ delivery, timing: 0, loft: true, type: 'drive' })
    assert.ok(play(advanced).speed > play(d).speed)
    const pace = makeDelivery({ style: 'pace', hand })
    assert.equal(stepOut(pace), pace)
  }
})
test('the keeper must beat the recovering foot and can stump off a wide', () => {
  const sample = stepOut(makeDelivery({ seed: 0, style: 'spin' }))
  const safe = resolveShot({ delivery: sample, timing: null })
  const out = resolveShot({ delivery: sample, timing: 0.18 })
  assert.ok(safe.stumping.grounded <= safe.duration)
  assert.equal(safe.wicket, null)
  assert.ok(out.stumping.grounded > out.duration)
  assert.equal(out.wicket, 'Stumped')
  assert.equal(out.at(out.duration).z, 10.06)
  assert.equal(out.at(out.fieldTime).z, out.fieldPoint.z)
  for (const hand of [1, -1]) {
    const d = stepOut(makeDelivery({ style: 'spin', seed: 5, line: 0.9 * hand, hand }))
    const result = resolveShot({ delivery: d, timing: 0.2 })
    assert.equal(result.wicket, 'Stumped')
    assert.equal(result.extra, 'Wide')
    const m = game(5)
    assert.ok(selectBowler(m, 8))
    record(m, adjudicate(m, d, result))
    assert.deepEqual([m.i.wickets, m.i.balls, m.i.runs, m.i.extras, m.i.striker], [1, 0, 1, 1, 2])
    assert.equal(m.i.players[0].detail, 'st Azad b Imran')
    for (const protection of ['noBall', 'freeHit']) {
      const immune = resolveShot({ delivery: { ...d, [protection]: true }, timing: 0.2 })
      assert.equal(immune.wicket, null)
      assert.equal(immune.stumping, undefined)
    }
  }
})
test('CPU footwork responds to match pressure before choosing its stroke', () => {
  const m = game(5)
  const pressure = game(5)
  pressure.i.target = 72
  let normal = 0,
    urgent = 0
  for (let seed = 0; seed < 500; seed++) {
    const d = makeDelivery({ style: 'spin', seed })
    normal += Number(!!attackSpin(m, d).advance)
    urgent += Number(!!attackSpin(pressure, d).advance)
    assert.equal(
      attackSpin(m, d).advance,
      attackSpin(m, makeDelivery({ style: 'spin', seed, line: -0.96 })).advance,
    )
  }
  assert.ok(urgent > normal && normal > 0)
})

import { capture, highlights, loadClip } from '../src/highlights.js'
import { chooseShot } from '../src/sim.js'
import { changeEnds } from '../src/match.js'
test('a full saved match replays both innings exactly without changing the score', () => {
  const m = game(20)
  let keeperChecks = 0,
    handChanges = 0
  const original = []
  while (m.state !== 'final') {
    if (m.state === 'interval') changeEnds(m)
    const { batting, bowler } = current(m)
    const seed = m.i.log.length * 8237 + 15
    const input = { ...bowlingParams(m, bowler, cpuStyle(m, seed), seed), difficulty: 'club', seed }
    if (batting) input.history = m.i.log
    const raw = makeDelivery(input)
    const d = seed % 3 ? stepOut(raw) : raw
    const field = formation('auto', m.i.log, d.hand)
    field[0].z = d.keeperZ
    d.noBall = seed % 23 === 0
    d.freeHit = !!m.i.freeHit
    const shot = chooseShot({ delivery: d, fielders: field })
    let r = resolveShot({ delivery: d, ...shot, fielders: field })
    const calls = []
    if (r.callRuns) {
      calls.push([0, 0], [1, 0.393])
      r = r.callRuns(0).callRuns(1, 0.393)
    }
    adjudicate(m, d, r)
    const film = capture({ d, input, shot, field, calls, r }, m.i)
    assert.equal(film.params.history, undefined)
    record(m, r)
    m.i.log.at(-1).film = film
    if (r.wicket || r.boundary || film.close || m.state !== 'live') original.push({ d, r, field, bowler })
    if (r.stumping) keeperChecks++
    if (d.hand === -1) handChanges++
  }
  const saved = JSON.stringify(m)
  const restored = JSON.parse(saved)
  const clips = highlights(restored)
  assert.equal(clips.length, original.length)
  assert.ok(clips.length > 15 && handChanges > 10 && keeperChecks > 0)
  clips.forEach((clip, index) => {
    const state = loadClip(restored, clip)
    const { d, r, field, bowler } = original[index]
    assert.deepEqual(state.field, field)
    assert.equal(state.bowler, bowler)
    assert.deepEqual(state.d.contact, d.contact)
    assert.equal(state.r.wicket, r.wicket)
    assert.equal(state.r.duration, r.duration)
    for (const t of [0, r.fieldTime, r.duration * 0.774, r.duration]) {
      assert.deepEqual(state.r.at(t), r.at(t))
    }
  })
  assert.equal(JSON.stringify(restored), saved)
})

import { progression, stand, worm } from '../src/analysis.js'
test('run graph and current stand include extras without advancing the over', () => {
  const m = game(10)
  assert.ok(!/NaN|undefined/.test(worm(m, m.i)))
  record(m, { runs: 2 })
  record(m, { runs: 0, wicket: 'Bowled' })
  record(m, { runs: 1, extra: 'Wide', legal: false })
  record(m, { runs: 5, extra: 'No ball', batRuns: 4, legal: false })
  record(m, { runs: 1 })
  assert.deepEqual(
    progression(m.i).map((b) => [b.balls, b.runs]),
    [
      [0, 0],
      [1, 2],
      [2, 2],
      [2, 3],
      [2, 8],
      [3, 9],
    ],
  )
  assert.deepEqual(stand(m.i), { balls: 1, runs: 7 })
  assert.equal(progression(m.i)[2].wicket, 'Bowled')
  assert.ok(worm(m, m.i).includes('LHR 9'))
})

test('v1.1 highlights retain the original return and manual run-out when a new drive reaches the rope', () => {
  // Recorded against b62c34a. Without the old impact model there is no
  // fielder and replaying the saved run calls throws.
  const m = game(5)
  const film = {
    params: { seed: 8 },
    partner: 1,
    shot: { timing: 0, aim: 0.8, loft: false, type: 'drive' },
    calls: [
      [0, 0],
      [1, 0.36],
    ],
    field: [
      [0, 14.643546716739657],
      [1.35, -6.6],
      [3.9, 15.3],
      [25, 6],
      [23, -9],
      [12, -21],
      [-13, -20],
      [-26, 9],
      [-46, -34],
      [-24, -56],
      [26, 52],
    ],
  }
  m.i.log.push({ film, ball: 0, id: 0, bowler: 10, wicket: 'Run out', runs: 0 })
  const { r, d, field } = loadClip(m, highlights(m)[0])
  assert.equal(r.outcome, 'Run out')
  assert.equal(r.runs, 0)
  assert.ok(Math.abs(r.duration - 2.8269695511593502) < 1e-8)
  assert.ok(Math.abs(r.runMargin + 0.09551726644458025) < 1e-8)
  assert.ok(Math.abs(r.fieldPoint.x - 20.98723890107428) < 1e-8)
  const live = resolveShot({ delivery: d, fielders: field, ...film.shot })
  assert.equal(live.boundary, 'Four')
  const saved = capture({ input: film.params, shot: film.shot, field, d, r: live }, m.i)
  assert.ok(saved.simVersion >= 2)
  m.i.log[0] = { ...m.i.log[0], film: saved, wicket: null, boundary: 'Four', runs: 4 }
  const replay = loadClip(m, highlights(m)[0]).r
  assert.equal(replay.boundary, 'Four')
  assert.equal(replay.duration, live.duration)
})

test('a saved chase stops the runners on the winning single or no-ball', () => {
  for (const noBall of [false, true]) {
    const m = start({ mode: 'chase', home: 0, away: 1, overs: 1, difficulty: 'club' })
    record(m, { runs: 4, boundary: 'Four' })
    record(m, { runs: 4, boundary: 'Four' })
    assert.equal(current(m).need, 1)
    const input = { seed: 2, hand: stance(m), history: m.i.log }
    const d = makeDelivery(input)
    d.noBall = noBall
    const field = formation('auto', m.i.log, d.hand)
    field[0].z = d.keeperZ
    const shot = { timing: 0, type: 'drive', aim: 0 }
    const r = resolveShot({ delivery: d, fielders: field, ...shot })
    assert.equal(r.runningRuns, 2)
    adjudicate(m, d, r)
    const film = capture({ d, shot, field, input, r }, m.i)
    record(m, r)
    m.i.log.at(-1).film = film
    const saved = JSON.stringify(m)
    const restored = JSON.parse(saved)
    const replay = loadClip(restored, highlights(restored)[0])
    assert.equal(replay.r.runningRuns, noBall ? 0 : 1)
    assert.equal(replay.r.outcome, r.outcome)
    assert.equal(replay.r.runs, 1)
    assert.equal(replay.r.batRuns, r.batRuns)
    assert.equal(stance(replay.lineup), 1)
    assert.equal(stance(restored), noBall ? 1 : -1)
    for (const fraction of [1, 0.4, 0, 0.8, 1]) {
      const time = fraction * r.duration
      assert.equal(replay.r.runProgress(time), r.runProgress(time))
    }
    assert.equal(JSON.stringify(restored), saved)
  }
})
