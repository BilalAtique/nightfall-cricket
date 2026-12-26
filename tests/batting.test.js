import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Scene, Triangle, Vector3 } from 'three'
import { battingPose, battingStep } from '../src/batting.js'
import { cameraFor } from '../src/cameras.js'
import { createBatPath } from '../src/bat-path.js'
import { createPlayer } from '../src/players.js'
import { chooseShot, makeDelivery, resolveShot, stepOut } from '../src/sim.js'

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
function battingView(player, g, u, angle) {
  const time = g.d.contactTime + u
  const ball = new Vector3().copy(u < 0 ? g.d.at(time) : g.r.at(u))
  const state = {
    ...g,
    time,
    angle,
    replay: !!angle,
    technique: !!angle,
    batting: true,
    prefs: { camera: 'helmet' },
    r: u < 0 && !angle ? null : g.r,
  }
  sample(player, state, u)
  const camera = new PerspectiveCamera(40, 16 / 9, 0.045, 290)
  const target = new Vector3()
  camera.fov = cameraFor(
    state,
    u,
    ball,
    false,
    camera.position,
    target,
    player.root.getObjectByName('head'),
    player.batTip.parent,
  )
  camera.lookAt(target)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return { camera, ball }
}

test('Helmet keeps the approaching ball above the timing meter and follows the drive off the bat', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    for (const [seed, type, length, line, aim, timing] of [
      [19, 'drive', 6.3, 0, 0, 0],
      [413, 'cut', 2.5, 0, 1.36, 0.104],
      [435, 'drive', 8.53, 0.18, 0.2304, -0.104],
    ]) {
      const d = makeDelivery({ seed, hand, style: 'pace', speed: 135, length, line: line * hand })
      const shot = { type, aim: aim * hand, timing }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit)
      let last
      for (let ms = -100; ms <= 104; ms += 2) {
        const { camera, ball } = battingView(player, { d, shot, r }, ms / 1000)
        if (last) assert.ok(last.angleTo(camera.quaternion) < 0.09, type + ' camera jumped at ' + ms)
        last = camera.quaternion
        if (ms > 0 && (r.edge || type === 'cut')) continue
        const v = ball.project(camera)
        assert.ok(
          v.z < 1 && v.z > -1 && Math.abs(v.x) < 0.68 && Math.abs(v.y) < 0.72,
          type + ' outside clear area at ' + ms + ' ms',
        )
      }
    }
  }
})

test('Grip shows both gloves through a pull and Blade leaves room above the replay bar', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.set(hand, 1, 1)
    const d = makeDelivery({ seed: 22, hand, style: 'slower' })
    const shot = chooseShot({ delivery: d, seed: 22 })
    const r = resolveShot({ delivery: d, ...shot })
    assert.equal(shot.type, 'pull')
    const arms = player.root.children.filter((o) => o.name === 'forearm' || o.name === 'sleeve')
    const gloves = player.root.children.filter((o) => o.name === 'hand')
    assert.equal(gloves.length, 2)
    assert.equal(arms.length, 4)
    for (const ms of [0, 35, 50, 62, 80, 100, 140]) {
      const { camera } = battingView(player, { d, shot, r }, ms / 1000, 'grip')
      player.root.updateMatrixWorld()
      for (const glove of gloves) {
        const centre = glove.getWorldPosition(new Vector3())
        const direction = centre.clone().sub(camera.position)
        const ray = new Raycaster(
          camera.position,
          direction.clone().normalize(),
          camera.near,
          direction.length() - 0.065,
        )
        assert.equal(ray.intersectObjects(arms).length, 0, 'forearm covered the glove at ' + ms)
        assert.ok(Math.abs(centre.project(camera).y) < 0.45)
      }
    }
    const ball = makeDelivery({ seed: 19, style: 'pace', speed: 140, line: 0, length: 6.3, hand })
    const drive = { type: 'drive', aim: 0, timing: 0 }
    const state = { d: ball, shot: drive, r: resolveShot({ delivery: ball, ...drive }) }
    for (const ms of [-28, -16, -8, 0, 8, 16]) {
      const view = battingView(player, state, ms / 1000, 'blade')
      const centre = view.ball.project(view.camera)
      assert.ok(centre.y > -0.57 && Math.abs(centre.x) < 0.88, 'ball masked at ' + ms)
    }
  }
})

