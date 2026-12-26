import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Scene, Vector3 } from 'three'
import { createGround } from '../src/ground.js'
import { wickets } from '../src/groundWickets.js'

// Keep the mesh, textures and time sampling real. Node has no browser canvas,
// so store the generated soil texels and skip the decorative Canvas2D drawing.
function canvasStub(t) {
  const gradient = () => ({ addColorStop() {} })
  const document = globalThis.document
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          const ctx = {
            canvas: this,
            createRadialGradient: gradient,
            createLinearGradient: gradient,
            createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            putImageData(image) {
              this.canvas.pixels = image.data
            },
          }
          return new Proxy(ctx, { get: (o, k) => o[k] ?? (() => {}) })
        },
      }
    },
  }
  t.after(() => {
    if (document) globalThis.document = document
    else delete globalThis.document
  })
}

function snapshot(wicket) {
  wicket.updateMatrixWorld()
  return wicket.children.map((obj) => [...obj.matrixWorld.elements, ...obj.material.emissive.toArray()])
}

test('bails and dislodged post rewind to exact poses independently of the wall clock', (t) => {
  canvasStub(t)
  const scene = new Scene()
  const ends = wickets(scene)
  const [striker, far] = scene.children
  const original = snapshot(striker),
    untouched = snapshot(far)
  ends.update(78)
  ends.breakWicket()
  ends.update(79, 0.125)
  const airborne = snapshot(striker)
  assert.notDeepEqual(airborne, original)
  assert.deepEqual(snapshot(far), untouched)
  const [left, middle, right, a, b] = striker.children
  assert.ok(a.position.y > 0.84 && b.position.y > 0.84)
  assert.ok(middle.position.z > 0.3)
  ends.update(80, 4)
  assert.ok(middle.position.y < 0.025 && a.position.y < 0.02 && b.position.y < 0.02)
  assert.ok(left.position.y > 0.31 && right.position.y > 0.31)
  ends.update(183, 0.125)
  assert.deepEqual(snapshot(striker), airborne)
  ends.update(184, -0.05)
  assert.deepEqual(snapshot(striker), original)
  ends.resetWickets()
  ends.breakWicket(-1)
  ends.update(184.125)
  assert.ok(far.children[1].position.z < -0.3)
  assert.deepEqual(snapshot(striker), original)
  ends.resetWickets()
  assert.deepEqual(snapshot(far), untouched)
})

test('a replay never shows a bail or stump tunnelling through the crease', (t) => {
  canvasStub(t)
  const scene = new Scene()
  const ends = wickets(scene)
  const [striker] = scene.children
  ends.breakWicket()
  const p = new Vector3()
  for (let frame = 0; frame <= 600; frame++) {
    ends.update(0, frame / 240)
    for (const index of [1, 3, 4]) {
      const obj = striker.children[index]
      const vertex = obj.geometry.attributes.position
      obj.updateMatrix()
      for (let i = 0; i < vertex.count; i++) {
        p.fromBufferAttribute(vertex, i).applyMatrix4(obj.matrix)
        assert.ok(p.y >= -0.0001, 'frame ' + frame + ' piece ' + index + ' reached ' + p.y + ' m')
      }
    }
  }
})

