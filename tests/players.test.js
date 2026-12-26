import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Triangle, Vector3 } from 'three'
import { createPlayer, walkInOffset } from '../src/players.js'
import { defaultField, makeDelivery, resolveShot, stepOut } from '../src/sim.js'
import { World } from '../src/world.js'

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

for (const hand of [1, -1]) {
  test(`the ball sits tangent to the willow face across lines and lengths with hand ${hand}`, () => {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.x = hand
    player.root.position.set(-0.32 * hand, 0, 9.3)
    const bat = player.batTip.parent
    let count = 0
    for (let seed = 0; seed < 3000; seed++) {
      const { contact, suggestedType, wide } = makeDelivery({ seed, hand })
      if (wide) continue
      const scale = [0.961, 1, 1.039][seed % 3]
      player.root.scale.set(hand * scale, scale, scale)
      const ball = new Vector3().copy(contact)
      player.pose('shot', 0.45, {
        contact: ball.clone().sub(player.root.position).divide(player.root.scale),
        type: suggestedType,
        loft: seed % 2 === 0,
        aim: hand * ((seed % 6) - 3) * 0.52,
      })
      // The front face lies 17 mm forward of the blade axis. The ball
      // radius stays constant even for a shorter or taller striker.
      const center = bat.worldToLocal(ball)
      assert.ok(center.y >= -0.718 && center.y <= -0.164, 'outside the blade on seed ' + seed)
      assert.ok(Math.abs(center.x) < 1e-7, 'off-centre on seed ' + seed)
      assert.ok(Math.abs((-center.z - 0.017) * scale - 0.036) < 1e-7, 'wrong contact depth on seed ' + seed)
      count++
    }
    assert.ok(count > 2500)
  })
}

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
      'guard',
      'recover',
      'shot',
      'walkIn',
      'charge',
      'retreat',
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
  comparePoses(player, ['idle', 0], ['salute', 0])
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
  for (const options of [
    { seed: 39 },
    { seed: 166 },
    { seed: 399 },
    { seed: 19, style: 'pace', line: -0.64, length: 5.5 },
    { seed: 21, style: 'pace', line: -0.64, length: 8.55 },
  ]) {
    const { seed } = options
    const d = makeDelivery(options)
    const contact = { x: d.contact.x + 0.32, y: d.contact.y, z: -0.65 }
    for (const type of [d.suggestedType, 'defend']) {
      for (const t of [0.405, 0.41, 0.415, 0.42, 0.45, 0.465, 0.47]) {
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

test('a mirrored left-hander keeps the shirt panels and both bat decals readable', () => {
  // Canvas painting is exercised in the renderer. Here we inspect the UVs
  // that select a horizontal position on each of those printed surfaces.
  const context = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }) },
    {
      get: (obj, key) => obj[key] ?? (() => {}),
    },
  )
  const previous = globalThis.document
  try {
    globalThis.document = { createElement: () => ({ getContext: () => context }) }
    const right = createPlayer({ role: 'batter' })
    const left = createPlayer({ role: 'batter', hand: -1 })
    assert.equal(left.root.scale.x, 1)
    left.root.scale.x = -1
    for (const player of [left, right]) {
      const { map } = player.root.getObjectByName('match jersey').material
      for (const center of [0.25, 0.75]) {
        const u = center + player.root.scale.x * 0.08
        assert.ok(Math.abs(((u * map.repeat.x + map.offset.x + 1) % 1) - (center + 0.08)) < 1e-7)
      }
    }
    const uv = right.batTip.parent.geometry.attributes.uv
    const mirrored = left.batTip.parent.geometry.attributes.uv
    let samples = 0
    for (let i = 0; i < uv.count; i++) {
      if (uv.getX(i) < 0.01) continue
      assert.ok(Math.abs(uv.getX(i) + mirrored.getX(i) - 1) < 1e-6)
      assert.equal(uv.getY(i), mirrored.getY(i))
      samples++
    }
    assert.ok(samples > 300)
  } finally {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  }
})

function comparePoses(player, first, second) {
  player.pose(...first)
  player.root.updateMatrixWorld()
  const before = player.root.children.map((node) => node.matrix.clone())
  player.pose(...second)
  player.root.updateMatrixWorld()
  player.root.children.forEach(({ name, matrix }, i) => {
    matrix.elements.forEach((x, j) => assert.ok(Math.abs(x - before[i].elements[j]) < 1e-7, name))
  })
}

