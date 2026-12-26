import * as T from 'three'

// Dry soil and turf fragments. Reconstruct their paths directly from the
// impact clock, so slow motion and replay seeking need no particle history.
export function scatter(scene) {
  const geo = new T.BufferGeometry()
  const p = new T.BufferAttribute(new Float32Array(32 * 3), 3)
  geo.setAttribute('position', p)
  const material = new T.PointsMaterial({ size: 0.012, transparent: true, depthWrite: false })
  const dust = new T.Points(geo, material)
  dust.frustumCulled = false
  scene.add(dust)
  return (d, time) => {
    const t = time - d.bounceTime
    dust.visible = t >= 0 && t < 0.32
    if (!dust.visible) return
    const dry = d.pitch === 'dry',
      green = d.pitch === 'green'
    material.color.setHex(green ? 0x99a057 : 0xe5c698)
    material.size = dry ? 0.016 : 0.011
    material.opacity = (dry ? 0.86 : 0.62) * (1 - t / 0.32) ** 2
    geo.setDrawRange(0, dry ? 32 : green ? 9 : 15)
    for (let i = 0; i < 32; i++) {
      const v = (i * 31.1 + d.seed) * 3.6
      const vx = Math.sin(v) * 0.88,
        vz = 1.25 + 0.94 * Math.cos(2.4 * v)
      const vy = (0.8 + 0.68 * Math.sin(v * 1.14)) * (dry ? 1.22 : 0.85)
      p.setXYZ(i, d.bounce.x + vx * t, 0.02 + Math.max(0, vy * t - 4.91 * t * t), d.bounce.z + vz * t)
    }
    p.needsUpdate = true
  }
}

// Ball dimensions below are in millimetres. The texture and raised threads
// share a pitch so their shadows line up as the camera comes in close.
const radius = 36
const stitches = 64
const pitch = (2 * Math.PI * radius) / stitches
const rows = [1.25, 2.55, 3.85]

export function ballMaterial() {
  const w = 512,
    h = w / 2
  const pigment = new Uint8ClampedArray(w * h * 4)
  const grain = new Uint8ClampedArray(pigment.length)
  let state = 71493
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const mm = (pitch * stitches) / w
  for (let y = 0; y < h; y++) {
    const latitude = (y + 0.5 - h / 2) * mm
    const band = Math.abs(latitude)
    const row = rows.findIndex((r) => Math.abs(band - r) < 0.65)
    // The two quarter seams meet the main seam at right angles.
    const join = latitude > 0 ? 0 : w / 4
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const fleck = random()
      const pore = fleck ** 5
      const fold = Math.abs(((x + join + w / 4) % (w / 2)) - w / 4) < 1 ? 14 : 0
      let shade = 0
      if (band < 0.68) shade = 111
      else if (row >= 0) {
        // Small punctures at each end of the waxed thread.
        const u = (((x + 0.5) * stitches) / w + row * 0.5) % 1
        const dy = band - rows[row] - 0.46 * (u - 0.5)
        shade = (Math.abs(u - 0.5) > 0.32 ? 105 : 48) * Math.max(0, 1 - 1.6 * Math.abs(dy))
      }
      const value = 253 - 20 * pore - fold - shade
      pigment[i] = value
      pigment[i + 1] = value - 3 - shade * 0.13
      pigment[i + 2] = value - 9 - shade * 0.23
      pigment[i + 3] = 255
      // Red drives the bump map. Green keeps the polished half glossier.
      grain[i] = 166 - 85 * pore - 0.92 * shade - fold
      grain[i + 1] = (latitude > 0 ? 139 : 192) + 43 * fleck + shade
      grain[i + 3] = 255
    }
  }
  // Group fine abrasions into patches where the lacquer has met the turf.
  for (let k = 0; k < 24; k++) {
    const cx = random() * w,
      cy = 26 + random() * (k < 18 ? 82 : 202)
    const slope = random() * 1.5 - 0.75
    for (let j = 0; j < 16; j++) {
      const x = cx + random() * 18,
        y = cy + random() * 8
      const n = 2 + random() * 15
      for (let t = 0; t < n; t++) {
        const i = (Math.floor(y + t * slope) * w + (Math.floor(x + t) % w)) * 4
        const rub = random() * 28
        pigment[i] -= rub
        pigment[i + 1] -= rub * 1.24
        pigment[i + 2] -= rub * 1.62
        grain[i] -= rub
        grain[i + 1] = 248
      }
    }
  }
  function texture(data) {
    const map = new T.DataTexture(new Uint8Array(data.buffer), w, h)
    map.wrapS = T.RepeatWrapping
    map.generateMipmaps = true
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.needsUpdate = true
    return map
  }
  const map = texture(pigment)
  map.colorSpace = T.SRGBColorSpace
  const surface = texture(grain)
  return new T.MeshStandardMaterial({
    map,
    bumpMap: surface,
    bumpScale: 0.44,
    roughness: 0.52,
    roughnessMap: surface,
    emissive: 0x292a29,
  })
}

