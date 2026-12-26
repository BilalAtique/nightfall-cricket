import * as THREE from 'three'
import {
  crowdMap,
  glowMap,
  lampMap,
  pavilionMap,
  randomSource,
  skyMap,
  sponsorMap,
  stumpMap,
  turf,
} from './groundArt.js'

const tau = 2 * Math.PI
const sectors = 48
const arc = tau / sectors
const at = (a, r, y, tangent = 0) => [
  Math.sin(a) * r + Math.cos(a) * tangent,
  y,
  -Math.cos(a) * r + Math.sin(a) * tangent,
]

// Static details are batched by material. Spectator rows, glass, roof panels
// and trusses need only a few draw calls regardless of the seating capacity.
class Batch {
  pos = []
  color = []
  uv = []
  index = []
  palette = new Map()

  quad(a, b, c, d, tint, u = 0, v = 0, width = 1, height = 1) {
    const n = this.pos.length / 3
    this.pos.push(...a, ...b, ...c, ...d)
    let rgb = this.palette.get(tint)
    if (!rgb) {
      rgb = new THREE.Color(tint).toArray()
      this.palette.set(tint, rgb)
    }
    this.color.push(...rgb, ...rgb, ...rgb, ...rgb)
    this.uv.push(u, v, u + width, v, u + width, v + height, u, v + height)
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  band(a, b, r, y, R, Y, tint, ...uv) {
    this.quad(at(a, r, y), at(b, r, y), at(b, R, Y), at(a, R, Y), tint, ...uv)
  }

  build(group, name, params = {}) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3))
    if (params.map) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.index)
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide,
        vertexColors: true,
        ...params,
      }),
    )
    mesh.name = name
    group.add(mesh)
    return mesh
  }
}