test('the walk-in locks each planted shoe, clears the wickets, taps guard and settles into stance', () => {
  // The wickets stay fixed in world space while the reach of the bat
  // varies with the player's height. Exercise both ends of the roster.
  for (const [hand, scale] of [
    [1, 0.961],
    [-1, 0.961],
    [1, 1.039],
    [-1, 1.039],
  ]) {
    const player = createPlayer({ role: 'batter', hand, detail: hand < 0 ? 'low' : 'high' })
    player.root.scale.set(hand * scale, scale, scale)
    const shoes = player.root.children.filter((m) => m.name === 'shoe')
    const planted = [null, null]
    const toe = new Vector3()
    let steps = 0
    for (let frame = 0; frame <= 200; frame++) {
      const t = frame / 200
      const offset = walkInOffset(t)
      player.root.position.set(hand * (-0.32 + offset.x * scale), 0, 9.3 + offset.z * scale)
      player.pose('walkIn', t)
      player.batTip.getWorldPosition(toe)
      assert.ok(toe.y > 0)
      assert.ok(Math.hypot(toe.x, toe.z - 10.06) > 0.25)
      if (t < 0.8) assert.ok(toe.y > 0.085)
      if (t === 0.89) assert.ok(toe.y < 0.018)
      shoes.forEach((shoe, i) => {
        const position = shoe.getWorldPosition(new Vector3())
        if (shoe.position.y > 0.0950001) planted[i] = null
        else if (planted[i]) assert.ok(planted[i].distanceTo(position) < 1e-8)
        else {
          planted[i] = position
          steps++
        }
      })
    }
    assert.equal(steps, 7) // Two initial contacts and five footfalls.
    assert.ok(player.root.position.distanceTo(new Vector3(-hand * 0.32, 0, 9.3)) < 1e-8)
    comparePoses(player, ['walkIn', 1], ['stance', 0])
  }
})

test('the spin charge joins guard and grounds the rear boot on the simulated stumping frame', () => {
  for (const scale of [0.961, 1.039]) {
    const player = createPlayer({ role: 'batter' })
    player.root.scale.setScalar(scale)
    const rear = player.root.children.filter((m) => m.name === 'shoe')[1]
    const options = { distance: 1.18 / scale }
    for (const action of ['charge', 'retreat']) {
      for (const t of [0, 1]) comparePoses(player, [action, t, options], ['stance', 0])
    }
    let planted
    for (let frame = 0; frame <= 100; frame++) {
      const t = frame / 100
      player.root.position.z = 8.12 + 1.18 * t * t * (3 - 2 * t)
      player.pose('retreat', t, options)
      const pos = rear.getWorldPosition(new Vector3())
      if (t < 0.82) assert.ok(pos.z < 8.84 || rear.position.y > 0.095001)
      else {
        assert.ok(pos.z > 8.84 && Math.abs(rear.position.y - 0.095) < 1e-7)
        planted ??= pos
        assert.ok(planted.distanceTo(pos) < 1e-7)
      }
    }
  }
})

test('a retreat joins a missed shot mid-follow-through without snapping the elbows or bat', () => {
  const player = createPlayer({ role: 'batter' })
  for (const seed of [16, 54, 196, 309, 318, 358, 363]) {
    const d = stepOut(makeDelivery({ seed, style: 'spin' }))
    const options = {
      type: seed % 4 === 0 ? 'defend' : d.suggestedType,
      loft: seed % 2 === 1,
      contact: { x: d.contact.x + 0.32, y: d.contact.y, z: -0.65 },
      aim: ((seed % 11) - 5) * 0.52,
      fromShot: 0.7 + (seed % 6) * 0.06,
    }
    comparePoses(player, ['shot', options.fromShot, options], ['retreat', 0, options])
    const joints = player.root.children.filter((m) => ['forearm', 'willow', 'hand'].includes(m.name))
    const previous = joints.map((m) => m.position.clone())
    for (let i = 1; i <= 100; i++) {
      player.pose('retreat', i / 100, options)
      joints.forEach(({ name, position }, j) => {
        assert.ok(previous[j].distanceTo(position) < 0.115, name + ' on seed ' + seed)
        previous[j].copy(position)
      })
    }
    comparePoses(player, ['retreat', 1, options], ['stance', 0])
  }
})

