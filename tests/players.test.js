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
    ['bowler', 'high'],
    ['fielder', 'low'],
  ]) {
    const player = createPlayer({ role, detail })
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