// A folded leather lip and six staggered rows of arched thread in one draw.
// Both ends of each stitch tuck below the shell. Mirror its slant across
// the equator so that the two halves form a shallow herringbone.
function seam() {
  const positions = [],
    colors = [],
    indices = []
  const color = new T.Color()
  function vertex(u, y, lift, tint) {
    const theta = (u * 2 * Math.PI) / stitches
    const lat = y / radius
    const r = (radius + lift) / 1000
    const v = positions.length / 3
    positions.push(
      -Math.cos(theta) * Math.cos(lat) * r,
      Math.sin(lat) * r,
      Math.sin(theta) * Math.cos(lat) * r,
    )
    color.setHex(tint).toArray(colors, 3 * v)
    return v
  }
  function quad(a, b) {
    indices.push(a, b, b + 1, a, b + 1, a + 1)
  }
  const lip = [
    [-0.86, -0.2],
    [-0.49, 0.56],
    [-0.22, 0.67],
    [0, 0.39],
    [0.22, 0.67],
    [0.49, 0.56],
    [0.86, -0.2],
  ]
  for (let i = 0; i < stitches; i++) {
    for (const [y, lift] of lip) vertex(i, y, lift, y === 0 ? 0x503c2d : 0xc1a17c)
    for (let j = 0; j < lip.length - 1; j++) quad(i * lip.length + j, ((i + 1) % stitches) * lip.length + j)
  }
  for (let i = 0; i < stitches; i++) {
    for (let row = 0; row < rows.length; row++) {
      for (const sign of [-1, 1]) {
        for (const t of [-0.42, -0.24, 0.24, 0.42]) {
          const tip = Math.abs(t) > 0.3
          for (let j = -1; j <= 1; j++) {
            const y = sign * (rows[row] + 0.46 * t) + j * (tip ? 0.2 : 0.43)
            const ridge = !tip && !j
            const v = vertex(
              i + 0.5 - row * 0.5 + t,
              y,
              ridge ? 0.81 - row * 0.13 : -0.15,
              ridge ? 0xffedcc : 0x876b52,
            )
            if (t > -0.42 && j < 1) quad(v - 3, v)
          }
        }
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 }))
}

export function createBall() {
  const ball = new T.LOD()
  const cover = ballMaterial()
  const close = new T.Mesh(new T.SphereGeometry(radius / 1000, 56, 36), cover)
  const thread = seam()
  close.add(thread)
  ball.addLevel(close, 0)
  ball.addLevel(new T.Mesh(new T.SphereGeometry(radius / 1000, 24, 16), cover), 3.4, 0.08)
  let previous
  ball.setWear = (wear = 0) => {
    if (wear === previous) return
    previous = wear
    cover.roughness = 0.52 + 0.44 * wear
    cover.color.setRGB(1 - 0.08 * wear, 1 - 0.13 * wear, 1 - 0.21 * wear)
    thread.material.color.setRGB(1 - 0.13 * wear, 1 - 0.19 * wear, 1 - 0.28 * wear)
  }
  ball.setWear()
  return ball
}

// Beyond the small high-resolution shadow map, joint positions drive a
// single batch of soft projected shadows. Smooth mode uses it at both ends.
export function fieldShadows(scene, map) {
  const geometry = new T.BufferGeometry()
  const count = 14 * 14 * 3
  const indices = [],
    uv = []
  for (let i = 0; i < count; i++) {
    const v = i * 4
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3)
    uv.push(0, 0, 1, 0, 1, 1, 0, 1)
  }
  const positions = new T.BufferAttribute(new Float32Array(count * 12), 3)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const mat = new T.MeshBasicMaterial({
    map,
    color: 0x061830,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  mat.forceSinglePass = true
  const shadows = new T.Mesh(geometry, mat)
  shadows.frustumCulled = false
  scene.add(shadows)
  const a = new T.Vector3(),
    b = new T.Vector3()
  let v = 0
  function patch(start, end, radius, lx, lz) {
    const ax = start.x + start.y * lx,
      az = start.z + start.y * lz
    const bx = end.x + end.y * lx,
      bz = end.z + end.y * lz
    let dx = bx - ax,
      dz = bz - az
    const length = Math.hypot(dx, dz)
    if (length < 0.001) {
      dx = radius
      dz = 0
    } else {
      dx *= radius / length
      dz *= radius / length
    }
    positions.setXYZ(v++, ax - dx - dz, 0.017, az - dz + dx)
    positions.setXYZ(v++, ax - dx + dz, 0.017, az - dz - dx)
    positions.setXYZ(v++, bx + dx + dz, 0.017, bz + dz - dx)
    positions.setXYZ(v++, bx + dx - dz, 0.017, bz + dz + dx)
  }
  const bones = {
    thigh: [0.439, 0.15],
    shin: [0.435, 0.126],
    head: [0.125, 0.197],
    'jersey & pelvis': [0.45, 0.27],
    forearm: [0.348, 0.091],
    sleeve: [0.315, 0.119],
    willow: [-0.72, 0.077],
  }
  const axes = [[0.583, -0.458]]
  const lamps = [
    [-0.61, -0.46],
    [0.61, -0.46],
    [0.31, 0.73],
  ]
  return (actors, day, cast) => {
    v = 0
    mat.opacity = day ? 0.255 : 0.094
    for (const player of actors) {
      const root = player.root
      if (!root.visible || (day && cast && player.detailed && root.position.length() < 13)) continue
      root.updateMatrix()
      for (const mesh of root.children) {
        const pair = bones[mesh.name]
        if (!pair) continue
        a.copy(mesh.position).applyMatrix4(root.matrix)
        b.set(0, pair[0] * mesh.scale.y, 0)
          .applyQuaternion(mesh.quaternion)
          .add(mesh.position)
          .applyMatrix4(root.matrix)
        for (const [x, z] of day ? axes : lamps) patch(a, b, pair[1], x, z)
      }
    }
    geometry.setDrawRange(0, 1.5 * v)
    positions.needsUpdate = true
  }
}