test('the grounded guard breathes over a fixed blade and joins the common backlift', () => {
  const player = createPlayer({ role: 'batter' })
  const bat = player.batTip.parent
  const vertices = bat.geometry.attributes.position
  const toe = new Vector3()
  for (const time of [0, 0.43, 1.29, 2]) {
    player.pose('stance', time)
    player.root.updateMatrixWorld()
    const low = new Vector3()
    let minimum = Infinity
    for (let i = 0; i < vertices.count; i++) {
      low.fromBufferAttribute(vertices, i).applyMatrix4(bat.matrixWorld)
      minimum = Math.min(minimum, low.y)
    }
    assert.ok(minimum > -0.002 && minimum < 0.004, 'toe height ' + minimum)
    player.batTip.getWorldPosition(toe)
    assert.ok(Math.abs(toe.z - 0.218) < 0.003)
    comparePoses(player, ['stance', time, { breath: 0 }], ['guard', 0])
  }
  comparePoses(player, ['charge', 1, { ready: 1 }], ['guard', 0, { ready: 1 }])
  for (const type of ['drive', 'pull', 'cut', 'sweep', 'defend']) {
    const options = { type, aim: 1.12, contact: { x: 0.701, y: 0.93, z: -0.65 } }
    comparePoses(player, ['guard', 0, { ready: 1 }], ['shot', 0, options])
    comparePoses(player, ['shot', 0.16], ['shot', 0.16, options])
    comparePoses(player, ['shot', 1, options], ['recover', 0, options])
    comparePoses(player, ['recover', 1, options], ['guard', 0])
  }
  player.pose('guard', 0, { ready: 1 })
  assert.ok(player.batTip.getWorldPosition(toe).y > 0.58)
  player.pose('shot', 0.25)
  assert.ok(player.batTip.getWorldPosition(toe).y > 1.51)
})

test('stroke mechanics distinguish a kneeling sweep, back-foot shots, a block and a loft', () => {
  const player = createPlayer({ role: 'batter' })
  const [front, rear] = player.root.children.filter((m) => m.name === 'shoe')
  const knee = player.root.children.filter((m) => m.name === 'shin')[1]
  const tip = new Vector3()
  player.pose('shot', 0.45, { type: 'sweep', aim: -1.34 })
  assert.ok(knee.position.y > 0.14 && knee.position.y < 0.18)
  assert.ok(front.position.z < -0.56 && rear.rotation.x < -1)
  for (const type of ['pull', 'cut']) {
    const options = {
      type,
      aim: type === 'cut' ? 1.27 : -1.27,
      contact: { x: type === 'cut' ? 0.77 : 0.21, y: 1.04, z: -0.65 },
    }
    player.pose('shot', 0.45, options)
    assert.ok(rear.position.z > 0.33 && front.position.z > -0.23)
    assert.ok(knee.position.y > 0.37)
    assert.ok(Math.abs(player.batTip.getWorldPosition(tip).y - 1.04) < 0.17)
  }
  player.pose('shot', 0.45, { type: 'defend' })
  const block = player.batTip.getWorldPosition(new Vector3())
  player.pose('shot', 0.75, { type: 'defend' })
  assert.ok(block.distanceTo(player.batTip.getWorldPosition(tip)) < 0.08)
  player.pose('shot', 0.45, { type: 'drive' })
  assert.ok(front.position.z < -0.51)
  player.pose('shot', 0.74, { type: 'drive', loft: true })
  assert.ok(player.batTip.getWorldPosition(tip).y > 2.22)
})

test('the wrists and blade stay continuous through impact and recovery', () => {
  const player = createPlayer({ role: 'batter' })
  const elbows = player.root.children.filter((m) => m.name === 'forearm')
  const bat = player.batTip.parent
  for (const [type, x, y, aim] of [
    ['drive', 0.33, 0.46, 0.07],
    ['defend', 0.29, 0.081, 0],
    ['sweep', -0.12, 0.53, -1.34],
    ['pull', 0.15, 1.81, -1.46],
    ['cut', 0.64, 1.04, 1.2],
  ]) {
    const opts = { type, aim, contact: { x, y, z: -0.65 } }
    player.pose('guard', 0, { ready: 1 })
    const blade = bat.quaternion.clone()
    const arms = elbows.map((m) => m.position.clone())
    for (const action of ['shot', 'recover']) {
      for (let frame = 0; frame <= 200; frame++) {
        player.pose(action, frame / 200, opts)
        assert.ok(blade.angleTo(bat.quaternion) < 0.34, type + ' rotated abruptly at ' + action + ' ' + frame)
        blade.copy(bat.quaternion)
        elbows.forEach((elbow, i) => {
          assert.ok(
            elbow.position.distanceTo(arms[i]) < 0.15,
            type + ' elbow jumped at ' + action + ' ' + frame,
          )
          arms[i].copy(elbow.position)
        })
      }
    }
  }
})

