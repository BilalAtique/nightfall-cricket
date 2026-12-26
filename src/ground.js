import * as THREE from 'three'
import { harbourEnd, harbourGap, inlet } from './groundHarbour.js'
import { willowPark } from './groundPark.js'
import { wickets } from './groundWickets.js'
import {
  crowdMap,
  distanceMap,
  glowMap,
  lampMap,
  pavilionMap,
  randomSource,
  skyMap,
  sponsorMap,
  suiteMap,
  turf,
} from './groundArt.js'
import { Batch, Spectators, at, sectors, arc, tau } from './groundKit.js'

function sky(group, day, heritage, harbour) {
  if (!harbour) {
    const skyline = new Batch()
    for (let k = 0; k < sectors; k++)
      skyline.band(k * arc, (k + 1) * arc, 185, -2, 185, 39, 0xffffff, (k * 2) / sectors, 0, 2 / sectors, 1)
    skyline.build(group, heritage ? 'Foot of the hills' : 'City skyline', {
      map: distanceMap(day, heritage),
      alphaTest: 0.48,
    })
  }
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
  return material.map
}

function perimeter(solid, boards, heritage, harbour) {
  for (let i = 0; i < 288; i++) {
    const a = (tau * i) / 288,
      b = (tau * (i + 1)) / 288
    const color = heritage ? [0xfff6dc, 0x14574b][i % 2] : [0xe8f6fe, 0x18cebd, 0x244b9e, 0x244b9e][i % 4]
    solid.band(a, b, 67.89, 0.008, 68, 0.145, color)
    solid.band(a, b, 68, 0.145, 68.15, 0.008, 0x23365d)
    solid.band(a, b, 68.15, 0.008, 68.34, 0.008, 0x354b38)
    if ((heritage && (i + 6) % 24 < 12) || (harbour && inlet((a + b) / 2))) continue
    solid.band(a, b, 72, 0.01, 72.28, 1.07, 0x0d1b31)
    boards.band(a, b, 71.97, 0.09, 72.25, 0.99, 0xffffff, i / 12, 0, 1 / 12, 1)
    solid.band(a, b, 72.28, 1.07, 72.67, 1.07, 0x8791a3)
    solid.band(a, b, 72.67, 1.07, 73.85, 0, 0x354453)
  }
  // Dark sight screens are essential to read the white ball out of the hand.
  for (const a of [0, Math.PI]) {
    const p = (x, y, r = 72.6) => at(a, r, heritage ? y * 0.77 : y, x)
    for (const side of [-1, 1]) {
      const x = 6.8 * side
      solid.quad(p(x, 0), p(x + 0.16 * side, 0), p(x + 0.16 * side, 5.84), p(x, 5.84), 0x6b7583)
      solid.quad(
        p(x, 2.6),
        p(x + 0.11 * side, 2.6),
        p(x + 1.22 * side, 0.4),
        p(x + 0.93 * side, 0.4),
        0x526578,
      )
    }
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

function suites(solid, glass, rand, a, b, r, y, h, day) {
  solid.band(a, b, r, y, r, y + h, 0x122438)
  const shift = Math.floor(rand() * 16)
  for (let j = 0; j < 8; j++) {
    const left = a + ((b - a) * j) / 8,
      right = left + (b - a) / 8 - 0.00125
    const tint = rand() > 0.45 ? 0xffffff : 0xb8c9d6
    glass.band(left, right, r - 0.36, y + 0.18, r - 0.36, y + h - 0.18, tint, (shift + j) / 16, 0, 1 / 16, 1)
    solid.band(left, left + 0.0012, r - 0.55, y + 0.03, r - 0.55, y + 0.79, 0x587285)
  }
  solid.band(a, b, r - 0.64, y + 0.73, r - 0.64, y + 0.79, day ? 0x95a8b6 : 0x7d93ab)
  solid.band(a, b, r - 0.55, y, r - 0.55, y + 0.22, 0x687d90)
  solid.band(a, b, r - 0.55, y + h - 0.21, r - 0.55, y + h - 0.05, 0x1b2740)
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

function stands(group, solid, boards, people, rand, day) {
  pavilion(group, solid)
  const glass = new Batch()
  for (let k = 0; k < sectors; k++) {
    const a = k * arc,
      b = a + arc,
      span = Math.abs(Math.sin(a + arc / 2))
    const pavilion = span < 0.26
    solid.band(a, b, 73.95, -0.25, 73.95, 1.34, 0x30445d)
    solid.band(a, b, 73.95, 1.34, 74.6, 1.34, 0xe2ecf7)
    for (const [r, y] of [
      [73.85, 1.34],
      [85.3, 10.85],
    ]) {
      solid.band(a, b, r, y + 0.44, r, y + 0.49, 0xbac5cd)
      for (let j = 0; j < 6; j++) {
        const t = a + (arc * j) / 6
        solid.band(t, t + 0.0009, r - 0.23, y - 0.08, r - 0.23, y + 0.49, 0x677589)
      }
    }
    tier(solid, people, rand, k, false, day)
    solid.band(a, b, 86.5, 7.2, 86.5, 8.64, 0x233550)
    boards.band(a, b, 86.42, 7.73, 86.42, 8.5, 0xeefaff, k * 0.5, 0, 0.5, 1)
    suites(solid, glass, rand, a, b, 87, 8.6, 1.87, day)
    solid.band(a, b, 85.5, 10.46, 87.55, 10.46, 0x34476a)
    solid.band(a, b, 85.5, 10.46, 85.5, 10.92, 0x798fad)
    solid.band(a, b, 85.45, 10.48, 85.45, 10.57, day ? 0xd1e6ed : 0x88f4ff)
    solid.band(a, b, 85.5, 10.92, 87.55, 10.92, 0x8293aa)
    if (pavilion) {
      suites(solid, glass, rand, a, b, 89.5, 10.9, 2, day)
      suites(solid, glass, rand, a, b, 89, 12.9, 2.2, day)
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
  glass.build(group, 'Members’ suites', { map: suiteMap(day) })
}

function floodlights(group, solid, day, heritage) {
  const lamps = new Batch(),
    halos = new Batch()
  for (let i = 0; i < 8; i++) {
    const angle = ((i + 0.5) * tau) / 8
    if (heritage && Math.abs(Math.sin(angle)) > 0.5) continue
    const h = heritage ? 19.1 : Math.abs(Math.sin(angle)) > 0.5 ? 26.3 : 22.5
    const p = (x, y, r = 101) => at(angle, r - (heritage ? 9 : 0), h + y, x * (heritage ? 0.78 : 1))
    if (heritage) {
      for (const side of [-1, 1]) {
        solid.quad(p(side * 0.9, -19), p(side * 1.31, -19), p(side * 0.89, -2), p(side * 0.52, -2), 0x637080)
        for (let j = 0; j < 8; j++) {
          const y = j * 2 - 18
          solid.quad(
            p(side * 0.89, y),
            p(-side * 0.89, y + 2),
            p(-side * 0.89, y + 2.2),
            p(side * 0.89, y + 0.2),
            0x6b7983,
          )
        }
      }
    }
    for (const sign of [-1, 1]) {
      solid.quad(
        p(sign * (heritage ? 0.61 : 1.7), -6),
        p(sign * (heritage ? 0.9 : 2.12), -6),
        p(sign * 2.9, 1),
        p(sign * 2.55, 1),
        0x667693,
      )
      solid.quad(
        p(sign * (heritage ? 0.88 : 2), -5),
        p(sign * (heritage ? 0.88 : 2), -4.75),
        p(sign * -2.6, -1.3),
        p(sign * -2.6, -1.55),
        0x8192a6,
      )
    }
    // Access catwalk, cable rail and narrow braces around each light bank.
    solid.quad(p(-5.55, -2.05), p(5.55, -2.05), p(5.55, -1.9), p(-5.55, -1.9), 0x697887)
    solid.quad(p(-5.27, 2.31, 100), p(5.27, 2.31, 100), p(5.27, 2.38, 100), p(-5.27, 2.38, 100), 0x5c6a77)
    for (let x = -5.24; x < 5.25; x += 1.49)
      solid.quad(p(x, 1.79, 100), p(x + 0.07, 1.79, 100), p(x + 0.07, 2.36, 100), p(x, 2.36, 100), 0x46566c)
    solid.quad(p(-5.2, -1.86), p(5.2, -1.86), p(5.2, 1.86, 100), p(-5.2, 1.86, 100), 0x3c4e6d)
    lamps.quad(
      p(-5, -1.67, 100.9),
      p(5, -1.67, 100.9),
      p(5, 1.67, 99.9),
      p(-5, 1.67, 99.9),
      day ? 0x8997a1 : 0xffffff,
    )
    if (day) continue
    halos.quad(p(-22, -1.1, 97), p(22, -1.1, 97), p(22, 1.1, 97), p(-22, 1.1, 97), 0x5a7498)
    halos.quad(p(-16, -11, 98), p(16, -11, 98), p(16, 11, 98), p(-16, 11, 98), 0xb4ceff)
    for (const dx of [-2.9, 0, 2.9]) {
      halos.quad(p(dx - 6, -5, 97.9), p(dx + 6, -5, 97.9), p(dx + 6, 5, 97.9), p(dx - 6, 5, 97.9), 0xaed3ff)
    }
  }
  lamps.build(group, 'Floodlight arrays', { map: lampMap(day), fog: day })
  if (day) return null
  const glow = glowMap()
  const bloom = halos.build(group, 'Light spill', {
    map: glow,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    side: THREE.FrontSide,
    opacity: 0.43,
  })
  bloom.renderOrder = 1
  return glow
}

function crowdFlashes(group, glow, rand, heritage, harbour) {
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
        const a = harbour ? harbourGap + rand() * (tau - 2 * harbourGap) : rand() * tau,
          h = rand() * (heritage ? 1.05 : 5.6)
        const upper = !heritage && rand() < 0.5 && Math.abs(Math.sin(a)) > 0.26
        positions.setXYZ(
          i,
          ...at(a, upper ? 86.8 + h * 1.7 : 73.8 + h * 1.91, (upper ? 11.6 : heritage ? 1.09 : 2.1) + h),
        )
        times[i] = time + rand() * 1.9
        positions.needsUpdate = true
      }
      const amount = times[i] > time ? 0 : Math.max(0, 1 - (time - times[i]) / 0.12)
      colors.setXYZ(i, amount, amount, amount)
    }
    colors.needsUpdate = true
  }
}

function pennants(group, solid, heritage) {
  const flags = new Batch()
  const palette = [0x1ec9b4, 0xef7345, 0x2770ef, 0xe8be49]
  for (let k = 0; k < 48; k++) {
    const a = k * arc
    const flank = Math.abs(Math.sin(a))
    if (heritage ? k !== 0 && (flank < 0.85 || k % 2) : flank < 0.23 || k % 6 === 3) continue
    const end = Math.abs(Math.sin(a)) < 0.259
    const y = heritage ? (k === 0 ? 19.1 : 12.87) : end ? 15.25 : 18.25,
      r = heritage ? (k === 0 ? 87 : 83) : end ? 89 : 100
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

export function createGround(scene, { day = false, venue = 'crescent', pitch = 'balanced' } = {}) {
  const group = new THREE.Group()
  const heritage = venue === 'pavilion'
  const harbour = venue === 'harbour'
  group.name = harbour ? 'Harbour End' : heritage ? 'Willow Park' : 'Crescent Oval'
  const solid = new Batch(),
    boards = new Batch(),
    rng = randomSource(620)
  const clouds = sky(group, day, heritage, harbour)
  const field = turf(day, pitch, heritage)
  group.add(field)
  perimeter(solid, boards, heritage, harbour)
  const people = new Spectators()
  let wave
  if (harbour) wave = harbourEnd(group, solid, people, rng, day, tier, suites)
  else if (heritage) willowPark(group, solid, people, rng, day)
  else stands(group, solid, boards, people, rng, day)
  const sway = people.animate(group, crowdMap())
  const glow = floodlights(group, solid, day, heritage || harbour)
  wave ??= pennants(group, solid, heritage)
  const flash = glow && crowdFlashes(group, glow, rng, heritage || harbour, harbour)
  solid.build(group, 'Terraces, pavilions and canopy')
  boards.build(group, 'LED ribbons', { map: sponsorMap() })
  const ends = wickets(group)
  scene.add(group)
  return {
    updateWear: field.updateWear,
    update(clock, elapsedSinceBreakSeconds) {
      clouds.offset.x = clock * (day ? 0.00019 : 0.000065)
      flash?.(clock)
      wave(clock)
      sway(clock)
      ends.update(clock, elapsedSinceBreakSeconds)
    },
    breakWicket: ends.breakWicket,
    resetWickets: ends.resetWickets,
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
