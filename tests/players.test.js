import test from 'node:test'
import assert from 'node:assert/strict'
import { Line3, Vector3 } from 'three'
import { createPlayer } from '../src/players.js'
import { makeDelivery } from '../src/sim.js'

test('the ball leaves the bowling hand at the start of the simulated flight', () => {
  const bowler = createPlayer({ role: 'bowler' })
  bowler.root.position.set(0.8, 0, -8.95)
  bowler.root.rotation.y = Math.PI
  bowler.pose('bowl', 0.72, { runPhase: 0 })
  const start = makeDelivery().at(0)
  const hand = bowler.hand.getWorldPosition(new Vector3())
  assert.ok(hand.distanceTo(start) < 1e-8)
})

test('the delivery stride joins onto the run at both ends without a pose jump', () => {
  const bowler = createPlayer({ role: 'bowler' })
  for (const t of [0, 1]) {
    const runPhase = (t - 0.72) * 0.81 * 2.36
    bowler.pose('run', runPhase)
    bowler.root.updateMatrixWorld()
    const running = bowler.root.children.map((node) => node.matrix.clone())
    bowler.pose('bowl', t, { runPhase })
    bowler.root.updateMatrixWorld()
    bowler.root.children.forEach(({ matrix }, i) => {
      matrix.elements.forEach((x, j) => assert.ok(Math.abs(x - running[i].elements[j]) < 1e-8))
    })
  }
})

test('right-handed bat reaches the ball at contact across a range of lines and lengths', () => {
  const player = createPlayer({ role: 'batter' })
  player.root.position.set(-0.32, 0, 9.3)
  const blade = new Line3(),
    nearest = new Vector3()
  let count = 0
  for (let seed = 0; seed < 3000; seed++) {
    const { contact, suggestedType, wide } = makeDelivery({ seed })
    if (wide) continue
    const ball = new Vector3().copy(contact)
    player.pose('shot', 0.45, {
      contact: ball.clone().sub(player.root.position),
      type: suggestedType,
      loft: seed % 2 === 0,
      aim: ((seed % 6) - 3) * 0.52,
    })
    player.batBase.getWorldPosition(blade.start)
    player.batTip.getWorldPosition(blade.end)
    blade.closestPointToPoint(ball, true, nearest)
    assert.ok(ball.distanceTo(nearest) <= 0.036, 'bat missed seed ' + seed)
    count++
  }
  assert.ok(count > 2500)
})

test('all animated sections have finite transforms at both detail levels', () => {
  for (const [role, detail] of [
    ['batter', 'high'],
    ['keeper', 'low'],
    ['keeper', 'high'],
    ['bowler', 'high'],
    ['fielder', 'low'],
    ['umpire', 'high'],
  ]) {
    const player = createPlayer({ role, detail })
    player.root.traverse((node) => {
      if (!node.isMesh) return
      for (const attribute of Object.values(node.geometry.attributes)) {
        assert.ok(attribute.array.every(Number.isFinite), node.name + ' contains invalid geometry')
      }
    })
    for (const action of [
      'stance',
      'shot',
      'run',
      'bowl',
      'idle',
      'ready',
      'catch',
      'throw',
      'appeal',
      'celebrate',
      'out',
    ]) {
      for (let frame = 0; frame <= 50; frame++) {
        player.pose(action, frame / 50, { height: -0.414 })
        player.root.updateMatrixWorld()
        player.root.traverse(({ matrixWorld }) => {
          assert.ok(matrixWorld.elements.every(Number.isFinite))
        })
      }
    }
  }
})

test('umpire signals distinguish boundaries, extras, and a raised finger', () => {
  const umpire = createPlayer({ role: 'umpire', detail: 'low' })
  const [left, right] = umpire.root.children.filter((m) => m.name === 'hand')
  const finger = umpire.root.getObjectByName('raised finger')
  umpire.pose('dismiss', 0.4)
  assert.ok(finger.visible && right.position.y > 1.8)
  umpire.pose('six', 0.4)
  assert.ok(!finger.visible && left.position.y > 2 && right.position.y > 2)
  umpire.pose('wide', 0.4)
  assert.ok(right.position.x > 0.8 && left.position.x < -0.8)
  umpire.pose('noBall', 0.4)
  assert.ok(right.position.x > 0.8 && left.position.y < 1)
  umpire.pose('four', 0.4)
  assert.ok(right.position.x > 0.5)
  umpire.pose('four', 0.65)
  assert.ok(right.position.x < -0.2)
  umpire.pose('legBye', 0.4)
  const knee = umpire.root.children.filter((m) => m.name === 'shin')[1].position
  assert.ok(knee.y > 0.8 && knee.distanceTo(right.position) < 0.1)
  umpire.pose('idle', 1)
  assert.ok(!finger.visible && right.position.y < 1.2)
})

test('milestone salute lifts the bat above the helmet and holds it', () => {
  const player = createPlayer({ role: 'batter' })
  for (const t of [0.4, 0.6, 1]) {
    player.pose('salute', t)
    assert.ok(player.batTip.getWorldPosition(new Vector3()).y > 2.25)
  }
})