test('the guard keeps both feet under the shoulders and the blade outside the rear pad', () => {
  for (const hand of [1, -1]) {
    const player = createPlayer({ role: 'batter', hand })
    player.root.scale.set(hand * 1.03, 1.03, 1.03)
    const parts = (name) => player.root.children.filter((node) => node.name === name)
    const boots = parts('shoe')
    const knees = parts('shin')
    const hips = parts('thigh')
    const bat = player.batTip.parent
    const rear = knees[1].geometry.attributes.position
    const point = new Vector3()
    for (let n = 0; n <= 40; n++) {
      const ready = n / 40
      player.pose('stance', n / 12, { ready })
      player.root.updateMatrixWorld(true)
      const padToBat = bat.matrixWorld.clone().invert().multiply(knees[1].matrixWorld)
      // The willow extends 54 mm to either side of the handle, 17 mm
      // toward the ball and 45 mm toward the spine. Check actual pad vertices.
      let clearance = Infinity
      for (let i = 0; i < rear.count; i++) {
        point.fromBufferAttribute(rear, i).applyMatrix4(padToBat)
        if (point.y < -0.736 || point.y > -0.148) continue
        clearance = Math.min(
          clearance,
          Math.hypot(Math.max(0, Math.abs(point.x) - 0.054), Math.max(0, -0.017 - point.z, point.z - 0.045)),
        )
      }
      assert.ok(clearance > 0.005, 'blade overlapped rear pad at lift ' + ready)
      if (n === 0) {
        assert.ok(boots[0].position.distanceTo(boots[1].position) < 0.42)
        knees.forEach(({ position }, i) => {
          const thigh = hips[i].position.clone().sub(position)
          const shin = boots[i].position.clone().sub(position)
          const angle = (thigh.angleTo(shin) * 180) / Math.PI
          assert.ok(angle > 128 && angle < 160, 'knee too crouched or locked in guard')
        })
        const toe = player.batTip.getWorldPosition(new Vector3())
        const ankle = boots[1].getWorldPosition(new Vector3())
        assert.ok(toe.z > ankle.z && toe.z < ankle.z + 0.08)
        assert.ok((toe.x - ankle.x) * hand > 0.25)
      }
    }
  }
})

test('both wrists stay aligned with the glove heels during the shared pickup', () => {
  const player = createPlayer({ role: 'batter' })
  const arms = player.root.children.filter((node) => node.name === 'forearm')
  const gloves = player.root.children.filter((node) => node.name === 'hand')
  // Local palm directions from the heel to the middle knuckles, in mm.
  // Measure in the glove frame so normal rotation of the whole bat is free.
  const palms = [new Vector3(60, -24, 5), new Vector3(46, -14, -18)]
  for (let n = -40; n <= 16; n++) {
    if (n <= 0) player.pose('guard', 0, { ready: 1 + n / 40 })
    else player.pose('shot', n / 100)
    arms.forEach((arm, i) => {
      const axis = new Vector3(0, 1, 0)
        .applyQuaternion(arm.quaternion)
        .applyQuaternion(gloves[i].quaternion.clone().invert())
      const angle = (axis.angleTo(palms[i]) * 180) / Math.PI
      assert.ok(angle < (n <= 0 ? 43 : 49), 'wrist ' + i + ' bends ' + angle + ' degrees at frame ' + n)
    })
  }
})

test('the shoulders coil under a steady head before choosing a shot', () => {
  const player = createPlayer({ role: 'batter' })
  const head = player.root.getObjectByName('head')
  const torso = player.root.getObjectByName('jersey & pelvis')
  player.pose('guard', 0, { ready: 1 })
  const eyes = head.position.clone()
  const shoulderLine = torso.rotation.y
  for (let frame = 1; frame <= 32; frame++) {
    player.pose('shot', frame / 200)
    assert.ok(head.position.distanceTo(eyes) < 0.018, 'head drift at pickup frame ' + frame)
  }
  assert.ok(Math.abs(torso.rotation.y - shoulderLine) > 0.12, 'shoulders should still rotate')
  assert.ok(player.batTip.getWorldPosition(new Vector3()).y > 1.18, 'bat must rise into the load')
})

