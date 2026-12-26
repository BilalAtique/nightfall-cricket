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

export function ballMaterial() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fffdf6'
  ctx.fillRect(0, 0, 512, 256)
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = 'rgba(80,48,8,' + Math.random() * 0.09 + ')'
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 1.5, 1.5)
  }
  ctx.fillStyle = '#554538'
  ctx.fillRect(0, 127, 512, 2)
  for (const j of [-3, -2, -1, 1, 2, 3]) {
    ctx.lineWidth = 1.8
    ctx.strokeStyle = '#94795a'
    ctx.beginPath()
    for (let i = 0; i < 512; i += 8) {
      ctx.moveTo(i, 128 + j * 4)
      ctx.lineTo(i + 5.5, 128 + j * 4 + Math.sign(j))
    }
    ctx.stroke()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, roughness: 0.36, emissive: 0x494b51 })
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