test('spin uses a shorter run-up and later bowling arm, with the same release point as pace', () => {
  const player = createPlayer({ role: 'bowler' })
  const shoe = player.root.getObjectByName('shoe')
  player.pose('run', -0.5)
  const step = Math.abs(shoe.position.z)
  player.pose('run', -0.5, { spin: true })
  assert.ok(Math.abs(shoe.position.z) < step * 0.6)
  player.pose('bowl', 0.625)
  const pace = player.hand.position.clone()
  player.pose('bowl', 0.625, { spin: true })
  assert.ok(player.hand.position.distanceTo(pace) > 0.1)
  for (const spin of [false, true]) {
    player.pose('bowl', 0.72, { spin })
    assert.ok(player.hand.position.distanceTo(new Vector3(0.25, 2.18, -0.25)) < 1e-8)
    for (const t of [0, 1]) {
      const runPhase = (t - 0.72) * 0.81 * 2.36
      player.pose('run', runPhase, { spin })
      const wrist = player.hand.position.clone()
      player.pose('bowl', t, { spin, runPhase })
      assert.ok(wrist.distanceTo(player.hand.position) < 1e-8)
    }
  }
})

test('grounding the bat puts the toe just above the turf beyond the leading foot', () => {
  for (const detail of ['high', 'low']) {
    const runner = createPlayer({ role: 'batter', detail })
    const toe = new Vector3()
    for (let i = 0; i <= 12; i++) {
      runner.pose('run', i / 12, { groundBat: 1 })
      runner.batTip.getWorldPosition(toe)
      assert.ok(toe.y >= 0 && toe.y < 0.024)
      assert.ok(toe.z < -1.25)
    }
  }
})

test('a pickup, slide or dive locates the ball in the hands before an overarm or underarm return', () => {
  const player = createPlayer({ role: 'fielder', detail: 'low' })
  for (const fieldAction of ['pickup', 'slide', 'dive']) {
    for (const throwHeight of [0.86, 1.76]) {
      const opts = { fieldAction, height: 0.036 - 0.45, throwHeight }
      player.pose('catch', 0.6, opts)
      assert.ok(player.hand.position.distanceTo(new Vector3(0, 0.036, -0.63)) < 1e-8)
      const head = player.root.getObjectByName('head')
      if (fieldAction === 'dive') assert.ok(head.position.y < 0.44)
      if (fieldAction === 'slide') assert.ok(player.root.getObjectByName('shoe').position.x < -0.55)
      player.pose('catch', 0.7, opts)
      const gathered = player.hand.position.clone()
      player.pose('throw', 0, opts)
      assert.ok(player.hand.position.distanceTo(gathered) < 1e-8)
      player.pose('throw', 0.61, opts)
      assert.ok(player.hand.position.distanceTo(new Vector3(0.2, throwHeight, -0.57)) < 1e-8)
    }
  }
})

test('keeper rises for a chest-high take and the umpire signals byes with one open hand', () => {
  const keeper = createPlayer({ role: 'keeper' })
  keeper.pose('ready')
  const head = keeper.root.getObjectByName('head')
  const ready = head.position.y
  keeper.pose('catch', 0.6, { height: 1.21 - 0.45 })
  assert.ok(head.position.y > ready + 0.2)
  assert.ok(Math.abs(keeper.hand.position.y - 1.21) < 1e-8)
  const umpire = createPlayer({ role: 'umpire' })
  umpire.pose('dismiss', 0.8)
  umpire.pose('bye', 0.8)
  assert.equal(umpire.root.getObjectByName('raised finger').visible, false)
  assert.ok(umpire.root.getObjectByName('open fingers').scale.y === 1)
  assert.ok(umpire.hand.position.y > 2)
  assert.ok(umpire.root.getObjectByName('hand').position.y < 1)
})

test('bat edges clear both shin pads on troublesome leg-side and low deliveries', () => {
  const batter = createPlayer({ role: 'batter' })
  const pads = batter.root.children.filter((m) => m.name === 'shin')
  const bat = batter.batTip.parent
  for (const seed of [39, 166, 399]) {
    const d = makeDelivery({ seed })
    const contact = { x: d.contact.x + 0.32, y: d.contact.y, z: -0.65 }
    for (const type of [d.suggestedType, 'defend']) {
      for (const t of [0.405, 0.41, 0.415, 0.42, 0.465, 0.47]) {
        batter.pose('shot', t, { contact, type, aim: ((seed % 7) - 3) * 0.52, loft: !!(seed % 2) })
        batter.root.updateMatrixWorld()
        for (const pad of pads) {
          const transform = pad.matrixWorld.clone().invert().multiply(bat.matrixWorld)
          let inside = 0
          // Elliptical capsule in pad space. Allow one edge sample to graze
          // the outer padding, but never the blade's centreline.
          for (let k = 0; k < 16; k++)
            for (const x of [-0.05, 0, 0.05]) {
              const q = new Vector3(x, -0.73 + 0.036 * k, 0).applyMatrix4(transform)
              const cap = Math.max(0, -q.y - 0.027, q.y - 0.38)
              if ((q.x / 0.099) ** 2 + ((q.z - 0.029) / 0.114) ** 2 + (cap / 0.053) ** 2 < 1)
                inside += x === 0 ? 2 : 1
            }
          assert.ok(inside < 2, 'blade through pad on seed ' + seed + ' at ' + t)
        }
      }
    }
  }
})