test('all three venues fit the mobile budget and all three pitch surfaces differ', (t) => {
  canvasStub(t)
  const scene = new Scene(),
    other = new Group()
  scene.add(other)
  const colors = {}
  for (const [venue, pitch, day] of [
    ['crescent', 'balanced', false],
    ['pavilion', 'dry', true],
    ['pavilion', 'green', false],
    ['harbour', 'balanced', false],
    ['harbour', 'green', true],
  ]) {
    const ground = createGround(scene, { venue, pitch, day })
    const park = venue === 'pavilion'
    const harbour = venue === 'harbour'
    assert.ok(scene.getObjectByName(harbour ? 'Harbour End' : park ? 'Willow Park' : 'Crescent Oval'))
    assert.equal(!!scene.getObjectByName('Sundown and beacon'), harbour && !day)
    const basin = scene.getObjectByName('Tidal basin')
    assert.equal(!!basin, harbour)
    if (harbour) {
      const shader = { uniforms: {}, fragmentShader: '#include <map_fragment>' }
      basin.material.onBeforeCompile(shader)
      ground.update(20)
      assert.equal(shader.uniforms.tide.value, 20)
      ground.update(2.5)
      assert.equal(shader.uniforms.tide.value, 2.5)
    }
    assert.equal(!!scene.getObjectByName('Pavilion clock'), park)
    assert.equal(!!scene.getObjectByName('Light spill'), !day)
    const owned = new Set(),
      disposed = new Set()
    let count = 0,
      triangles = 0
    scene.traverse((obj) => {
      if (!obj.geometry) return
      count++
      if (obj.isMesh) triangles += obj.geometry.index.count / 3
      for (const attribute of Object.values(obj.geometry.attributes))
        assert.ok(attribute.array.every(Number.isFinite))
      owned.add(obj.geometry)
      owned.add(obj.material)
      if (obj.material.map) owned.add(obj.material.map)
    })
    assert.ok(count < 55 && triangles < 100000)
    const shader = { uniforms: {}, fragmentShader: '' }
    scene.getObjectByName('Outfield and rolled wicket').material.onBeforeCompile(shader)
    const { grassDetail, playingStrip } = shader.uniforms
    owned.add(grassDetail.value)
    owned.add(playingStrip.value)
    owned.add(shader.uniforms.wearMask.value)
    ground.updateWear({ i: { balls: 1, log: [{ ball: 0, pitch: { x: 0.4, z: 4 } }] } })
    const { width, pixels } = playingStrip.value.image
    let sum = 0
    for (let y = 250; y < 2250; y += 10) for (let x = 260; x < 510; x += 5) sum += pixels[(x + y * width) * 4]
    colors[pitch] = sum / 10000
    for (const obj of owned)
      obj.addEventListener('dispose', () => {
        assert.ok(!disposed.has(obj))
        disposed.add(obj)
      })
    ground.breakWicket()
    ground.update(24, 0.15)
    assert.ok(scene.getObjectByName('Striker’s wicket').children[1].position.z > 0.3)
    const flashes = scene.getObjectByName('Cameras')?.geometry.attributes.position
    if (flashes)
      for (let i = 0; i < flashes.count; i++) {
        const radius = Math.hypot(flashes.getX(i), flashes.getZ(i))
        assert.ok(radius > 68)
        if (harbour) assert.ok(-flashes.getZ(i) / radius <= Math.cos(Math.PI / 8))
      }
    ground.dispose()
    ground.dispose()
    assert.equal(disposed.size, owned.size)
    assert.equal(scene.children.length, 1)
    assert.equal(scene.children[0], other)
  }
  assert.ok(colors.dry > colors.balanced + 9)
  assert.ok(colors.balanced > colors.green + 18)
})

test('bowled contact selects the struck post while a return takes only the bails', (t) => {
  canvasStub(t)
  const scene = new Scene()
  const ends = wickets(scene)
  const [striker, other] = scene.children
  for (const side of [-1, 0, 1]) {
    ends.breakWicket(1, side * 0.09)
    ends.update(0, 0.19)
    assert.ok(striker.children[side + 1].position.z > 0.3)
    for (let i = 0; i < 3; i++) if (i !== side + 1) assert.ok(striker.children[i].position.z < 0.12)
    ends.resetWickets()
  }
  ends.breakWicket(-1, 0, true)
  ends.update(0, 0.15)
  const mid = snapshot(other)
  assert.ok(other.children[4].position.y > 0.8)
  ends.update(0, 1.4)
  for (const post of other.children.slice(0, 3)) assert.ok(post.position.y > 0.35)
  ends.update(0, 0.15)
  assert.deepEqual(snapshot(other), mid)
})

import { wearHistory } from '../src/groundArt.js'
test('wear follows the ball, changes ends, skips full tosses and reappears on rewind', () => {
  const i = {
    balls: 5,
    log: [
      { ball: 3, pitch: { x: 0.28, z: 6.55 } },
      { ball: 4, pitch: { x: 0.6, z: 8 }, fullToss: true },
    ],
  }
  const original = wearHistory({ i })
  assert.equal(original.length, 5)
  assert.deepEqual(original[0], [0.28, 6.55, 0])
  assert.deepEqual(wearHistory({ i: { ...i, balls: 6 } })[0], [-0.28, -6.55, 0])
  assert.deepEqual(wearHistory({ first: i, i: { balls: 0, log: [] } }), original)
  assert.deepEqual(wearHistory({ i }), original)
})