test('a late nick leaves a curved trace through the downswing even on a paused replay', () => {
  const scene = new Scene()
  const draw = createBatPath(scene)
  const points = scene.children[0].geometry.attributes.position
  const player = createPlayer({ role: 'batter' })
  const d = makeDelivery({ seed: 1010, style: 'spin', hand: -1 })
  player.root.scale.x = -1
  const shot = chooseShot({ delivery: d, seed: 1010 })
  const r = resolveShot({ delivery: d, ...shot })
  assert.ok(r.edge && shot.timing > 0.14)
  const g = { d, shot, r, technique: true, path: true }
  for (const u of [0, 0.009, -0.00047, 0]) {
    draw(g, player, u)
    const tip = new Vector3().fromBufferAttribute(points, points.count - 1)
    assert.ok(tip.distanceTo(sample(player, g, u)) < 1e-6)
    for (let j = 5; j < points.count; j += 3) {
      const a = new Vector3().fromBufferAttribute(points, j - 3)
      const b = new Vector3().fromBufferAttribute(points, j)
      assert.ok(a.distanceTo(b) < 0.32, 'trace jumps from pickup to contact')
    }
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

test('the wrists meet the glove heels and both hands stay on the handle throughout the stroke', () => {
  const heels = [new Vector3(-0.055, 0.021, -0.036), new Vector3(-0.041, 0.011, 0.049)]
  for (const hand of [1, -1])
    for (const detail of ['high', 'low']) {
      const player = createPlayer({ role: 'batter', hand, detail })
      player.root.scale.set(hand * 0.98, 0.98, 0.98)
      const bat = player.batTip.parent
      const parts = (name) => player.root.children.filter((m) => m.name === name)
      const gloves = parts('hand')
      const forearms = parts('forearm')
      function check(holding = true) {
        for (let i = 0; i < 2; i++) {
          const wrist = forearms[i].localToWorld(new Vector3(0, 0.348, 0))
          const heel = gloves[i].localToWorld(heels[i].clone())
          assert.ok(wrist.distanceTo(heel) < 1e-6, 'wrist must land at the heel of the glove')
          if (!holding) continue
          const centre = bat.worldToLocal(gloves[i].getWorldPosition(new Vector3()))
          assert.ok(centre.distanceTo(new Vector3(0, i ? -0.054 : 0.054, 0)) < 1e-6, 'hand slid off its grip')
          // Sample the forearm up to the wrist wrap against the finite shaft.
          for (let y = 0.02; y <= 0.32; y += 0.02) {
            const p = bat.worldToLocal(forearms[i].localToWorld(new Vector3(0, y, 0)))
            const distance = Math.hypot(p.x, p.z, Math.max(0, Math.abs(p.y) - 0.148))
            assert.ok(distance > 0.05, 'forearm crosses the handle')
          }
        }
      }
      for (const t of [0, 0.43, 0.62, 0.72, 1]) {
        player.pose('walkIn', t)
        check(t >= 0.72)
      }
      for (const [type, x, y, aim] of [
        ['drive', 0.32, 0.45, 0],
        ['drive', -0.086, 1.004, 0.769],
        ['drive', -0.165, 0.596, -0.01],
        ['defend', 0.31, 0.23, 0],
        ['sweep', 0.31, 0.51, -1.34],
        ['pull', 0.21, 1.04, -1.27],
        ['cut', 0.75, 1.02, 1.3],
        ['cut', -0.06, 1.1, 1.3],
        ['drive', 0, 1.59, -1.36],
      ]) {
        for (const action of ['shot', 'recover']) {
          for (let n = 0; n <= 40; n++) {
            player.pose(action, n / 40, { type, aim, contact: { x, y, z: -0.65 } })
            check()
          }
        }
      }
    }
})

test('guard taps lift the toe between beats and settle on the same frame in replay', () => {
  const d = makeDelivery({ seed: 7 })
  const player = createPlayer({ role: 'batter' })
  const toe = (phase, u, clock) => {
    const p = battingPose({ d, phase, guardStart: 5.48 }, u, player.root.scale, clock)
    player.pose(p.action, p.t, p.opts)
    return player.batTip.getWorldPosition(new Vector3())
  }
  player.pose('walkIn', 1)
  const grounded = player.batTip.getWorldPosition(new Vector3())
  const first = toe('setup', -2, 5.48)
  assert.ok(first.distanceTo(grounded) < 1e-6)
  const raised = toe('setup', -2, 5.81)
  assert.ok(first.y < 0.025 && raised.y > first.y + 0.04 && raised.y < 0.18)
  assert.ok(first.distanceTo(toe('setup', -2, 6.14)) < 1e-6)
  assert.ok(toe('active', -0.97, 14.3).distanceTo(toe('flight', -0.97, 0.8)) < 1e-6)
})

test('a straight drive presents a vertical blade and extends the front arm beyond the pad', () => {
  for (const hand of [-1, 1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    player.pose('shot', 0.45, { type: 'drive', aim: 0, contact: { x: 0.32, y: 0.45, z: -0.65 } })
    const top = player.root.getObjectByName('hand').getWorldPosition(new Vector3())
    const toe = player.batTip.getWorldPosition(new Vector3())
    const elbow = player.root.getObjectByName('forearm').getWorldPosition(new Vector3())
    const boot = player.root.getObjectByName('shoe').getWorldPosition(new Vector3())
    assert.ok(Math.abs(top.z - toe.z) < 0.04, 'handle trails the toe at contact')
    assert.ok(top.z < boot.z, 'contact should be in front of the boot')
    assert.ok(elbow.y > top.y + 0.16 && elbow.z < top.z, 'lead elbow must stay high and forward')
  }
})

test('the drive keeps the wrists behind the handle and sends the hitting point down the pitch', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const arms = player.root.children.filter((node) => node.name === 'forearm')
    const gloves = player.root.children.filter((node) => node.name === 'hand')
    const palms = [new Vector3(60, -24, 5), new Vector3(46, -14, -18)]
    const bat = player.batTip.parent
    for (const scale of [0.961, 1.039]) {
      player.root.scale.set(hand * scale, scale, scale)
      for (const length of [5.5, 6.55, 8.55]) {
        const d = makeDelivery({ seed: 19, hand, speed: 140, style: 'pace', length, line: 0 })
        const shot = { type: 'drive', aim: 0, timing: 0 }
        const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
        assert.ok(g.r.hit && !g.r.edge)
        sample(player, g, 0)
        // Track the same point on the willow, even when a yorker meets the toe.
        const point = bat.worldToLocal(new Vector3().copy(d.contact))
        point.z = -0.017
        const line = bat.localToWorld(point.clone()).x
        for (let ms = -130; ms <= 34; ms += 2) {
          sample(player, g, ms / 1000)
          for (let i = 0; i < 2; i++) {
            const axis = new Vector3(0, 1, 0)
              .applyQuaternion(arms[i].quaternion)
              .applyQuaternion(gloves[i].quaternion.clone().invert())
            const bend = (axis.angleTo(palms[i]) * 180) / Math.PI
            assert.ok(bend < (i ? 66 : 55), 'wrist ' + i + ' bent ' + bend + ' degrees at ' + ms)
          }
          const drift = Math.abs(bat.localToWorld(point.clone()).x - line)
          if (ms >= -20) assert.ok(drift < 0.22, 'bat cut across the incoming ball')
          if (ms > 0) assert.ok(drift < 0.05, 'blade turned out of line too soon')
        }
      }
    }
  }
})

test('the lead forearm clears the ribs when loading drives and cuts outside off stump', () => {
  const player = createPlayer({ role: 'batter' })
  player.root.scale.setScalar(0.961)
  const arm = player.root.getObjectByName('forearm')
  const torso = player.root.getObjectByName('jersey & pelvis')
  const skin = arm.geometry.attributes.position
  const point = new Vector3()
  for (const [type, length, aim] of [
    ['drive', 5.5, 0],
    ['cut', 2.6, 1.3],
    ['cut', 1.25, 1.2],
  ]) {
    for (const line of [0.42, 0.55, 0.7]) {
      const d = makeDelivery({ seed: 19, hand: 1, speed: 140, style: 'pace', length, line })
      const shot = { type, aim, timing: 0 }
      const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
      for (let ms = -100; ms <= -24; ms += 2) {
        sample(player, g, ms / 1000)
        player.root.updateMatrixWorld()
        const toBody = torso.matrixWorld.clone().invert().multiply(arm.matrixWorld)
        for (let i = 0; i < skin.count; i++) {
          const { x, y, z } = point.fromBufferAttribute(skin, i).applyMatrix4(toBody)
          // Inside the jersey's narrowest section between waist and sternum.
          if (y > 0.12 && y < 0.37)
            assert.ok(Math.hypot(x / 0.165, z / 0.106) > 1, type + ' arm inside shirt at ' + ms)
        }
      }
    }
  }
})

test('the straight downswing clears the back pad before reaching a full ball', () => {
  const player = createPlayer({ role: 'batter' })
  const bat = player.batTip.parent
  const pad = player.root.children.filter((node) => node.name === 'shin')[1]
  const vertices = pad.geometry.attributes.position
  const point = new Vector3()
  player.root.scale.setScalar(1.039)
  const d = makeDelivery({ seed: 19, hand: 1, speed: 140, style: 'pace', length: 7.47, line: -0.012 })
  const shot = { type: 'drive', aim: 1.27, timing: -0.073 }
  const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
  for (let ms = -36; ms <= -8; ms++) {
    sample(player, g, ms / 1000)
    pad.updateWorldMatrix(true, false)
    const toBat = bat.matrixWorld.clone().invert().multiply(pad.matrixWorld)
    for (let i = 0; i < vertices.count; i++) {
      const { x, y, z } = point.fromBufferAttribute(vertices, i).applyMatrix4(toBat)
      if (y < -0.73 || y > -0.19) continue
      assert.ok(Math.abs(x) > 0.054 || Math.abs(z - 0.002) > 0.019, 'blade hit back pad at ' + ms)
    }
  }
})

function lowestPoint(mesh) {
  const vertices = mesh.geometry.attributes.position
  const point = new Vector3()
  let low = Infinity
  mesh.updateWorldMatrix(true, false)
  for (let i = 0; i < vertices.count; i++) {
    low = Math.min(low, point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).y)
  }
  return low
}

test('a yorker meets a grounded blade with the hands and lead elbow in front of the pad', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const top = player.root.getObjectByName('hand')
    const front = player.root.getObjectByName('shoe')
    const elbow = player.root.getObjectByName('forearm')
    const bat = player.batTip.parent
    for (const scale of [0.961, 1.039]) {
      player.root.scale.set(hand * scale, scale, scale)
      for (const line of [-0.18, 0, 0.36]) {
        const d = makeDelivery({ seed: 19, hand, speed: 140, style: 'pace', line: line * hand, length: 8.55 })
        for (const type of ['drive', 'defend']) {
          const shot = { timing: 0, type }
          const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
          assert.ok(g.r.hit)
          sample(player, g, 0)
          const ball = bat.worldToLocal(new Vector3().copy(d.contact))
          const face = new Vector3(0, 0, -1).applyQuaternion(bat.quaternion)
          assert.ok(Math.abs(ball.x) < 1e-7 && Math.abs((-ball.z - 0.017) * scale - 0.036) < 1e-7)
          assert.ok(ball.y >= -0.718 && ball.y < -0.66, 'the yorker must meet the lower blade')
          assert.ok(face.y < (type === 'defend' ? -0.03 : 0.015), 'face opens under the ball')
          assert.ok(top.position.z < front.position.z, 'hands trail the front foot')
          assert.ok(elbow.position.y > top.position.y + 0.14 && elbow.position.z < top.position.z)
          assert.ok(lowestPoint(bat) < 0.012, 'toe floats above the yorker')
          for (let ms = -15; ms <= 15; ms++) {
            sample(player, g, ms / 1000)
            assert.ok(lowestPoint(bat) >= 0, 'an edge of the toe dug into the pitch at ' + ms + ' ms')
          }
        }
      }
    }
  }
})