function actor(role, hand, scale) {
  const player = createPlayer({ role, hand, detail: hand === 1 ? 'high' : 'low' })
  player.root.scale.set(hand * scale, scale, scale)
  player.shadow = { position: new Vector3() }
  return player
}

test('both runners ground the blade and turn continuously on immediate and delayed calls', () => {
  const striker = actor('batter', 1, 1.039)
  const partner = actor('batter', -1, 0.961)
  const world = { striker, partner, ump: actor('umpire', 1, 1), field: [] }
  const d = makeDelivery({ seed: 2 })
  const shot = { type: 'drive', aim: 0, timing: 0 }
  const two = resolveShot({ delivery: d, ...shot })
  assert.equal(two.runningRuns, 2)
  const first = two.runTimes[0]
  const one = two.callRuns(1)
  const late = one.callRuns(2, first + 0.2)
  assert.equal(late.attempts, 2)
  const point = new Vector3()
  for (const result of [two, late]) {
    let previous
    for (let ms = -40; ms <= 800; ms += 2) {
      const after = first + ms / 1000
      const r = result === late && ms < 200 ? one : result
      World.prototype.players.call(world, { d, shot, r }, after, after)
      previous = [striker, partner].map((player, i) => {
        const toe = player.batTip.getWorldPosition(new Vector3())
        if (previous) assert.ok(previous[i].distanceTo(toe) < 0.035, 'toe jumped at ' + ms + ' ms')
        if (ms === 0) {
          // The marker sits inside the bevel. Check the actual willow at the line.
          const bat = player.batTip.parent
          const vertices = bat.geometry.attributes.position
          let grounded = false
          for (let j = 0; j < vertices.count; j++) {
            point.fromBufferAttribute(vertices, j).applyMatrix4(bat.matrixWorld)
            assert.ok(point.y >= 0)
            if (point.y < 0.001 && (i ? 1 : -1) * point.z >= 8.84) grounded = true
          }
          assert.ok(grounded, 'bat short of the crease')
        }
        return toe
      })
    }
  }
})

test('a bowled batter drops the head, then walks clear with a planted boot and the bat in hand', () => {
  for (const hand of [1, -1]) {
    const striker = actor('batter', hand, 0.98)
    const world = {
      signal: World.prototype.signal,
      striker,
      partner: actor('batter', -hand, 1),
      ump: actor('umpire', 1, 1),
      field: [],
    }
    const d = makeDelivery({ seed: 2, hand, style: 'pace', speed: 140, length: 4.5, line: -0.08 * hand })
    const shot = { type: 'drive', aim: 0, timing: 0.22 }
    const r = resolveShot({ delivery: d, ...shot })
    assert.equal(r.wicket, 'Bowled')
    const shoes = striker.root.children.filter((node) => node.name === 'shoe')
    const glove = striker.root.children.filter((node) => node.name === 'hand')[1]
    const bat = striker.batTip.parent
    const fixed = [null, null]
    let previous
    let steps = 0
    for (let ms = 600; ms <= 2300; ms += 10) {
      const after = r.duration + ms / 1000
      World.prototype.players.call(world, { d, shot, r, phase: 'result' }, after, after)
      const toe = striker.batTip.getWorldPosition(new Vector3())
      assert.ok(toe.y > 0 && Math.hypot(toe.x, toe.z - 10.06) > 0.3)
      if (previous) assert.ok(toe.distanceTo(previous) < 0.025)
      previous = toe
      const grip = bat.worldToLocal(glove.getWorldPosition(new Vector3()))
      assert.ok(grip.length() < 1e-6)
      shoes.forEach((shoe, i) => {
        const pos = shoe.getWorldPosition(new Vector3())
        if (shoe.position.y > 0.095001) fixed[i] = null
        else if (fixed[i]) assert.ok(pos.distanceTo(fixed[i]) < 1e-7)
        else {
          fixed[i] = pos
          steps++
        }
      })
      assert.ok(fixed.some(Boolean))
    }
    assert.equal(steps, 5) // Both feet at rest, then three footfalls.
    assert.ok(striker.root.position.z < 8.4 && hand * striker.root.position.x < -0.65)
  }
})

