import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Sprite, Vector3 } from 'three'
import { createBall } from '../src/effects.js'

test('Bat cam resolves six raised rows of stitches on a 36 mm leather shell', () => {
  const close = createBall().getObjectForDistance(1.9)
  const point = new Vector3()
  const leather = close.geometry.attributes.position
  for (let i = 0; i < leather.count; i++) {
    assert.ok(Math.abs(point.fromBufferAttribute(leather, i).length() - 0.036) < 1e-8)
  }
  const seam = close.children[0].geometry
  const { position, normal } = seam.attributes
  const outward = new Vector3()
  const rows = new Map()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    assert.ok(point.dot(outward.fromBufferAttribute(normal, i)) > 0)
    assert.ok(point.length() < 0.037)
    if (Math.abs(point.y) < 0.001 || point.length() < 0.0364) continue
    const row = Math.round((point.y * 1000) / 1.3)
    if (!rows.has(row)) rows.set(row, new Set())
    const turns = Math.atan2(point.z, -point.x) / (2 * Math.PI)
    rows.get(row).add(Math.floor(((turns + 1 + (Math.abs(row) - 1) / 128) % 1) * 64))
  }
  assert.deepEqual(new Set(rows.keys()), new Set([-3, -2, -1, 1, 2, 3]))
  for (const stitches of rows.values()) assert.equal(stitches.size, 64)
})

test('the field view draws a single lightweight shell and retains the independent tracking halo', () => {
  const ball = createBall()
  const halo = new Sprite()
  ball.add(halo)
  const camera = new PerspectiveCamera()
  for (const z of [12, 1.9, 25, 1.2]) {
    camera.position.z = z
    camera.updateMatrixWorld()
    ball.update(camera)
    let meshes = 0,
      triangles = 0
    ball.traverseVisible((node) => {
      if (!node.isMesh) return
      meshes++
      triangles += node.geometry.index.count / 3
    })
    assert.ok(halo.visible)
    assert.equal(meshes, z > 3 ? 1 : 2)
    assert.ok(triangles < (z > 3 ? 800 : 10000))
  }
})

test('leather grain, polish and wear survive a replay seek without rebuilding textures', () => {
  const ball = createBall()
  const cover = ball.getObjectForDistance(1).material
  const original = cover.color.clone()
  const { map, roughness, bumpMap, roughnessMap } = cover
  assert.equal(ball.getObjectForDistance(20).material, cover)
  assert.equal(bumpMap, roughnessMap)
  assert.ok(map.generateMipmaps && bumpMap.generateMipmaps)
  assert.deepEqual(createBall().getObjectForDistance(1).material.map.image.data, map.image.data)
  const { data, width, height } = roughnessMap.image
  const average = (v) => {
    const start = Math.floor(v * height) * width * 4
    let sum = 0
    for (let i = 0; i < width; i++) sum += data[start + i * 4 + 1]
    return sum / width
  }
  assert.ok(average(0.25) > average(0.75) + 30)
  ball.setWear(1)
  assert.ok(cover.roughness > roughness && cover.color.b < original.b)
  ball.setWear(0)
  assert.equal(cover.roughness, roughness)
  assert.deepEqual(cover.color, original)
  assert.equal(cover.map, map)
})