test('both gloves keep their purchase from pickup to the return to guard', () => {
  const player = createPlayer({ role: 'batter' })
  const bat = player.batTip.parent
  const gloves = player.root.children.filter((node) => node.name === 'hand')
  for (const [type, x, y, aim, loft] of [
    ['drive', 0.32, 0.45, 0, false],
    ['drive', 0.36, 0.38, 0.14, true],
    ['drive', 0.24, 0.079, -0.28, false],
    ['pull', 0.21, 1.04, -1.27, false],
    ['defend', 0.31, 0.23, 0, false],
    ['sweep', 0.31, 0.51, -1.34, false],
    ['cut', 0.75, 1.02, 1.3, false],
    ['pull', 0.25, 1.68, -1.37, false],
  ]) {
    // A fixed distance between hand centres alone misses two fists
    // turning in opposite directions. Measure each in handle coordinates.
    const bounds = gloves.map(() => [Infinity, -Infinity])
    for (const action of ['shot', 'recover']) {
      for (let i = 0; i <= 200; i++) {
        player.pose(action, i / 200, { type, contact: { x, y, z: -0.65 }, aim, loft })
        const inverse = bat.quaternion.clone().invert()
        gloves.forEach((glove, j) => {
          const facing = new Vector3(0, 0, 1).applyQuaternion(glove.quaternion).applyQuaternion(inverse)
          const yaw = Math.atan2(facing.x, facing.z)
          bounds[j][0] = Math.min(bounds[j][0], yaw)
          bounds[j][1] = Math.max(bounds[j][1], yaw)
        })
      }
    }
    for (const [min, max] of bounds) {
      assert.ok(max - min < Math.PI / 7.5, type + ' glove rotated over 24 degrees against the handle')
    }
  }
})

test('the top hand follows the forearm as the drive turns over', () => {
  const player = createPlayer({ role: 'batter' })
  const arm = player.root.getObjectByName('forearm')
  const hand = player.root.getObjectByName('hand')
  // From the wrist mount to the middle knuckles in the top glove's frame.
  const palm = new Vector3(0.06, -0.024, 0.005)
  for (const loft of [false, true]) {
    const contact = { x: loft ? 0.36 : 0.32, y: loft ? 0.38 : 0.45, z: -0.65 }
    for (let i = 90; i <= 200; i++) {
      player.pose('shot', i / 200, { type: 'drive', contact, aim: loft ? 0.14 : 0, loft })
      const axis = new Vector3(0, 1, 0)
        .applyQuaternion(arm.quaternion)
        .applyQuaternion(hand.quaternion.clone().invert())
      assert.ok(axis.angleTo(palm) < Math.PI / 3, 'top wrist folds past 60 degrees at phase ' + i / 200)
    }
  }
})

function ballClearance(mesh, local, scale) {
  const { index, attributes } = mesh.geometry
  const tri = new Triangle()
  const point = new Vector3()
  let gap = Infinity
  for (let i = 0; i < index.count; i += 3) {
    tri.a.fromBufferAttribute(attributes.position, index.getX(i))
    tri.b.fromBufferAttribute(attributes.position, index.getX(i + 1))
    tri.c.fromBufferAttribute(attributes.position, index.getX(i + 2))
    if (tri.getArea() < 1e-12) continue
    tri.closestPointToPoint(local, point)
    gap = Math.min(gap, point.distanceTo(local))
  }
  return gap * scale - 0.036
}

test('edges brush the rim and travel behind the wicket without passing through the bat', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const bat = player.batTip.parent
    const scale = hand === 1 ? 0.961 : 1.039
    player.root.scale.set(hand * scale, scale, scale)
    for (const [seed, type, style, length, line, aim, timing] of [
      [435, 'drive', 'pace', 8.53, 0.18, 0.2304, -0.104],
      [163, 'cut', 'pace', 0.75, 0, 1.36, 0.084],
      [1001, 'defend', 'slower', 5.5, 0, 0, -0.154],
      [419, 'sweep', 'spin', 8.53, 0, -1.21, -0.104],
      [502, 'pull', 'slower', 0.75, -0.21, -1.19, -0.113],
    ]) {
      const d = makeDelivery({
        seed,
        hand,
        style,
        length,
        line: line * hand,
        speed: style === 'spin' ? 83 : 135,
      })
      const shot = { type, aim: aim * hand, timing }
      const r = resolveShot({
        delivery: d,
        ...shot,
        simVersion: type === 'defend' || type === 'pull' ? 1 : 2,
      })
      assert.ok(r.edge && r.at(0.01).z > d.contact.z)
      const g = { d, shot, r }
      const impact = sample(player, g, 0)
      const ball = bat.worldToLocal(new Vector3().copy(d.contact))
      assert.ok(Math.abs(ball.x) > 0.08 && ball.y < -0.18, 'edge met the middle or handle')
      if (type === 'drive' || type === 'defend') assert.equal(Math.sign(ball.x), Math.sign(hand * r.aim))
      assert.ok(Math.abs(ballClearance(bat, ball, scale)) < 0.00001)
      for (const ms of [-5, -2, -1, -0.1, 0.1, 1, 2, 5, 10, 20, 30]) {
        const u = ms / 1000
        const toe = sample(player, g, u)
        const local = bat.worldToLocal(new Vector3().copy(u < 0 ? d.at(d.contactTime + u) : r.at(u)))
        assert.ok(ballClearance(bat, local, scale) > 0, type + ' clipped at ' + ms + ' ms')
        if (u < 0) assert.ok(toe.distanceTo(sample(player, { d, shot, pending: r }, u)) < 1e-7)
      }
      assert.ok(impact.distanceTo(sample(player, g, 0)) < 1e-7)
    }
  }
})