test('elbows share a smooth seam and sleeves stay on the hinge through a drive', () => {
  for (const detail of ['high', 'low']) {
    const player = createPlayer({ role: 'batter', detail })
    const sleeves = player.root.children.filter((m) => m.name === 'sleeve')
    const arms = player.root.children.filter((m) => m.name === 'forearm')
    const n = detail === 'high' ? 14 : 7
    const a = new Vector3()
    const b = new Vector3()
    let previous
    for (let frame = 0; frame <= 400; frame++) {
      player.pose('shot', frame / 400, { type: 'drive', aim: 0, contact: { x: 0.33, y: 0.39, z: -0.65 } })
      player.root.updateMatrixWorld()
      for (const [i, sleeve] of sleeves.entries()) {
        const upper = sleeve.geometry.attributes
        const lower = arms[i].geometry.attributes
        if (previous) assert.ok(previous[i].angleTo(sleeve.quaternion) < 0.2, 'sleeve spun around the arm')
        for (let j = 0; j < n; j++) {
          const k = upper.position.count - n + j
          a.fromBufferAttribute(upper.position, k).applyMatrix4(sleeve.matrixWorld)
          b.fromBufferAttribute(lower.position, j).applyMatrix4(arms[i].matrixWorld)
          assert.ok(a.distanceTo(b) < 1e-6, 'split skin at the elbow')
          a.fromBufferAttribute(upper.normal, k).divide(sleeve.scale).applyQuaternion(sleeve.quaternion)
          b.fromBufferAttribute(lower.normal, j).divide(arms[i].scale).applyQuaternion(arms[i].quaternion)
          assert.ok(a.angleTo(b) < 1e-5, 'hard lighting seam at the elbow')
        }
      }
      previous = sleeves.map((sleeve) => sleeve.quaternion.clone())
    }
  }
})

test('the bat handle clears the carrying cuff on the walk-in, sprint and reach', () => {
  for (const detail of ['low', 'high']) {
    const player = createPlayer({ role: 'batter', detail })
    const bat = player.batTip.parent
    const forearm = player.root.children.filter((m) => m.name === 'forearm')[1]
    const vertices = forearm.geometry.attributes.position
    const toBat = new Matrix4()
    const point = new Vector3()
    for (let frame = 0; frame <= 100; frame++) {
      const t = frame / 100
      for (const motion of ['walkIn', 'run', 'reach', 'partner']) {
        if (motion === 'reach') player.pose('run', 5.45 + 0.83 * t, { groundBat: t * t * (3 - 2 * t) })
        else if (motion === 'partner')
          player.pose('run', 0.38 + 0.55 * t, { from: { action: 'idle', t }, blend: t * t * (3 - 2 * t) })
        else player.pose(motion, t)
        bat.updateMatrix()
        forearm.updateMatrix()
        toBat.copy(bat.matrix).invert().multiply(forearm.matrix)
        for (let j = 0; j < vertices.count; j++) {
          point.fromBufferAttribute(vertices, j).applyMatrix4(toBat)
          if (Math.abs(point.y) < 0.152)
            assert.ok(Math.hypot(point.x, point.z) > 0.021, motion + ' cuff crossed the handle')
        }
      }
    }
  }
})

test('the batting sleeves, towelling and glove panels share one small print within the player mesh budget', () => {
  for (const detail of ['high', 'low']) {
    const player = createPlayer({ role: 'batter', detail })
    let meshes = 0
    let triangles = 0
    player.root.traverse((node) => {
      if (!node.isMesh) return
      meshes++
      triangles += node.geometry.index.count / 3
    })
    assert.ok(meshes <= (detail === 'high' ? 17 : 16))
    assert.ok(triangles <= (detail === 'high' ? 28744 : 3892))
    const arms = player.root.children.filter((node) => ['sleeve', 'forearm', 'hand'].includes(node.name))
    assert.equal(arms.length, 6)
    const map = arms[0].material.map
    if (detail === 'high') {
      assert.ok(map?.isDataTexture && map.generateMipmaps)
      assert.ok(map.image.data.byteLength <= 256 * 256 * 4)
      for (const mesh of arms) {
        assert.equal(mesh.material.map, map)
        const { uv, position } = mesh.geometry.attributes
        assert.equal(uv.count, position.count)
        assert.ok(uv.normalized && uv.array instanceof Uint8Array)
        assert.ok(new Set(uv.array).size > 3)
      }
    } else assert.ok(arms.every((mesh) => !mesh.material.map))
  }
})