function sky(group, day) {
  const geometry = new THREE.SphereGeometry(1, 96, 48)
  const uv = geometry.attributes.uv
  // Map the upper radian to the cloud panorama, with solid horizon below it.
  for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) - 0.5) * Math.PI)
  const material = new THREE.MeshBasicMaterial({
    map: skyMap(day),
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 mvPosition = vec4(mat3(viewMatrix) * transformed, 1.0);
      gl_Position = (projectionMatrix * mvPosition).xyww;
    `,
    )
  }
  const dome = new THREE.Mesh(geometry, material)
  dome.frustumCulled = false
  dome.renderOrder = 10
  dome.name = day ? 'Summer sky' : 'Blue hour'
  group.add(dome)
}

function perimeter(solid, boards) {
  for (let i = 0; i < 288; i++) {
    const a = (tau * i) / 288,
      b = (tau * (i + 1)) / 288
    const color = [0xe8f6fe, 0x18cebd, 0x244b9e, 0x244b9e][i % 4]
    solid.band(a, b, 67.89, 0.008, 68, 0.145, color)
    solid.band(a, b, 68, 0.145, 68.15, 0.008, 0x23365d)
    solid.band(a, b, 68.15, 0.008, 68.34, 0.008, 0x354b38)
    solid.band(a, b, 72, 0.01, 72.28, 1.07, 0x0d1b31)
    boards.band(a, b, 71.97, 0.09, 72.25, 0.99, 0xffffff, i / 12, 0, 1 / 12, 1)
    solid.band(a, b, 72.28, 1.07, 72.67, 1.07, 0x8791a3)
    solid.band(a, b, 72.67, 1.07, 73.85, 0, 0x354453)
  }
  // Dark sight screens are essential to read the white ball out of the hand.
  for (const a of [0, Math.PI]) {
    const p = (x, y, r = 72.6) => at(a, r, y, x)
    solid.quad(p(-6.8, 0.1), p(6.8, 0.1), p(6.8, 5.6), p(-6.8, 5.6), 0x09121d)
    for (let x = -6.8; x < 6.81; x += 1.36)
      solid.quad(p(x, 1, 72.58), p(x + 0.034, 1, 72.58), p(x + 0.034, 5.6, 72.58), p(x, 5.6, 72.58), 0x2a3749)
    solid.quad(p(-6.8, 5.6), p(6.8, 5.6), p(6.8, 5.69), p(-6.8, 5.69), 0xa1aec1)
  }
}

function tier(solid, people, rand, k, upper, day) {
  const a = k * arc,
    b = a + arc
  const rows = upper ? 17 : 16,
    h = upper ? 0.432 : 0.374
  const r0 = upper ? 87.5 : 74.6,
    y0 = upper ? 10.85 : 1.25
  const roofShade = upper && Math.abs(Math.sin(a + arc / 2)) > 0.49
  // Sun faces the stands at the far end. A high roof shades the top rows
  // while direct sunlight reaches the lower seats and exposed stair treads.
  const facing = 0.79 * Math.sin(a + arc / 2) + 0.62 * Math.cos(a + arc / 2)
  const daylight = 0.69 + 0.25 * facing
  const bank = (k + (upper ? 3 : 0)) % 7
  const tint = [0x9dc6ff, 0xe9f2ff, 0xd6eeff, 0x9fcafb, 0xf0dee3, 0xc2e0ff, 0xffdaca][bank]
  const tunnel = (k + (upper ? 0 : 2)) % 4 === 0
  for (let i = 0; i < rows; i++) {
    const r = r0 + 0.74 * i,
      y = y0 + h * i
    // Stepped seating with a separate strip of standing figures per row.
    const margin = tunnel && i >= 4 && i <= 9 ? 0.019 : 0.0065
    solid.band(a, b, r, y - 0.08, r, y + h, 0x233b58)
    solid.band(a, b, r, y + h, r + 0.74, y + h, 0x304663)
    solid.band(a, a + margin, r - 0.025, y - 0.09, r - 0.025, y + h, i % 3 ? 0x455772 : 0x778b9c)
    solid.band(
      a,
      a + margin,
      r - 0.025,
      y + h + 0.01,
      r + 0.74,
      y + h + 0.01,
      day && !roofShade ? 0xc7c9cc : 0x66788a,
    )
    const row = Math.floor(rand() * 8)
    const count = Math.round(((arc - margin) * r) / 0.53)
    const intensity = day
      ? daylight * (roofShade && i > 3 + facing * 6 ? 0.36 : 1)
      : (upper ? 0.46 : 0.6) - (i / rows) * (roofShade ? 0.36 : 0.26)
    const color = new THREE.Color(tint).multiplyScalar(intensity * (0.74 + rand() * 0.26))
    people.band(
      a + margin,
      b,
      r - 0.065,
      y,
      r - 0.065,
      y + 1.03,
      color.getHex(),
      Math.floor(rand() * 32) / 32,
      row / 8,
      count / 32,
      1 / 8,
    )
  }
  if (tunnel) {
    const r = r0 + 3.35,
      y = y0 + 4.8 * h
    solid.band(a - 0.011, a + 0.021, r, y, r, y + 2, 0x0e1e32)
    solid.band(a - 0.011, a + 0.021, r - 0.02, y + 2, r - 0.02, y + 2.19, 0x74839b)
    solid.band(a - 0.001, a + 0.012, r - 0.04, y + 1.73, r - 0.04, y + 1.97, 0x88ffe1)
    for (const offset of [-0.011, 0.021]) {
      solid.quad(
        at(a + offset, r, y),
        at(a + offset, r + 3, y + 1.3),
        at(a + offset, r + 3, y + 2.3),
        at(a + offset, r, y + 2.19),
        0x788a99,
      )
    }
  }
}

function suites(solid, rand, a, b, r, y, h, day) {
  const paneColors = day
    ? [0x4e7c9a, 0x346585, 0x82afc5, 0x5b8eae, 0x285076, 0x4c7393]
    : [0x15293e, 0x294561, 0xba9871, 0x567083, 0x1b3550, 0x354c6b]
  solid.band(a, b, r, y, r, y + h, 0x122438)
  for (let j = 0; j < 8; j++) {
    const left = a + ((b - a) * j) / 8,
      right = left + (b - a) / 8 - 0.0016
    const color = paneColors[Math.floor(rand() * paneColors.length)]
    solid.band(left, right, r - 0.24, y + 0.18, r - 0.24, y + h - 0.18, color)
    solid.band(left, right, r - 0.26, y + h * 0.52, r - 0.26, y + h * 0.57, 0x273952)
    solid.band(left, right, r - 0.27, y + h - 0.25, r - 0.27, y + h - 0.16, day ? 0xadc6d3 : 0xfbe2bb)
    if (rand() > 0.35) {
      const x = left + 0.003
      solid.band(x, x + 0.005, r - 0.31, y + 0.19, r - 0.31, y + 0.63, 0x223b4b)
      solid.band(x + 0.001, x + 0.004, r - 0.31, y + 0.63, r - 0.31, y + 0.89, 0x223b4b)
    }
  }
  solid.band(a, b, r - 0.38, y, r - 0.38, y + 0.2, 0x677990)
}

function roof(solid, k, day) {
  const a = k * arc,
    b = a + arc
  const rise = (t) => 18.25 + 2.35 * Math.sin(t) ** 2
  const shell = day
    ? [0x7890a1, 0x94aab7, 0xc8d4d8, 0xb1c1cd, 0x8199a8, 0x6a8395]
    : [0x586e8b, 0x69829d, 0x8295a9, 0x8195ac, 0x6d83a0, 0x435d7b]
  // Tensioned shells, lit leading edges and exposed cantilever braces.
  for (let j = 0; j < 6; j++) {
    const left = a + (j * arc) / 6,
      right = left + arc / 6
    const y = rise(left) + 0.67 * Math.sin((j * Math.PI) / 6)
    const Y = rise(right) + 0.67 * Math.sin(((j + 1) * Math.PI) / 6)
    solid.quad(at(left, 88, y), at(right, 88, Y), at(right, 104, 19.5), at(left, 104, 19.5), shell[j])
    solid.quad(at(left, 88, y), at(right, 88, Y), at(right, 88, Y + 0.33), at(left, 88, y + 0.33), 0xc5d8e3)
    solid.quad(
      at(left, 87.98, y - 0.11),
      at(right, 87.98, Y - 0.11),
      at(right, 87.98, Y),
      at(left, 87.98, y),
      0xe7fcff,
    )
    solid.quad(
      at(left, 88, y - 0.14),
      at(left + 0.0015, 88, y - 0.14),
      at(left + 0.0015, 103, 19.42),
      at(left, 103, 19.42),
      0x273957,
    )
  }
  const support = (angle) => {
    const y = rise(angle)
    solid.band(angle - 0.0016, angle + 0.0016, 100, 17, 100, y + 4.3, 0x94aabb)
    solid.band(angle - 0.0023, angle + 0.0023, 88, y + 0.34, 100, y + 4.3, 0xb9cddb)
    solid.band(angle - 0.0012, angle + 0.0012, 104, 19.5, 100, y + 4.3, 0xacbaca)
  }
  support(a)
  if (Math.abs(Math.sin(b + arc / 2)) <= 0.5) support(b)
  solid.quad(
    at(a, 100, rise(a) + 4.3),
    at(b, 100, rise(b) + 4.3),
    at(b, 100, rise(b) + 4.39),
    at(a, 100, rise(a) + 4.39),
    0x879fbd,
  )
}

function pavilion(group, solid) {
  const signs = new Batch()
  for (const a of [0, Math.PI]) {
    const p = (x, y, r = 85.3) => at(a, r, y, x)
    signs.quad(p(-11.2, 15.45), p(11.2, 15.45), p(11.2, 17.55), p(-11.2, 17.55), 0xffffff)
    solid.quad(p(-11.2, 17.55), p(11.2, 17.55), p(11.2, 17.76), p(-11.2, 17.76), 0x9eadbe)
    for (const side of [1, -1]) {
      solid.quad(
        p(side * 11.2, 15.45),
        p(side * 21, 15.45),
        p(side * 21, 15.68),
        p(side * 11.2, 17.76),
        0x334b6c,
      )
      solid.quad(
        p(side * 11.2, 17.55, 85.2),
        p(side * 21, 15.47, 85.2),
        p(side * 21, 15.68, 85.2),
        p(side * 11.2, 17.76, 85.2),
        0x9eadbe,
      )
    }
  }
  signs.build(group, 'Pavilion fascia', { map: pavilionMap() })
}

function stands(group, solid, boards, rand, day) {
  const people = new Batch()
  pavilion(group, solid)
  for (let k = 0; k < sectors; k++) {
    const a = k * arc,
      b = a + arc,
      span = Math.abs(Math.sin(a + arc / 2))
    const pavilion = span < 0.26
    solid.band(a, b, 73.95, -0.25, 73.95, 1.34, 0x30445d)
    solid.band(a, b, 73.95, 1.34, 74.6, 1.34, 0xe2ecf7)
    tier(solid, people, rand, k, false, day)
    solid.band(a, b, 86.5, 7.2, 86.5, 8.64, 0x233550)
    boards.band(a, b, 86.42, 7.73, 86.42, 8.5, 0xeefaff, k * 0.5, 0, 0.5, 1)
    suites(solid, rand, a, b, 87, 8.6, 1.87, day)
    solid.band(a, b, 85.5, 10.46, 87.55, 10.46, 0x34476a)
    solid.band(a, b, 85.5, 10.46, 85.5, 10.92, 0x798fad)
    solid.band(a, b, 85.45, 10.48, 85.45, 10.57, day ? 0xd1e6ed : 0x88f4ff)
    solid.band(a, b, 85.5, 10.92, 87.55, 10.92, 0x8293aa)
    if (pavilion) {
      suites(solid, rand, a, b, 89.5, 10.9, 2, day)
      suites(solid, rand, a, b, 89, 12.9, 2.2, day)
      solid.band(a, b, 87.8, 12.82, 87.8, 13.2, 0x6c859e)
      solid.band(a, b, 86.5, 15.1, 93, 15.1, 0x526585)
      solid.band(a, b, 86.5, 15.1, 86.5, 15.68, 0xd8e5f1)
      solid.band(a, b, 86.45, 15.17, 86.45, 15.33, 0xebfcff)
      solid.band(a, a + 0.004, 88.32, 10.9, 88.32, 15.15, 0x768898)
    } else {
      tier(solid, people, rand, k, true, day)
      solid.band(a, b, 100.1, 18, 100.1, 19.1, 0x273c59)
      solid.band(a, b, 100.1, 19.1, 100.1, 19.31, 0x94acc8)
      if (span > 0.5) roof(solid, k, day)
    }
  }
  people.build(group, 'Spectators', { map: crowdMap(), alphaTest: 0.42 })
}

function floodlights(group, solid, day) {
  const lamps = new Batch(),
    halos = new Batch()
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.5) * tau) / 8
    const h = Math.abs(Math.sin(angle)) > 0.5 ? 26.3 : 22.5
    const p = (x, y, r = 101) => at(angle, r, h + y, x)
    for (const sign of [-1, 1]) {
      solid.quad(p(sign * 1.7, -6), p(sign * 2.12, -6), p(sign * 2.9, 1), p(sign * 2.55, 1), 0x667693)
      solid.quad(p(sign * 2, -5), p(sign * 2, -4.75), p(sign * -2.6, -1.3), p(sign * -2.6, -1.55), 0x8192a6)
    }
    solid.quad(p(-5.2, -1.86), p(5.2, -1.86), p(5.2, 1.86, 100), p(-5.2, 1.86, 100), 0x3c4e6d)
    lamps.quad(
      p(-5, -1.67, 100.9),
      p(5, -1.67, 100.9),
      p(5, 1.67, 99.9),
      p(-5, 1.67, 99.9),
      day ? 0x8997a1 : 0xffffff,
    )
    if (day) continue
    halos.quad(p(-16, -11, 98), p(16, -11, 98), p(16, 11, 98), p(-16, 11, 98), 0xb4ceff)
    for (const dx of [-2.9, 0, 2.9]) {
      halos.quad(p(dx - 6, -5, 97.9), p(dx + 6, -5, 97.9), p(dx + 6, 5, 97.9), p(dx - 6, 5, 97.9), 0xaed3ff)
    }
  }
  lamps.build(group, 'Floodlight arrays', { map: lampMap(), fog: day })
  if (day) return null
  const glow = glowMap()
  const bloom = halos.build(group, 'Light spill', {
    map: glow,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.FrontSide,
    opacity: 0.56,
  })
  bloom.renderOrder = 1
  return glow
}

function crowdFlashes(group, glow, rand) {
  const count = 19,
    geometry = new THREE.BufferGeometry()
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', colors)
  const flashes = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 1.6,
      map: glow,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
    }),
  )
  flashes.frustumCulled = false
  flashes.name = 'Cameras'
  group.add(flashes)
  // Every point must be placed in a spectator row on the very first frame.
  const times = new Array(count).fill(-Infinity)
  return (time) => {
    for (let i = 0; i < count; i++) {
      if (time - times[i] > 0.12 || times[i] - time > 2) {
        const a = rand() * tau,
          h = rand() * 5.6
        const upper = rand() < 0.5 && Math.abs(Math.sin(a)) > 0.26
        positions.setXYZ(i, ...at(a, upper ? 86.8 + h * 1.7 : 73.8 + h * 1.91, (upper ? 11.6 : 2.1) + h))
        times[i] = time + rand() * 1.9
        positions.needsUpdate = true
      }
      const amount = times[i] > time ? 0 : Math.max(0, 1 - (time - times[i]) / 0.12)
      colors.setXYZ(i, amount, amount, amount)
    }
    colors.needsUpdate = true
  }
}

function pennants(group, solid) {
  const flags = new Batch()
  const palette = [0x1ec9b4, 0xef7345, 0x2770ef, 0xe8be49]
  for (let k = 0; k < 48; k++) {
    const a = k * arc
    if (Math.abs(Math.sin(a)) < 0.23) continue
    const end = Math.abs(Math.sin(a)) < 0.259
    const y = end ? 15.25 : 18.25,
      r = end ? 89 : 100
    const p = (x, h) => at(a, r, y + h, x)
    solid.quad(p(-0.057, 0), p(0.057, 0), p(0.057, 3.15), p(-0.057, 3.15), 0xaabfd8)
    for (let i = 0; i < 6; i++) {
      const x = i * 0.36
      flags.quad(
        p(x, 1.89),
        p(x + 0.36, 1.89),
        p(x + 0.36, 3.06),
        p(x, 3.06),
        i === 1 ? 0xffffff : palette[k % 4],
      )
    }
  }
  const mesh = flags.build(group, 'Pennants')
  const position = mesh.geometry.attributes.position
  const base = position.array.slice()
  position.setUsage(THREE.DynamicDrawUsage)
  return (t) => {
    for (let i = 0; i < position.count; i++) {
      const k = Math.floor(i / 24),
        s = Math.floor((i % 24) / 4) + (i % 4 === 1 || i % 4 === 2 ? 1 : 0)
      position.setY(i, base[i * 3 + 1] + s * (0.035 * Math.sin(t * 4.3 + k * 1.3 - s * 0.71) - 0.012))
      position.setZ(i, base[i * 3 + 2] + s * 0.04 * Math.cos(t * 4.3 + k * 1.3 - s * 0.71))
    }
    position.needsUpdate = true
  }
}

function wicket(group, end, stumpGeo, stumpTexture, bailGeo) {
  const wood = new THREE.MeshLambertMaterial({ map: stumpTexture })
  const lights = new THREE.MeshLambertMaterial({ color: 0xffefc7 })
  const parts = new THREE.Group()
  parts.position.z = end * 10.06
  parts.name = end === 1 ? 'Striker’s wicket' : 'Non-striker’s wicket'
  group.add(parts)
  const add = (geometry, material, x, y) => {
    const obj = new THREE.Mesh(geometry, material)
    obj.position.set(x, y, 0)
    obj.castShadow = true
    parts.add(obj)
    return obj
  }
  const stumps = [-1, 0, 1].map((side) => add(stumpGeo, wood, side * 0.09525, 0))
  const bails = [-1, 1].map((side) => add(bailGeo, lights, side * 0.047625, 0.716))
  const clear = () => {
    wood.emissive.setHex(0)
    lights.emissive.setHex(0)
    stumps.forEach((obj) => obj.rotation.set(0, 0, 0))
    bails.forEach((obj, i) => {
      obj.rotation.set(0, 0, 0)
      obj.position.set((i - 0.5) * 0.09525, 0.716, 0)
    })
  }
  const tumble = (elapsed) => {
    const t = Math.max(elapsed, 0)
    const flash = Math.max(0, 1 - t * 0.5) * (Math.cos(t * 30) > -0.4 ? 1 : 0.5)
    wood.emissive.setRGB(flash, 0.013 * flash, 0.006 * flash)
    lights.emissive.setRGB(2 * flash, 0.08 * flash, 0.02 * flash)
    stumps[1].rotation.x = end * Math.min(1.54, t * 6)
    stumps[0].rotation.x = end * Math.min(0.29, t * 3)
    stumps[0].rotation.z = Math.min(0.15, t * 1.5)
    for (let i = 0; i < 2; i++) {
      const obj = bails[i],
        side = i * 2 - 1,
        vy = 2.55 + i * 0.69
      const impact = (vy + Math.sqrt(vy * vy + 2 * 9.81 * 0.7)) / 9.81
      const post = Math.min(0.34, Math.max(0, t - impact)),
        airborne = Math.min(t, impact)
      const spin = airborne + post * 0.4
      const lift = 0.716 + vy * airborne - 4.905 * airborne * airborne + post * (1.67 - 4.905 * post)
      obj.position.set(side * (0.047625 + spin * (0.94 - i * 0.18)), lift, end * spin * (1.36 + i * 0.81))
      const finalRoll = Math.round((24 * (impact + 0.34 * 0.4)) / Math.PI) * Math.PI
      const roll = post < 0.21 ? 24 * spin : THREE.MathUtils.lerp(24 * spin, finalRoll, (post - 0.21) / 0.13)
      obj.rotation.set(roll, side * spin * 13, 0)
    }
  }
  return { clear, tumble }
}

export function createGround(scene, { day = false } = {}) {
  const group = new THREE.Group()
  group.name = 'Crescent Oval'
  const solid = new Batch(),
    boards = new Batch(),
    rng = randomSource(620)
  sky(group, day)
  group.add(turf(day))
  perimeter(solid, boards)
  stands(group, solid, boards, rng, day)
  const glow = floodlights(group, solid, day)
  const wave = pennants(group, solid)
  const flash = glow && crowdFlashes(group, glow, rng)
  solid.build(group, 'Terraces, pavilions and canopy')
  boards.build(group, 'LED ribbons', { map: sponsorMap() })
  const post = new THREE.CylinderGeometry(0.019, 0.019, 0.711, 12).translate(0, 0.3555, 0)
  const badge = stumpMap()
  // A turned bail has two narrow spigots resting on the neighbouring stumps.
  const bail = new THREE.LatheGeometry(
    [
      [0, -0.055],
      [0.005, -0.055],
      [0.005, -0.027],
      [0.013, -0.025],
      [0.013, 0.025],
      [0.005, 0.027],
      [0.005, 0.055],
      [0, 0.055],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    10,
  ).rotateZ(Math.PI / 2)
  const ends = [1, -1].map((end) => wicket(group, end, post, badge, bail))
  scene.add(group)
  let broken = null,
    clock = 0,
    impactTime = 0
  return {
    update(timeSeconds) {
      clock = timeSeconds
      flash?.(clock)
      wave(clock)
      if (broken) broken.tumble(clock - impactTime)
    },
    breakWicket(end = 1) {
      const target = ends[end === -1 ? 1 : 0]
      if (broken === target) return
      broken = target
      impactTime = clock
      broken.tumble(0)
    },
    resetWickets() {
      broken = null
      ends.forEach((w) => w.clear())
    },
    dispose() {
      group.removeFromParent()
      // The two wickets share geometry and maps. The flash and the light
      // spill share a texture as well. Dispose each resource exactly once.
      const owned = new Set()
      group.traverse(({ geometry, material }) => {
        if (geometry) owned.add(geometry)
        if (material) owned.add(material)
        if (material?.map) owned.add(material.map)
      })
      group.clear()
      for (const resource of owned) resource.dispose()
    },
  }
}