test('the face follows the timed shot and lets the ball separate on both sides of impact', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.set(hand * 1.039, 1.039, 1.039)
    const bat = player.batTip.parent
    for (const [type, length, line, aim, timing] of [
      ['drive', 8.55, 0.36, -0.32, -0.054],
      ['drive', 5.5, -0.63, 0.5, 0.048],
      ['defend', 5.5, -0.47, -0.82, 0],
    ]) {
      const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length, line: line * hand })
      const shot = { timing, type, aim: hand * aim }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit && !r.edge)
      const g = { d, shot, r }
      const impact = sample(player, g, 0)
      const face = new Vector3(0, 0, -1).applyQuaternion(bat.quaternion)
      assert.ok(face.x * hand * r.aim > 0, 'the blade turned against the exit direction')
      const contact = bat.worldToLocal(new Vector3().copy(d.contact))
      assert.ok(Math.abs((-contact.z - 0.017) * player.root.scale.z - 0.036) < 1e-7)
      assert.ok(impact.distanceTo(sample(player, { d, shot, pending: r }, 0)) < 1e-7)
      for (let ms = -10; ms <= 35; ms++) {
        if (!ms) continue
        const u = ms / 1000
        sample(player, g, u)
        const ball = bat.worldToLocal(new Vector3().copy(u < 0 ? d.at(d.contactTime + u) : r.at(u)))
        // Distance to the blade's front and sides, including a ball moving off the toe.
        const gap = Math.hypot(
          Math.max(0, Math.abs(ball.x) - 0.054),
          Math.max(0, -ball.y - 0.736),
          Math.max(0, -ball.z - 0.017),
        )
        assert.ok(gap * player.root.scale.z >= 0.036, type + ' overtook the ball at ' + ms + ' ms')
      }
    }
  }
})

test('a forward block takes pace off the blade before contact', () => {
  const player = createPlayer({ role: 'batter' })
  const d = makeDelivery({ seed: 7 })
  d.contact = { x: 0, y: 0.23, z: 8.65 }
  const speed = (type) => {
    const g = { d, shot: { timing: 0, type }, r: { hit: true } }
    let last = sample(player, g, -0.145)
    let peak = 0,
      contact = 0
    for (let ms = -144; ms <= 0; ms++) {
      const tip = sample(player, g, ms / 1000)
      contact = tip.distanceTo(last) * 1000
      peak = Math.max(peak, contact)
      last = tip
    }
    return { peak, contact }
  }
  const block = speed('defend'),
    drive = speed('drive')
  assert.ok(block.peak < drive.peak * 0.8, 'block winds up like a drive')
  assert.ok(block.contact < block.peak * 0.6, 'bat should slow into the block')
})

test('the double tap settles into a small waggle while the head stays quiet', () => {
  const d = makeDelivery({ seed: 7 })
  const g = { d, phase: 'setup', guardStart: 7 }
  const player = createPlayer({ role: 'batter' })
  const head = player.root.getObjectByName('head')
  const heights = [],
    eyes = []
  for (let frame = 0; frame <= 335; frame++) {
    const s = battingPose(g, -2, player.root.scale, 7 + frame / 100)
    player.pose(s.action, s.t, s.opts)
    heights.push(player.batTip.getWorldPosition(new Vector3()).y)
    eyes.push(head.position.y)
  }
  const span = (values) => Math.max(...values) - Math.min(...values)
  const hang = heights.slice(108, 273)
  assert.ok(span(hang) > 0.035 && span(hang) < 0.105, 'avoid a frozen or exaggerated bat between taps')
  assert.ok(Math.min(...hang) > 0.07 && Math.max(...hang) < 0.18)
  assert.ok(span(eyes) < 0.022)
  assert.ok(Math.abs(heights[0] - heights.at(-1)) < 1e-7)
})

test('pace and slow spin settle on delivery time by the first replay frame', () => {
  for (const [style, speed] of [
    ['pace', 160],
    ['spin', 65],
  ]) {
    const d = makeDelivery({ seed: 7, style, speed })
    const player = createPlayer({ role: 'batter' })
    const at = (u, clock) => {
      const s = battingPose({ d, phase: 'active' }, u, player.root.scale, clock)
      player.pose(s.action, s.t, s.opts)
      return player.root.children.map((part) => part.position.clone())
    }
    for (const u of [-d.contactTime, -0.97, -0.76, -0.46, -0.21]) {
      const live = at(u, 6.04),
        replay = at(u, 11.32)
      live.forEach((v, i) =>
        assert.ok(v.distanceTo(replay[i]) < 1e-8, 'clock leaked into ' + style + ' at ' + u),
      )
    }
  }
})

test('pickup and shot selection inherit the motion of the blade and both wrists', () => {
  const pace = makeDelivery({ seed: 7, style: 'pace', speed: 153, hand: 1 })
  const spin = makeDelivery({ seed: 7, style: 'spin', speed: 71, hand: -1 })
  const dt = 0.00001
  for (const d of [pace, spin, stepOut(spin)]) {
    const player = createPlayer({ role: 'batter', hand: d.hand })
    player.root.scale.x = d.hand
    const hands = player.root.children.filter((part) => part.name === 'hand')
    const joints = [player.batTip, ...hands]
    const start = d.advance ? -0.25 : -0.285
    for (const timing of [null, -0.23, -0.085, 0, 0.025, 0.071]) {
      const g = { d, shot: { type: 'drive', timing }, r: { hit: timing != null && Math.abs(timing) < 0.1 } }
      const frame = (u) => {
        sample(player, g, u)
        return joints.map((part) => part.getWorldPosition(new Vector3()))
      }
      const cue = timing == null ? -0.145 : Math.max(start, timing - 0.145)
      for (const time of [start, cue]) {
        const before = frame(time - dt),
          at = frame(time),
          after = frame(time + dt)
        for (let i = 0; i < joints.length; i++) {
          const incoming = at[i].clone().sub(before[i])
          const outgoing = after[i].clone().sub(at[i])
          assert.ok(
            incoming.distanceTo(outgoing) / dt < 0.06,
            'velocity step at ' + time + ' for ' + d.style + ' joint ' + i,
          )
        }
      }
    }
  }
})