test('the keeper reads the flight square, gathers both ways and stays with the bails', () => {
  const keeper = actor('keeper', 1, 1)
  const world = {
    striker: actor('batter', 1, 1),
    partner: actor('batter', -1, 1),
    ump: actor('umpire', 1, 1),
    field: [keeper],
  }
  const gloves = keeper.root.children.filter((m) => m.name === 'hand')
  for (const options of [
    { seed: 589 },
    { seed: 2, hand: -1 },
    { seed: 12, hand: -1 },
    { seed: 23, style: 'spin', charge: true },
    { seed: 1, timing: 0, aim: -1.602 },
  ]) {
    let d = makeDelivery(options)
    if (options.charge) d = stepOut(d)
    const field = defaultField(d.keeperZ, d.hand)
    const shot = options.timing == null ? null : { type: 'drive', timing: 0, aim: options.aim }
    const r = resolveShot({ delivery: d, fielders: field, ...shot })
    const receiving = r.receiverIndex === 0
    assert.equal(receiving, !!shot)
    if (!receiving) assert.equal(r.fielderIndex, 0)
    if (options.charge) assert.ok(r.stumping)
    const take = receiving ? r.collectTime : r.fieldTime
    const frame = (after, replay = true) => {
      const g = { d, field, shot, time: d.contactTime + after, r: replay || after >= 0 ? r : null }
      World.prototype.players.call(world, g, after, after)
      return gloves.map((m) => m.getWorldPosition(new Vector3()))
    }
    for (const scale of [0.961, 1.039]) {
      keeper.root.scale.setScalar(scale)
      const live = frame(-0.02, false)
      frame(r.duration + 0.21)
      frame(-0.02).forEach((p, i) => assert.ok(p.distanceTo(live[i]) < 1e-7))
      let previous = frame(-0.01)
      for (let ms = -8; ms <= 1000 * (r.duration + 0.32); ms += 2) {
        const hands = frame(ms / 1000)
        hands.forEach((p, i) => assert.ok(p.distanceTo(previous[i]) < 0.052, 'glove jump at ' + ms))
        previous = hands
      }
      for (let i = 0; i <= 20; i++) {
        const time = take + (r.duration - take) * (i / 20)
        frame(time)
        if (!receiving) assert.ok(Math.abs(keeper.root.rotation.y) < 0.4)
        assert.ok(keeper.hand.getWorldPosition(new Vector3()).distanceTo(r.at(time)) < 1e-6)
      }
    }
  }
})

test('the seam stays between the bowling fingers and the ball follows the wrist out of the hand', () => {
  const bowler = actor('bowler', 1, 1)
  const palm = bowler.root.children.filter((m) => m.name === 'hand')[1]
  const vertices = palm.geometry.attributes.position
  const world = {
    striker: actor('batter', 1, 1),
    partner: actor('batter', -1, 1),
    ump: actor('umpire', 1, 1),
    field: [actor('keeper', 1, 1), bowler],
  }
  for (const style of ['pace', 'spin', 'slower']) {
    const d = makeDelivery({ seed: 5, style })
    const field = defaultField(d.keeperZ)
    const frame = (time) => {
      World.prototype.players.call(world, { d, field, time }, time - d.contactTime, time + 2)
      return bowler.hand.getWorldPosition(new Vector3())
    }
    const socket = palm.worldToLocal(frame(-1.1))
    const vertex = new Vector3()
    let nearest = Infinity
    for (let j = 0; j < vertices.count; j++) {
      nearest = Math.min(nearest, vertex.fromBufferAttribute(vertices, j).distanceTo(socket))
    }
    assert.ok(nearest > 0.033 && nearest < 0.038)
    for (let i = -120; i <= 0; i++) {
      assert.ok(palm.worldToLocal(frame(i / 100)).distanceTo(socket) < 1e-6)
    }
    const previous = frame(-0.001)
    const release = frame(0)
    assert.ok(release.distanceTo(d.at(0)) < 1e-7)
    const seam = bowler.hand.getWorldQuaternion(palm.quaternion.clone())
    assert.ok(seam.angleTo(bowler.hand.release[Number(style === 'spin')]) < 1e-6)
    const velocity = new Vector3().subVectors(d.at(0.001), d.at(0))
    assert.ok(velocity.distanceTo(release.sub(previous)) < 0.002)
    frame(0.399)
    const follow = palm.getWorldPosition(new Vector3())
    frame(0.4)
    assert.ok(follow.distanceTo(palm.getWorldPosition(new Vector3())) < 0.015)
  }
})

