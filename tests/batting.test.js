import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { battingPose } from '../src/batting.js'
import { createBatPath } from '../src/bat-path.js'
import { createPlayer } from '../src/players.js'
import { makeDelivery, stepOut } from '../src/sim.js'

function sample(player, g, u) {
  const pose = battingPose(g, u, player.root.scale, 84.35)
  player.root.position.set(-0.32 * g.d.hand, 0, pose.z)
  player.pose(pose.action, pose.t, pose.opts)
  return player.batTip.getWorldPosition(new Vector3())
}

for (const hand of [1, -1]) {
  test(
    'no discontinuity from taking guard to stepping out, committing to a stroke and recovering, hand ' + hand,
    () => {
      const player = createPlayer({ role: 'batter', hand })
      player.root.scale.set(hand * 0.978, 0.978, 0.978)
      const spin = makeDelivery({ seed: 7, style: 'spin', length: 5.8, line: -0.04 * hand, hand })
      for (const d of [spin, stepOut(spin)]) {
        for (const timing of [-0.11, 0, 0.088]) {
          const shot = { timing, loft: true, aim: -1.07 * hand, type: 'sweep' }
          const g = { d, shot, r: { hit: true } }
          const cue = timing - 0.145
          for (const u of [d.advance ? -0.78 : -0.635, d.advance ? -0.25 : -0.285, cue, 0, 0.5, 1.22]) {
            const a = sample(player, g, u - 1e-7)
            const b = sample(player, g, u + 1e-7)
            assert.ok(a.distanceTo(b) < 0.0001, 'toe jump at ' + u + ' for ' + timing)
          }
          const pre = sample(player, { d }, cue)
          const press = sample(player, { d, shot, pending: g.r }, cue)
          assert.ok(pre.distanceTo(press) < 1e-6)
          for (const u of [-0.26, -0.14, -0.07, -0.025, 0, 0.1]) {
            const live = sample(player, { d, shot: u < cue ? null : shot, pending: g.r }, u)
            const replay = sample(player, g, u)
            assert.ok(live.distanceTo(replay) < 1e-6)
          }
          sample(player, g, 0)
          const center = player.batTip.parent.worldToLocal(new Vector3().copy(d.contact))
          assert.ok(Math.abs((center.z + 0.017) * player.root.scale.z + 0.036) < 0.001)
        }
      }
    },
  )
}
test('a mistimed shot passes the ball, a leave lowers the blade and both join a stumping retreat', () => {
  const d = stepOut(makeDelivery({ seed: 23, style: 'spin' }))
  const player = createPlayer({ role: 'batter' })
  for (const timing of [null, -0.52, 0.22]) {
    const recover = timing === null ? 0.126 : 0.317
    const g = { d, shot: { timing, type: 'drive' }, r: { stumping: { recover } } }
    const pose = battingPose(g, 0, player.root.scale, 0)
    assert.ok(timing < 0 ? pose.t > 0.45 : pose.t < 0.45)
    const before = sample(player, g, recover - 1e-7)
    const after = sample(player, g, recover + 1e-7)
    assert.ok(before.distanceTo(after) < 0.0001)
    assert.equal(battingPose(g, recover + 0.53, player.root.scale, 0).z, 9.3)
  }
})
test('Bat cam traces the rendered toe and scrubs identically in both directions', () => {
  const scene = new Scene()
  const draw = createBatPath(scene)
  const ribbon = scene.children[0]
  const player = createPlayer({ role: 'batter' })
  const g = {
    technique: true,
    path: true,
    d: makeDelivery({ seed: 3 }),
    shot: { type: 'drive', timing: 0 },
    r: { hit: true },
  }
  draw(g, player, 0)
  const position = ribbon.geometry.attributes.position
  const original = position.array.slice()
  const end = new Vector3().fromBufferAttribute(position, position.count - 1)
  assert.ok(end.distanceTo(sample(player, g, 0)) < 1e-6)
  draw(g, player, 0.093)
  assert.notDeepEqual(position.array, original)
  draw(g, player, 0)
  assert.deepEqual(position.array, original)
  draw({ ...g, path: false }, player, 0)
  assert.equal(ribbon.visible, false)
})

test('leaving the crease starts at the actual follow-through, even when seeking backwards', () => {
  const player = createPlayer({ role: 'batter' })
  const g = { d: makeDelivery({ seed: 7 }), shot: { type: 'drive', aim: 0.48, timing: 0 }, r: { hit: true } }
  const from = battingPose(g, 0.29, player.root.scale, 0)
  const toe = () => player.batTip.getWorldPosition(new Vector3())
  player.pose(from.action, from.t, from.opts)
  const batting = toe()
  player.pose('run', 0.08)
  const running = toe()
  player.pose('run', 0.08, { from, blend: 0.5 })
  const midway = toe()
  player.pose('run', 0.08, { from, blend: 0 })
  assert.ok(toe().distanceTo(batting) < 1e-6)
  player.pose('run', 0.08, { from, blend: 1 })
  assert.ok(toe().distanceTo(running) < 1e-6)
  player.pose('run', 0.08, { from, blend: 0.5 })
  assert.ok(toe().distanceTo(midway) < 1e-6)
})