test('a late attacking stroke shortens the backlift without moving contact or anticipating the tap', () => {
  const player = createPlayer({ role: 'batter' })
  const d = makeDelivery({ seed: 7, speed: 142 })
  d.contact = { x: 0, y: 0.45, z: 8.65 }
  const shot = (timing, type = 'drive') => ({ d, shot: { timing, type }, r: { hit: true } })
  const onTime = shot(0),
    late = shot(0.1)
  const cue = late.shot.timing - 0.145
  assert.ok(sample(player, { d }, cue).distanceTo(sample(player, late, cue)) < 1e-8)
  let height = 0,
    speed = 0,
    last = sample(player, late, cue)
  for (let n = -44; n <= 0; n++) {
    const toe = sample(player, late, n / 1000)
    height = Math.max(height, toe.y)
    speed = Math.max(speed, toe.distanceTo(last) * 1000)
    last = toe
  }
  assert.ok(height < 1.4, 'late swing still takes a full backlift')
  assert.ok(speed < 85, 'late swing accelerates through the full stroke')
  for (const type of ['drive', 'sweep', 'pull', 'cut', 'defend']) {
    assert.ok(sample(player, shot(0, type), 0).distanceTo(sample(player, shot(0.1, type), 0)) < 1e-8)
  }
  // A missed shot has its full swing time after the ball passes.
  const miss = { ...late, r: { hit: false } }
  assert.ok(sample(player, miss, 0.03).y > 1.5)
  const stand = sample(player, onTime, -0.091)
  assert.ok(stand.y > 1.5, 'time to lift the bat on a normal drive')
})

test('automatic playback shows the last part of a late shot without slowing the input window', () => {
  const dt = 1 / 60,
    rate = 0.4
  const g = { shot: { timing: 0.143 }, pending: { hit: true } }
  assert.equal(battingStep(g, -0.01, dt, rate), dt * rate)
  assert.equal(battingStep(g, 0, dt, rate), dt * rate)
  assert.equal(battingStep({ ...g, shot: null }, -0.001, dt, rate), dt * rate)
  assert.equal(battingStep({ ...g, pending: { hit: false } }, -0.001, dt, rate), dt * rate)
  assert.equal(battingStep({ ...g, rate: 0.25, replay: true }, -0.001, dt, 0.25), dt * 0.25)
  const step = battingStep(g, -0.002, dt, rate)
  assert.ok(step > 0 && step < 0.002 / 7)
  const replay = { shot: g.shot, r: g.pending, replay: true }
  const cross = battingStep(replay, -0.004, dt, rate)
  assert.ok(cross > 0.002 && cross < 0.002 + step)
  assert.equal(battingStep({ ...g, shot: { timing: 0 } }, -0.002, dt, rate), dt * rate)
})

test('the ball leaves the striking face on cuts, pulls and sweeps', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.set(hand * 0.961, 0.961, 0.961)
    const bat = player.batTip.parent
    for (const [type, length, line, aim] of [
      ['cut', 1.25, 0.52, 1.2],
      ['pull', 2.6, 0.15, -1.32],
      ['sweep', 7.6, 0.52, -1.2],
    ]) {
      const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length, line: line * hand })
      const shot = { type, aim: aim * hand, timing: 0.042 }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit && !r.edge)
      const g = { d, shot, r }
      sample(player, g, 0)
      const face = new Vector3(0, 0, -1).applyQuaternion(bat.quaternion)
      assert.ok(face.x * aim > 0, type + ' presents the wrong side of the bat')
      const ball = bat.worldToLocal(new Vector3().copy(d.contact))
      assert.ok(Math.abs(ball.x) < 1e-7 && Math.abs((-ball.z - 0.017) * player.root.scale.z - 0.036) < 1e-7)
      for (let ms = 1; ms <= 20; ms++) {
        sample(player, g, ms / 1000)
        const local = bat.worldToLocal(new Vector3().copy(r.at(ms / 1000)))
        const gap = Math.hypot(
          Math.max(0, Math.abs(local.x) - 0.054),
          Math.max(0, -local.y - 0.736),
          Math.max(0, -local.z - 0.017),
        )
        assert.ok(gap * player.root.scale.z >= 0.036, type + ' catches the departing ball')
      }
    }
  }
})

test('Auto reaches the widest lines and clears the ball when aimed across the stroke', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const bat = player.batTip.parent
    for (const [seed, style, type] of [
      [860034548, 'swing', 'pull'],
      [644083350, 'pace', 'cut'],
      [1, 'spin', 'sweep'],
    ]) {
      const d = makeDelivery({ seed, hand, style })
      assert.equal(d.suggestedType, type)
      for (const aim of [-2, -1.25, -0.65, 0, 0.65, 1.25, 2]) {
        const shot = { type: d.suggestedType, aim: aim * hand, timing: 0, loft: false }
        const r = resolveShot({ delivery: d, ...shot })
        assert.ok(r.hit && !r.edge)
        for (const ms of [0, -5, -2, -1, 0.1, 1, 2, 5, 10, 16, 24]) {
          const u = ms / 1000
          sample(player, { d, shot, r }, u)
          const ball = bat.worldToLocal(new Vector3().copy(ms < 0 ? d.at(d.contactTime + u) : r.at(u)))
          const gap = ballClearance(bat, ball, 1)
          assert.ok(
            ms ? gap > 0 : Math.abs(gap) < 0.00001,
            `${type} hand ${hand} aim ${aim} at ${ms} ms, clearance ${gap}`,
          )
        }
      }
    }
  }
})

test('the lead forearm stays outside the helmet when guiding a leg-side bouncer to point', () => {
  const player = createPlayer({ role: 'batter' })
  const arm = player.root.getObjectByName('forearm')
  const head = player.root.getObjectByName('head')
  const d = makeDelivery({ seed: 860034548, style: 'swing', hand: 1 })
  const shot = { type: d.suggestedType, aim: 2, timing: 0 }
  const r = resolveShot({ delivery: d, ...shot })
  assert.ok(r.hit && !r.edge && shot.type === 'pull')
  const vertex = new Vector3()
  for (let ms = -25; ms <= 20; ms++) {
    sample(player, { d, shot, r }, ms / 1000)
    const center = head.getWorldPosition(new Vector3())
    arm.updateWorldMatrix(true, false)
    const positions = arm.geometry.attributes.position
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(arm.matrixWorld)
      assert.ok(vertex.distanceTo(center) > 0.14, 'forearm inside helmet at ' + ms + ' ms')
    }
  }
})

test('a climbing cut stays on the face and clears the rebound on either side of point', () => {
  for (const seed of [613, 1716, 2813, 9718, 17457, 97662]) {
    const hand = seed % 2 ? 1 : -1
    const scale = [0.961, 1, 1.039][seed % 3]
    const player = createPlayer({ role: 'batter', hand, detail: 'high' })
    player.root.scale.set(hand * scale, scale, scale)
    const bat = player.batTip.parent
    const d = makeDelivery({ seed, hand, style: seed % 5 === 2 ? 'slower' : 'pace' })
    const shot = chooseShot({ delivery: d, seed })
    const r = resolveShot({ delivery: d, ...shot })
    assert.ok(r.hit && !r.edge && shot.type === 'cut' && d.contact.y > 1.3 * scale)
    for (const ms of [-5, -2, -1, 0, 0.1, 0.5, 1, 2, 4, 6, 10, 16, 25, 35]) {
      const u = ms / 1000
      sample(player, { d, shot, r }, u)
      const ball = bat.worldToLocal(new Vector3().copy(ms < 0 ? d.at(d.contactTime + u) : r.at(u)))
      const gap = ballClearance(bat, ball, scale)
      assert.ok(ms ? gap > 0 : Math.abs(gap) < 0.00001, 'cut ' + seed + ' at ' + ms + ' ms, clearance ' + gap)
    }
  }
})