test('the keeper catches with the surfaces of both gloves clear of the grass', () => {
  const keeper = actor('keeper', 1, 1)
  const gloves = keeper.root.children.filter((m) => m.name === 'hand')
  assert.equal(gloves.length, 2)
  const vertex = new Vector3()
  const point = new Vector3()
  const triangle = new Triangle()
  for (const height of [0.036, 0.25, 0.8, 1.2, 2.4]) {
    for (const t of [0.6, 0.75, 1]) {
      keeper.pose('catch', t, { height: height - 0.45 })
      for (const glove of gloves) {
        const { index, attributes } = glove.geometry
        assert.ok(index.count / 3 <= 1620)
        const ball = glove.worldToLocal(keeper.hand.getWorldPosition(new Vector3()))
        let closest = Infinity
        for (let i = 0; i < attributes.position.count; i++) {
          vertex.fromBufferAttribute(attributes.position, i).applyMatrix4(glove.matrixWorld)
          assert.ok(vertex.y >= 0)
        }
        for (let i = 0; i < index.count; i += 3) {
          triangle.setFromAttributeAndIndices(
            attributes.position,
            index.getX(i),
            index.getX(i + 1),
            index.getX(i + 2),
          )
          if (triangle.getArea() > 1e-12)
            closest = Math.min(closest, triangle.closestPointToPoint(ball, point).distanceTo(ball))
        }
        assert.ok(Math.abs(closest - 0.036) < 0.004, 'glove surface at ' + closest)
      }
    }
  }
})

test('Smooth sharpens a settled Bat cam frame once without advancing the shot', (t) => {
  const screen = { innerHeight: 412, innerWidth: 915, devicePixelRatio: 2.625 }
  for (const [key, value] of Object.entries(screen)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before)
      else delete globalThis[key]
    })
  }
  const heights = []
  const frames = []
  const world = Object.assign(Object.create(World.prototype), {
    renderer: {
      setDrawingBufferSize(w, h, ratio) {
        assert.equal(w, screen.innerWidth)
        heights.push(Math.round(h * ratio))
      },
    },
    camera: { updateProjectionMatrix() {} },
    quality: 'low',
    lastReview: 100,
    render: (g, dt) => frames.push([g.time, dt]),
  })
  const shot = { technique: true, frozen: true, time: 0.57 }
  world.resize()
  world.refine(shot, 0, 210)
  world.refine({ ...shot, frozen: false }, 0, 270)
  world.refine({ ...shot, technique: false }, 0, 280)
  assert.deepEqual(heights, [460])
  world.refine(shot, 0, 300)
  world.refine(shot, 0, 800)
  assert.deepEqual(heights, [460, 960])
  assert.deepEqual(frames, [[0.57, 0]])
  world.quality = 'high'
  world.resize()
  world.refine(shot, 0, 1200)
  assert.equal(heights.length, 3)
  assert.equal(heights[2], Math.round(screen.innerHeight * screen.devicePixelRatio))
})

test('the round cane neck fits inside the turned edge of the bat grip', () => {
  for (const detail of ['high', 'low']) {
    const player = createPlayer({ role: 'batter', detail })
    const points = player.batTip.parent.geometry.attributes.position
    const join = []
    for (let i = 0; i < points.count; i++) {
      if (Math.abs(points.getY(i) + 0.148) < 1e-6) join.push(Math.hypot(points.getX(i), points.getZ(i)))
    }
    // The inner and outer lip straddle one circular cane cross-section.
    assert.ok(join.some((r) => r < 0.013))
    assert.ok(join.some((r) => r > 0.018))
    assert.ok(join.filter((r) => Math.abs(r - 0.0168) < 1e-6).length >= 10)
    assert.ok(Math.max(...join) <= 0.019)
  }
})

test('the wrap and handle cap share a complete seam at both mesh densities', () => {
  for (const detail of ['high', 'low']) {
    const player = createPlayer({ role: 'batter', detail })
    const points = player.batTip.parent.geometry.attributes.position
    const seam = new Map()
    for (let i = 0; i < points.count; i++) {
      if (Math.abs(points.getY(i) - 0.143) > 1e-6) continue
      const key = [points.getX(i), points.getZ(i)].map((x) => Math.round(x * 1e6)).join(',')
      seam.set(key, (seam.get(key) ?? 0) + 1)
    }
    // Each cap vertex needs a matching grip vertex. One grip vertex
    // occurs twice because the texture unwraps there.
    assert.ok(seam.size >= 7)
    assert.equal([...seam.values()].filter((count) => count === 3).length, 1)
    for (const count of seam.values()) assert.ok(count === 2 || count === 3)
  }
})