test('late cuts, checked pulls and fine sweeps let the ball travel behind square', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const bat = player.batTip.parent
    player.root.scale.x = hand
    for (const [seed, type, length, line, aim, timing] of [
      [413, 'cut', 2.5, 0, 1.36, 0.104],
      [457, 'pull', 3.5, 0.38, -1.19, -0.104],
      [479, 'sweep', 8.53, 0.55, -1.21, -0.104],
    ]) {
      const spin = type === 'sweep'
      const d = makeDelivery({
        seed,
        hand,
        style: spin ? 'spin' : 'pace',
        speed: spin ? 83 : 135,
        length,
        line: line * hand,
      })
      const shot = { type, aim: aim * hand, timing }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit && !r.edge && r.at(0.01).z > d.contact.z)
      for (const ms of [-3, -1, 0, 0.1, 1, 4, 8, 12, 16, 25, 40]) {
        const u = ms / 1000
        sample(player, { d, shot, r }, u)
        const ball = bat.worldToLocal(new Vector3().copy(ms < 0 ? d.at(d.contactTime + u) : r.at(u)))
        const gap = ballClearance(bat, ball, 1)
        assert.ok(ms ? gap > 0 : Math.abs(gap) < 0.00001, type + ' clearance at ' + ms + ' ms was ' + gap)
      }
    }
  }
})

test('a late cross-bat miss lets the rising ball past the raised handle', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const bat = player.batTip.parent
    const gloves = player.root.children.filter((part) => part.name === 'hand')
    assert.equal(gloves.length, 2)
    for (const [seed, type, length, aim, timing, scale, style, line] of [
      [1028, 'cut', 1.52, 1.36, 0.142, 1.039, 'slower', 0.18],
      [1152, 'pull', 2.5, -1.19, 0.144, 0.961, 'slower', 0.18],
      [1036, 'cut', 0.5, 1.36, 0.144, 0.961, 'pace', 0.21],
    ]) {
      player.root.scale.set(hand * scale, scale, scale)
      const d = makeDelivery({ seed, hand, style, speed: 135, length, line: line * hand })
      const shot = { type, aim: aim * hand, timing }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(!r.hit && !r.pad)
      for (let ms = 15; ms <= 50; ms++) {
        sample(player, { d, shot, r }, ms / 1000)
        for (const part of [bat, ...gloves]) {
          const local = part.worldToLocal(new Vector3().copy(r.at(ms / 1000)))
          assert.ok(ballClearance(part, local, scale) > 0, part.name + ' nicked a miss at ' + ms + ' ms')
        }
      }
    }
  }
})

test('the sweep pivot stays planted and the pads and willow clear the pitch on low spin', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand, detail: 'high' })
    const rear = player.root.children.filter((m) => m.name === 'shoe')[1]
    const pad = player.root.children.filter((m) => m.name === 'shin')[1]
    const bat = player.batTip.parent
    for (const type of ['sweep', 'defend']) {
      const scale = type === 'sweep' ? 1.039 : 0.961
      player.root.scale.set(hand * scale, scale, scale)
      const line = type === 'sweep' ? 0.15 : 0.74
      const d = stepOut(
        makeDelivery({ seed: 19, hand, style: 'spin', speed: 82, length: 7.5, line: line * hand }),
      )
      const shot = { type, timing: 0.042, aim: type === 'sweep' ? -1.2 * hand : 0 }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit && !r.edge)
      const g = { d, shot, r }
      let pivot
      for (const ms of [-200, -70, -35, -12, -5, -3, 0, 5, 11, 30, 120, 240, 697]) {
        sample(player, g, ms / 1000)
        assert.ok(lowestPoint(bat) >= 0 && lowestPoint(pad) >= 0, type + ' below turf at ' + ms)
        if (type === 'sweep' && ms < 500) {
          const sole = rear.localToWorld(new Vector3(0, -0.083, -0.15)).setY(0)
          pivot ??= sole
          assert.ok(pivot.distanceTo(sole) < 0.001, 'rear foot slid during the sweep')
        }
        if (ms === 0 || ms === 5) {
          const ball = bat.worldToLocal(new Vector3().copy(r.at(ms / 1000)))
          const separation = (-ball.z - 0.017) * scale - 0.036
          assert.ok(ms === 0 ? Math.abs(separation) < 1e-6 : separation > 0)
        }
      }
    }
  }
})

test('a low sweep clears the leading knee on the way through', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const bat = player.batTip.parent
    const pad = player.root.getObjectByName('shin')
    const vertices = pad.geometry.attributes.position
    const point = new Vector3()
    const d = stepOut(
      makeDelivery({ seed: 19, hand, style: 'spin', speed: 82, length: 7.55, line: -0.35 * hand }),
    )
    const shot = { type: 'sweep', timing: 0, aim: -1.25 * hand }
    const r = resolveShot({ delivery: d, ...shot })
    assert.ok(r.hit)
    for (let ms = 0; ms <= 90; ms += 2) {
      sample(player, { d, shot, r }, ms / 1000)
      pad.updateWorldMatrix(true, false)
      const toBat = bat.matrixWorld.clone().invert().multiply(pad.matrixWorld)
      // Test the solid interior, leaving the bevel and shoulders out.
      for (let i = 0; i < vertices.count; i++) {
        const { x, y, z } = point.fromBufferAttribute(vertices, i).applyMatrix4(toBat)
        if (y < -0.18 && y > -0.715)
          assert.ok(Math.abs(x) >= 0.05 || Math.abs(z) >= 0.012, 'blade hit the pad at ' + ms)
      }
    }
  }
})

test('a spin retreat lifts clear of the turf and lands on the stumping frame after a missed sweep', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const rear = player.root.children.filter((m) => m.name === 'shoe')[1]
    const d = stepOut(
      makeDelivery({ seed: hand === 1 ? 1 : 5, hand, style: 'spin', speed: 82, length: 5.5, line: 0 }),
    )
    const shot = { type: 'sweep', timing: 0.23, aim: -1.27 * hand }
    const r = resolveShot({ delivery: d, ...shot })
    assert.equal(r.wicket, 'Stumped')
    const g = { d, shot, r }
    sample(player, g, r.stumping.recover + 0.053)
    assert.ok(lowestPoint(rear) > 0.045, 'boot dragging through the first skip')
    sample(player, g, r.stumping.grounded)
    const planted = rear.getWorldPosition(new Vector3())
    assert.ok(planted.z > 8.84 && Math.abs(lowestPoint(rear)) < 0.005)
    sample(player, g, r.stumping.grounded + 0.08)
    assert.ok(rear.getWorldPosition(new Vector3()).distanceTo(planted) < 1e-6)
  }
})

test('the follow-through eases into recovery without freezing or racing through the turn', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const d = makeDelivery({ seed: 19, hand, style: 'spin', speed: 83, length: 5.65, line: 0 })
    for (const [type, loft] of [
      ['drive', true],
      ['drive', false],
      ['sweep', false],
      ['defend', false],
    ]) {
      const shot = { type, loft, timing: 0, aim: type === 'sweep' ? -1.27 * hand : 0 }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit)
      const g = { d, shot, r }
      const phase = (ms) => battingPose(g, ms / 1000, player.root.scale, 0).t
      let prev = phase(0)
      for (let ms = 5; ms < 500; ms += 5) {
        const t = phase(ms)
        assert.ok(t > prev && t - prev < 0.009, type + ' stopped or surged at ' + ms)
        prev = t
      }
      assert.ok(1 - prev < 0.0002)
      const end = sample(player, g, 0.5)
      assert.ok(end.distanceTo(sample(player, g, 0.4999)) < 0.00001)
      assert.ok(end.distanceTo(sample(player, g, 0.5001)) < 0.00001)
    }
  }
})

test('Bat cam keeps the trail on a mistimed blade when stepping back through the finish', () => {
  const scene = new Scene()
  const draw = createBatPath(scene)
  const trail = scene.children[0]
  const vertices = trail.geometry.attributes.position
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length: 7.8, line: -0.48 * hand })
    for (const timing of [-0.224, 0.221]) {
      const shot = { type: 'drive', aim: -0.94 * hand, timing }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(!r.hit)
      const g = { technique: true, path: true, d, shot, r }
      const strike = timing < 0 ? -0.126 : 0.145
      const frames = []
      for (const u of [strike - 0.00058, strike + 0.0672, strike + 0.27]) {
        draw(g, player, u)
        assert.ok(trail.visible && trail.material.opacity > 0.8)
        const toe = new Vector3().fromBufferAttribute(vertices, vertices.count - 1)
        assert.ok(toe.distanceTo(sample(player, g, u)) < 1e-6, 'path drifted away from the toe')
        frames.push({ u, data: vertices.array.slice(), opacity: trail.material.opacity })
      }
      draw(g, player, strike + 0.37)
      assert.equal(trail.visible, false)
      for (const frame of frames.reverse()) {
        draw(g, player, frame.u)
        assert.equal(trail.material.opacity, frame.opacity)
        assert.deepEqual(vertices.array, frame.data)
      }
    }
  }
})

test('a shoulder finish carries the loft up and across, with the grounded drive still down the pitch', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length: 6.55, line: 0 })
    const bat = player.batTip.parent
    const finish = (loft) => {
      const shot = { type: 'drive', timing: 0, aim: 0, loft }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit)
      const toe = sample(player, { d, shot, r }, 0.38)
      return { toe, grip: bat.getWorldPosition(new Vector3()) }
    }
    const high = finish(true),
      flat = finish(false)
    assert.ok(high.toe.y > flat.toe.y + 0.27)
    assert.ok(high.toe.z > high.grip.z + 0.1)
    assert.ok(flat.toe.z < flat.grip.z - 0.2)
    assert.ok(hand * (high.toe.x - high.grip.x) < 0)
  }
})

test('after a miss the eyes follow the ball past the bat, even on a lofted swing', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const head = player.root.getObjectByName('head')
    const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length: 6.55, line: 0 })
    for (const timing of [-0.22, 0, 0.22]) {
      const shot = { type: 'drive', loft: true, timing, aim: 0 }
      const r = resolveShot({ delivery: d, ...shot })
      assert.equal(r.hit, timing === 0)
      sample(player, { d, shot, r }, 0.38)
      if (r.hit) assert.ok(head.rotation.x > 0.1)
      else assert.ok(head.rotation.x < -0.32)
    }
  }
})

test('the striker unwinds into guard without skipping or lifting the blade a second time', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const [front, rear] = player.root.children.filter((m) => m.name === 'shoe')
    const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length: 6.55, line: 0 })
    for (const loft of [false, true]) {
      const shot = { type: 'drive', timing: 0, aim: 0, loft }
      const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
      let previous = sample(player, g, 0.5)
      const start = front.getWorldPosition(new Vector3())
      sample(player, g, 1.22)
      const home = rear.getWorldPosition(new Vector3())
      for (let ms = 510; ms <= 1220; ms += 10) {
        const toe = sample(player, g, ms / 1000)
        assert.ok(lowestPoint(rear) < 0.04 && lowestPoint(front) < 0.08, 'skipped during a quiet recovery')
        if (ms < 720) assert.ok(front.getWorldPosition(new Vector3()).distanceTo(start) < 1e-6)
        if (ms > 740) assert.ok(rear.getWorldPosition(new Vector3()).distanceTo(home) < 1e-6)
        assert.ok(toe.distanceTo(previous) < 0.095)
        if (ms > 760) assert.ok(toe.y < previous.y + 0.0001, 'bat lifted during the descent at ' + ms)
        previous = toe
      }
    }
  }
})

test('a fine sweep turns the face with the shaft and clears the ball behind square', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const bat = player.batTip.parent
    for (const seed of [290, 748, 1543]) {
      const scale = [0.961, 1, 1.039][seed % 3]
      player.root.scale.set(hand * scale, scale, scale)
      const d = makeDelivery({ seed, hand, style: 'spin' })
      const shot = chooseShot({ delivery: d, seed })
      const r = resolveShot({ delivery: d, ...shot })
      assert.equal(shot.type, 'sweep')
      assert.ok(r.hit && !r.edge)
      const g = { d, shot, r }
      sample(player, g, 0)
      const ball = bat.worldToLocal(new Vector3().copy(d.contact))
      assert.ok(Math.abs(ball.x) < 1e-6 && Math.abs((-ball.z - 0.017) * scale - 0.036) < 1e-6)
      if (seed !== 1543) {
        assert.ok(hand * r.aim < -Math.PI / 2)
        for (let ms = 1; ms <= 12; ms++) {
          sample(player, g, ms / 1000)
          bat.worldToLocal(ball.copy(r.at(ms / 1000)))
          assert.ok((-ball.z - 0.017) * scale > 0.036, 'sweep overtook the ball at ' + ms + ' ms')
        }
      }
    }
  }
})

test('the bottom glove stays on the handle as a dismissed batter lets go with the top hand', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    const bat = player.batTip.parent
    const arms = player.root.children.filter((m) => m.name === 'forearm')
    const gloves = player.root.children.filter((m) => m.name === 'hand')
    const heels = [new Vector3(-0.055, 0.021, -0.036), new Vector3(-0.041, 0.011, 0.049)]
    const d = makeDelivery({ seed: 19, hand, style: 'pace', speed: 140, length: 6.55, line: 0 })
    for (const timing of [-0.225, 0.22]) {
      const shot = { type: 'drive', aim: 0, timing }
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.wicket && !r.hit)
      let previous
      for (let ms = 0; ms <= 360; ms += 4) {
        sample(player, { d, shot, r }, r.duration + 0.16 + ms / 1000)
        const grip = bat.worldToLocal(gloves[1].getWorldPosition(new Vector3()))
        assert.ok(Math.hypot(grip.x, grip.z) < 1e-6)
        for (let i = 0; i < 2; i++) {
          const wrist = arms[i].localToWorld(new Vector3(0, 0.348, 0))
          const heel = gloves[i].localToWorld(heels[i].clone())
          assert.ok(heel.distanceTo(wrist) < 1e-6)
          if (previous) assert.ok(previous[i].distanceTo(arms[i].position) < 0.035)
        }
        previous = arms.map((m) => m.position.clone())
      }
    }
  }
})

test('releasing the top hand, taking a run and slowing down keep both cuffs attached', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', detail: hand === 1 ? 'high' : 'low', hand })
    player.root.scale.x = hand
    const bat = player.batTip.parent
    const gloves = player.root.children.filter((m) => m.name === 'hand')
    const forearms = player.root.children.filter((m) => m.name === 'forearm')
    const heels = [new Vector3(-0.055, 0.021, -0.036), new Vector3(-0.041, 0.011, 0.049)]
    const d = makeDelivery({ seed: 19, hand, speed: 140, style: 'pace', line: 0, length: 2.22 })
    const shot = { type: 'pull', timing: 0, aim: -1.22 * hand }
    const g = { d, shot, r: resolveShot({ delivery: d, ...shot }) }
    const finish = battingPose(g, 0.31, player.root.scale, 0)
    for (const motion of ['striker', 'partner', 'stop']) {
      let previous
      for (let i = 0; i <= 100; i++) {
        const t = i / 100
        const blend = t * t * (3 - 2 * t)
        if (motion === 'stop') {
          const from = { action: 'run', t: 6.28, opts: { groundBat: 1 - blend } }
          player.pose('idle', t, { from, blend })
        } else {
          const from = motion === 'striker' ? finish : { action: 'idle', t }
          player.pose('run', motion === 'striker' ? t * 0.31 : 0.38 + t * 0.55, { from, blend })
        }
        const grip = bat.worldToLocal(gloves[1].getWorldPosition(new Vector3()))
        assert.ok(Math.hypot(grip.x, grip.z) < 1e-6, motion + ' lost the handle')
        if (motion === 'striker') {
          for (let n = 0; n <= 16; n++) {
            const point = bat.worldToLocal(forearms[0].localToWorld(new Vector3(0, n * 0.02, 0)))
            const gap = Math.hypot(point.x, point.z, Math.max(0, Math.abs(point.y) - 0.139))
            assert.ok(gap > 0.05, 'the free arm crossed the handle')
          }
        }
        for (const [j, glove] of gloves.entries()) {
          const wrist = forearms[j].localToWorld(new Vector3(0, 0.348, 0))
          assert.ok(wrist.distanceTo(glove.localToWorld(heels[j].clone())) < 1e-6, motion + ' lost a cuff')
          if (previous) assert.ok(previous[j].angleTo(glove.quaternion) < 0.16, motion + ' glove flipped')
        }
        previous = gloves.map((m) => m.quaternion.clone())
      }
    }
  }
})

test('a high drive turns down into the running carry on one continuous arc', () => {
  const d = makeDelivery({ seed: 424, hand: -1 })
  const shot = chooseShot({ delivery: d })
  const r = resolveShot({ delivery: d, ...shot })
  assert.ok(r.hit && r.attempts > 0)
  const player = createPlayer({ role: 'batter', hand: -1 })
  player.root.scale.set(-1.039, 1.039, 1.039)
  const from = battingPose({ d, shot, r }, r.runStart, player.root.scale, 0)
  const bat = player.batTip.parent
  let previous
  for (let ms = 0; ms <= 210; ms += 2) {
    const t = ms / 210
    const phase = 6.28 * r.runProgress(r.runStart + ms / 1000)
    player.pose('run', phase, { from, blend: t * t * (3 - 2 * t) })
    if (previous) assert.ok(previous.angleTo(bat.quaternion) < 0.06, 'blade flipped at ' + ms)
    previous = bat.quaternion.clone()
  }
})

test('the loading frame prepares an empty trail and bat samples leave elbow buffers untouched', () => {
  const scene = new Scene()
  const draw = createBatPath(scene)
  const ribbon = scene.children[0]
  const player = createPlayer({ role: 'batter' })
  const sleeve = player.root.getObjectByName('sleeve').geometry.attributes.position
  const version = sleeve.version
  const g = { d: makeDelivery({ seed: 3 }), shot: { type: 'drive', timing: 0 }, r: { hit: true } }
  draw.prepare()
  draw(g, player, -1)
  assert.ok(ribbon.visible && ribbon.geometry.drawRange.count === 0)
  draw(g, player, -0.9)
  assert.ok(!ribbon.visible)
  const review = { ...g, technique: true, path: true }
  draw(review, player, 0)
  assert.ok(ribbon.visible && ribbon.material.forceSinglePass)
  assert.equal(ribbon.geometry.drawRange.count, ribbon.geometry.index.count)
  assert.equal(sleeve.version, version)
  const tip = new Vector3().fromBufferAttribute(
    ribbon.geometry.attributes.position,
    ribbon.geometry.attributes.position.count - 1,
  )
  assert.ok(tip.distanceTo(sample(player, review, 0)) < 1e-6)
  assert.equal(sleeve.version, version + 1)
})

test('high drives and blocks present the face once, including wide reaches and a late block', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    const bat = player.batTip.parent
    for (const seed of [2852, 377, 1693, 617, 9291, 11361, 12696, 15298]) {
      const scale = [0.961, 1, 1.039][seed % 3]
      player.root.scale.set(hand * scale, scale, scale)
      const style = [2852, 377, 617].includes(seed) ? 'slower' : 'pace'
      const d = makeDelivery({ seed, hand, style })
      const shot = chooseShot({ delivery: d, seed })
      const r = resolveShot({ delivery: d, ...shot })
      assert.ok(r.hit && !r.edge && ['drive', 'defend'].includes(shot.type))
      const g = { d, shot, r }
      const times = [-4, -2, -1, 0, 0.1, 1, 2, 4, 8, 12, 20, 36, 46]
      const live = times.map((ms) => {
        const u = ms / 1000
        const tip = sample(player, u < 0 ? { d, shot, pending: r } : g, u)
        const ball = bat.worldToLocal(new Vector3().copy(u < 0 ? d.at(d.contactTime + u) : r.at(u)))
        const gap = ballClearance(bat, ball, scale)
        assert.ok(ms ? gap > 0 : Math.abs(gap) < 1e-6, 'seed ' + seed + ' at ' + ms + ' ms, gap ' + gap)
        if (!ms) assert.ok(ball.z < -0.05 && Math.abs(ball.x) < 1e-6)
        return tip
      })
      for (let i = times.length - 1; i >= 0; i--) {
        const tip = sample(player, { ...g, replay: true, technique: true }, times[i] / 1000)
        assert.ok(tip.distanceTo(live[i]) < 1e-7)
      }
    }
  }
})
