// Willow Park is a smaller heritage ground with grass banks beyond the rope,
// two covered side stands and a members' pavilion at the northern end.
import { Batch, at, arc, sectors, tau } from './groundKit.js'
import { canvas, texture, layer, randomSource } from './groundArt.js'

function woodlandMap() {
  const w = 1024,
    h = 512,
    ctx = canvas(w, h)
  const rand = randomSource(788),
    image = ctx.createImageData(w, h)
  const leaves = image.data,
    grain = new Float32Array(w * h)
  layer(grain, w, h, 30, 16, 0.66, rand)
  layer(grain, w, h, 99, 51, 0.52, rand)
  layer(grain, w, h, 268, 136, 0.56, rand)
  for (const cx of [256, 768]) {
    const tall = cx > 512
    for (let branch = 0; branch < 136; branch++) {
      const angle = rand() * tau,
        radius = Math.sqrt(rand())
      const x = cx + Math.cos(angle) * radius * (tall ? 116 : 174)
      const y = 214 + Math.sin(angle) * radius * (tall ? 164 : 142)
      const r = 20 + rand() * 37
      const sunlight = 0.68 + rand() * 0.65
      for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(h, y + r); j++) {
        for (let i = Math.floor(x - r); i < x + r; i++) {
          const p = j * w + i,
            dx = (i - x) / r,
            dy = (j - y) / r
          const d = dx * dx + dy * dy,
            noise = grain[p]
          const fill = 1 - d + 0.65 * noise
          if (fill < 0.15 || fill + rand() * 0.32 < 0.43) continue
          const light = Math.max(
            0.04,
            (0.67 - dy * 0.33 - dx * 0.19 + noise * 0.55 + rand() * 0.56 - j * 0.0016) * sunlight,
          )
          const k = p * 4
          leaves[k] = 13 + light * 79
          leaves[k + 1] = 36 + light * 90
          leaves[k + 2] = 26 + light * 22 + rand() * 14
          leaves[k + 3] = 255
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  for (const x of [256, 768]) {
    for (let side = -2; side <= 2; side++) {
      ctx.strokeStyle = side === 0 ? '#54483f' : '#433931'
      ctx.lineWidth = side === 0 ? 28 : 12
      ctx.beginPath()
      ctx.moveTo(x, side === 0 ? h : 408)
      ctx.lineTo(x, 380)
      ctx.lineTo(x + side * 24, 323)
      ctx.lineTo(x + side * 55, 246)
      ctx.stroke()
    }
  }
  return texture(ctx)
}

function woods(group, day) {
  const trees = new Batch()
  const rand = randomSource(9821)
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 54; i++) {
      const a = (tau * (i + rand() * 0.64)) / 54,
        flank = Math.abs(Math.sin(a))
      const r = 105 + row * 13 + rand() * 8
      const h = (13 + rand() * 11 + row * 1.8) * (flank < 0.23 && Math.cos(a) > 0 ? 0.55 : 1)
      const width = h * (0.7 + rand() * 0.57)
      const color = day
        ? [0xe2f2d9, 0xb5cdcf, 0xc6d4b7, 0xdde3c5, 0xfffdde]
        : [0x354775, 0x516198, 0x294168, 0x374966, 0x375870]
      const u = rand() < 0.5 ? 0 : 0.5
      trees.quad(
        at(a, r, -0.1, -width * 0.5),
        at(a, r, -0.1, width * 0.5),
        at(a, r, h, width * 0.5),
        at(a, r, h, -width * 0.5),
        color[Math.floor(rand() * color.length)],
        u,
        0,
        0.5,
        1,
      )
    }
  }
  // The understorey also masks the gaps between tree trunks at low angles.
  for (let i = 0; i < 138; i++) {
    const a = (i * tau) / 138,
      r = 97 + rand() * 6,
      h = 5 + rand() * 4
    trees.quad(
      at(a, r, 1, -6),
      at(a, r, 1, 6),
      at(a, r, h, 6),
      at(a, r, h, -6),
      day ? 0xabc180 : 0x536491,
      0,
      0.33,
      0.5,
      0.67,
    )
  }
  trees.build(group, 'Willows and oaks', { map: woodlandMap(), alphaTest: 0.49 })
}

function brickMap() {
  const ctx = canvas(384, 256),
    rand = randomSource(934)
  ctx.fillStyle = '#bd8a73'
  ctx.fillRect(0, 0, 384, 256)
  for (let y = 0; y < 32; y++) {
    for (let x = -1; x < 16; x++) {
      ctx.fillStyle = ['#ad5944', '#985141', '#984430', '#b86653', '#b2583f', '#964f3d'][
        Math.floor(rand() * 6)
      ]
      ctx.fillRect(x * 24 + 12 * (y % 2), y * 8, 23, 7)
    }
  }
  return texture(ctx, true)
}

function clockMap(day) {
  const ctx = canvas(256, 256)
  ctx.translate(128, 128)
  for (const [r, color] of [
    [126, '#20292b'],
    [117, '#ba9760'],
    [109, day ? '#f7f6e8' : '#ffe8aa'],
  ]) {
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, tau)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.fillStyle = '#242623'
  for (let i = 0; i < 60; i++) {
    ctx.fillRect(-2, -104, 4, i % 5 === 0 ? 18 : 6)
    ctx.rotate(tau / 60)
  }
  ctx.rotate(day ? 0.92 : 2.9)
  ctx.fillRect(-6, -68, 12, 74)
  ctx.rotate(day ? 1.6 : 0.83)
  ctx.fillRect(-4, -92, 8, 97)
  return texture(ctx)
}

function brassName() {
  const ctx = canvas(1152, 96)
  ctx.fillStyle = '#113635'
  ctx.fillRect(0, 0, 1152, 96)
  ctx.fillStyle = '#f1d397'
  ctx.fillRect(0, 4, 1152, 3)
  ctx.fillRect(0, 89, 1152, 3)
  ctx.font = 'bold 69px serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('W I L L O W   P A R K', 576, 52, 1060)
  return texture(ctx)
}

// Straight front elevation. Balconies project toward the wicket, with deeper
// glazing behind them and separate white-painted timber and brick courses.
function members(group, solid, people, rand, day) {
  const masonry = new Batch(),
    fixture = new Batch(),
    signs = new Batch()
  const trim = day ? 0xf4efdf : 0xd0c5ac,
    stone = day ? 0xddcebb : 0xb6a391
  const copper = day ? 0x386257 : 0x2a454a,
    slate = day ? 0x405366 : 0x203346
  const iron = day ? 0x253647 : 0x101e30
  const p = (x, y, r) => [x, y, -r]
  function panel(x, y, w, h, r, color, batch = solid, s = 1, t = 1) {
    batch.quad(p(x, y, r), p(x + w, y, r), p(x + w, y + h, r), p(x, y + h, r), color, 0, 0, s, t)
  }
  function brick(x, y, w, h, r) {
    panel(x, y, w, h, r, day ? 0xfffcf8 : 0xc2b5b2, masonry, w / 4, h / 2.56)
    for (const sign of [-1, 1]) {
      const side = x + (sign + 1) * 0.5 * w
      masonry.quad(
        p(side, y, r),
        p(side, y, r + 6),
        p(side, y + h, r + 6),
        p(side, y + h, r),
        day ? 0xbfc2c6 : 0x788296,
        0,
        0,
        1.5,
        h / 2.56,
      )
    }
    panel(x, y + h - 0.39, w, 0.39, r - 0.02, day ? 0x703f36 : 0x4b2c2d)
    panel(x - 0.14, y + h - 0.1, w + 0.28, 0.27, r - 0.15, trim)
  }
  function window(x, y, r, width = 1.46, h = 2.13) {
    panel(x - 0.14, y - 0.07, width + 0.28, h + 0.2, r, stone)
    const light = day ? [0x3b6576, 0x254855, 0x366277] : [0xa37045, 0xffd494, 0x564838, 0xeeaa67]
    const color = light[Math.floor(rand() * light.length)]
    panel(x, y, width, h, r - 0.03, color)
    panel(x + 0.5 * width - 0.05, y, 0.1, h, r - 0.05, iron)
    panel(x, y + h * 0.61, width, 0.12, r - 0.05, iron)
    panel(x - 0.23, y - 0.16, width + 0.46, 0.18, r - 0.18, trim)
    panel(x - 0.18, y + h, width + 0.36, 0.14, r - 0.15, trim)
  }
  function roof(x, y, w, r, rise) {
    const m = x + w * 0.5
    panel(x, y - 0.74, w, 0.77, r + 0.02, day ? 0x5d4034 : 0x2f2021)
    for (const u of [x, x + w]) {
      solid.quad(p(u, y - 0.74, r), p(u, y - 0.74, r + 6), p(u, y, r + 6), p(u, y, r), 0x303236)
    }
    panel(x, y - 0.31, w, 0.31, r - 0.07, stone)
    solid.quad(
      p(x, y, r),
      p(x + w, y, r),
      p(m + w * 0.16, y + rise, r + 3),
      p(m - w * 0.16, y + rise, r + 3),
      slate,
    )
    solid.quad(p(m - w * 0.16, y + rise, r + 3), p(x, y, r), p(x, y, r + 6), p(m, y + rise, r + 3), 0x182735)
    solid.quad(
      p(m + w * 0.16, y + rise, r + 3),
      p(x + w, y, r),
      p(x + w, y, r + 6),
      p(m, y + rise, r + 3),
      0x293846,
    )
    for (let i = 0; i < 10; i++) {
      const u = i / 10,
        v = u + 0.018
      solid.quad(
        p(x + w * 0.34 * u, y + rise * u, r + 3 * u - 0.04),
        p(x + w - w * 0.34 * u, y + rise * u, r + 3 * u - 0.04),
        p(x + w - w * 0.34 * v, y + rise * v, r + 3 * v - 0.04),
        p(x + w * 0.34 * v, y + rise * v, r + 3 * v - 0.04),
        0x152837,
      )
    }
    panel(x, y, w, 0.17, r - 0.1, trim)
    solid.quad(
      p(x, y - 0.74, r + 0.02),
      p(x + w, y - 0.74, r + 0.02),
      p(x + w, y - 0.74, r + 6),
      p(x, y - 0.74, r + 6),
      0x402f28,
    )
  }
  function balustrade(x, y, w, r) {
    panel(x - 0.15, y, w + 0.3, 0.38, r, trim)
    panel(x, y + 0.94, w, 0.11, r, trim)
    panel(x, y + 0.86, w, 0.08, r, iron)
    for (let u = x; u < x + w; u += 0.31) panel(u, y + 0.31, 0.103, 0.63, r, stone)
  }
  brick(-22.5, 0, 45, 11.15, 88)
  for (const y of [1.6, 4.96, 8.25]) {
    panel(-22.4, y - 0.45, 44.8, 2.95, 87.9, day ? 0x67372c : 0x46292a)
    for (let j = -6; j < 6; j++) {
      const x = j * 3.54
      window(x + 0.47, y, 87.8, 2.19)
      panel(x - 0.11, y - 0.39, 0.27, 3.3, 85.25, trim)
      panel(x - 0.28, y + 2.34, 0.6, 0.39, 85.22, stone)
      for (const sign of [-1, 1]) {
        solid.quad(
          p(x, y + 1.58, 85.24),
          p(x + sign * 0.83, y + 2.54, 85.24),
          p(x + sign * 1.04, y + 2.54, 85.24),
          p(x, y + 1.78, 85.24),
          stone,
        )
      }
    }
    balustrade(-22.4, y - 0.61, 44.8, 85.08)
    for (let i = -4; i < 4; i++) {
      const x = i * 5.5
      people.quad(
        p(x, y - 0.22, 85.6),
        p(x + 5.5, y - 0.22, 85.6),
        p(x + 5.5, y + 0.83, 85.6),
        p(x, y + 0.83, 85.6),
        day ? 0xd2c6ad : 0x87859b,
        rand(),
        Math.floor(rand() * 8) / 8,
        10 / 32,
        1 / 8,
      )
    }
  }
  roof(-22.8, 11.38, 45.6, 84.9, 2.3)
  for (const centre of [-20.3, 20.3]) {
    brick(centre - 2.55, 0.6, 5.1, 11.7, 83.7)
    for (const y of [1.7, 5.42, 9.1]) {
      window(centre - 1.99, y, 83.6)
      window(centre + 0.53, y, 83.6)
      panel(centre - 2.6, y + 2.57, 5.2, 0.18, 83.54, stone)
    }
    roof(centre - 2.99, 12.6, 5.98, 83.18, 2.91)
    panel(centre - 0.085, 15.2, 0.17, 2.03, 86, iron)
  }
  // Octagonal copper cupola above the clock tower.
  brick(-3.16, 9.52, 6.32, 5.59, 84.6)
  for (const side of [-1, 1]) panel(side * 2.82 - 0.17, 10.8, 0.34, 4.4, 84.48, stone)
  panel(-1.7, 11.51, 3.4, 3.4, 84.3, 0xffffff, fixture)
  panel(-7.37, 10.01, 14.74, 1.35, 83.23, 0xffffff, signs)
  for (let i = 0; i < 12; i++) {
    const span = tau / 12,
      a = i * span,
      b = a + span
    const q = (angle, r, y) => p(Math.sin(angle) * r, y, 87.36 - Math.cos(angle) * r)
    const color = [0x416958, 0x2e524f, copper, 0x28484c][i % 4]
    solid.quad(q(a, 3.85, 15.24), q(b, 3.85, 15.24), q(b, 2.33, 16.85), q(a, 2.33, 16.85), color)
    solid.quad(q(a, 2.33, 16.85), q(b, 2.33, 16.85), q(b, 1.89, 17.1), q(a, 1.89, 17.1), copper)
    solid.quad(q(a, 1.89, 17.1), q(b, 1.89, 17.1), q(b, 1.89, 18), q(a, 1.89, 18), i % 2 ? iron : trim)
    solid.quad(q(a, 2.12, 18), q(b, 2.12, 18), q(b, 0.1, 19.46), q(a, 0.1, 19.46), color)
  }
  panel(-0.065, 19, 0.13, 2.96, 87, stone)
  masonry.build(group, 'Brickwork', { map: brickMap() })
  fixture.build(group, 'Pavilion clock', { map: clockMap(day), alphaTest: 0.4 })
  signs.build(group, 'Members’ enclosure', { map: brassName() })
}

function gallery(solid, people, rand, k, rows, day) {
  const a = k * arc,
    b = a + arc
  const roofed = rows >= 13
  const step = roofed ? 0.43 : 0.29
  for (let i = 0; i < rows; i++) {
    const r = 74.6 + i * 0.79,
      y = 0.66 + i * step
    solid.band(a, b, r, y - 0.08, r, y + step, roofed ? 0x1e3543 : 0x3f6137)
    solid.band(a, b, r, y + step, r + 0.8, y + step, roofed ? 0x6b7a78 : 0x7c9b54)
    solid.band(a, a + 0.007, r - 0.01, y, r - 0.01, y + step, roofed ? 0xe2dfc5 : 0xbbac95)
    const intensity = day ? (roofed && i > 7 ? 0x7f8b9c : 0xd6d6c8) : 0x9396ad
    people.band(
      a + 0.008,
      b,
      r - 0.06,
      y,
      r - 0.06,
      y + 1.04,
      intensity,
      rand(),
      Math.floor(rand() * 8) / 8,
      Math.floor((arc * r) / 0.54) / 32,
      1 / 8,
    )
  }
  if (!roofed) return
  const h = 0.66 + step * rows
  solid.band(a, b, 88, -0.1, 88, h + 3.53, 0x24403b)
  solid.band(a, b, 87.65, h + 0.96, 87.65, h + 2.81, day ? 0x152736 : 0x142835)
  for (let i = 0; i < 7; i++) {
    const left = a + (arc * i) / 7
    solid.band(
      left,
      left + arc / 7 - 0.0018,
      87.29,
      h + 1.12,
      87.29,
      h + 2.72,
      day ? [0x5c8390, 0x334a55, 0x3c606a][i % 3] : [0x806342, 0xad9265, 0x323237][i % 3],
    )
    solid.band(left, left + 0.0015, 87.52, h + 2.75, 77, h + 4.32, 0x33403c)
  }
  solid.band(a, b, 88, h + 3.53, 77, h + 4.36, day ? 0x667779 : 0x344144)
  solid.band(a, b, 77, h + 4.36, 77, h + 4.65, 0xfaf6d9)
  solid.band(a, b, 77, h + 4.65, 83, h + 6.34, day ? 0x626f73 : 0x273237)
  solid.band(a, b, 83, h + 6.34, 88, h + 3.53, 0x445454)
  solid.band(a, a + 0.002, 77, 1.95, 77, h + 4.36, 0xe1e0ce)
  solid.band(b - 0.002, b, 77, 1.95, 77, h + 4.36, 0xe1e0ce)
  solid.band(a, b, 77, h + 3.64, 77, h + 3.85, 0xf0efd6)
  solid.band(a, b, 76.99, h + 3.25, 76.99, h + 3.29, 0x74868c)
  solid.quad(
    at(a, 77, h + 2.08),
    at(a + 0.028, 77, h + 4.36),
    at(a + 0.031, 77, h + 4.36),
    at(a, 77, h + 2.38),
    0xe8e2ca,
  )
  solid.quad(
    at(b, 77, h + 2.08),
    at(b - 0.028, 77, h + 4.36),
    at(b - 0.031, 77, h + 4.36),
    at(b, 77, h + 2.38),
    0xe8e2ca,
  )
}

function terrace(solid, people, rand, k, day) {
  const angle = (k + 0.5) * arc
  const p = (x, y, r = 85) => at(angle, r, y, x)
  const white = day ? 0xfff1da : 0xbcc3cc
  for (const x of [-3.5, 0, 3.5]) {
    solid.quad(p(x, 2), p(x + 0.11, 2), p(x + 0.11, 5.2), p(x, 5.2), white)
  }
  for (const side of [-1, 1]) {
    solid.quad(
      p(side * 3.8, 5.06),
      p(0, 5.06),
      p(0, 6.65, 87),
      p(side * 2.1, 5.55, 86),
      side > 0 ? white : day ? 0xe5d6be : 0x959da9,
    )
    solid.quad(
      p(side * 3.8, 5.06),
      p(side * 2.1, 5.55, 86),
      p(0, 6.65, 87),
      p(side * 3.8, 5.06, 89),
      0xa2a198,
    )
  }
  solid.quad(p(-3.8, 4.74), p(3.8, 4.74), p(3.8, 5.09), p(-3.8, 5.09), white)
  solid.quad(p(-3.6, 2, 89), p(3.6, 2, 89), p(3.6, 5.06, 89), p(-3.6, 5.06, 89), day ? 0x394f42 : 0xf4b872)
  people.quad(
    p(-3.5, 3.07),
    p(3.5, 3.07),
    p(3.5, 4.35),
    p(-3.5, 4.35),
    day ? 0xe2ded0 : 0xb7b4aa,
    rand(),
    Math.floor(rand() * 8) / 8,
    0.4,
    0.125,
  )
  solid.quad(p(-3.7, 1.4, 84.9), p(3.7, 1.4, 84.9), p(3.7, 3.48, 84.9), p(-3.7, 3.48, 84.9), 0x233934)
  solid.quad(p(-3.7, 3.48, 84.85), p(3.7, 3.48, 84.85), p(3.7, 3.57, 84.85), p(-3.7, 3.57, 84.85), white)
}

export function willowPark(group, solid, people, rand, day) {
  woods(group, day)
  members(group, solid, people, rand, day)
  for (let k = 0; k < sectors; k++) {
    const a = k * arc,
      b = a + arc
    const side = Math.abs(Math.sin(a + arc / 2))
    const covered = side > 0.84 || (side < 0.27 && Math.cos(a) < 0)
    const rows = covered ? 15 : side < 0.27 ? 7 : 4 + Math.floor(rand() * 5)
    if (!covered && side > 0.41 && k % 3 !== 0) terrace(solid, people, rand, k, day)
    // A gravel path follows the bank, below the entrance to each marquee.
    solid.band(a, b, 81.4, 1.13, 82.6, 1.35, day ? 0x9a9680 : 0x48474a)
    if (!covered) solid.band(a, b, 82.6, 1.35, 82.6, 1.47, day ? 0x706252 : 0x302b31)
    solid.band(a, b, 94, 3.6, 211, -1, day ? 0x344f33 : 0x1d2831)
    solid.band(a, b, 73.6, -0.3, 73.6, 0.97, day ? 0x344939 : 0x142e29)
    solid.band(a, b, 74, -0.3, 94, 3.3, day ? 0x486d32 : 0x283d2c)
    solid.band(a, b, 94, -0.4, 94, 4.1, day ? 0x2c4c33 : 0x172735)
    gallery(solid, people, rand, k, rows, day)
    solid.band(a, b, 72.38, 0.01, 72.38, 0.26, 0xdcd9c7)
    solid.band(a, b, 72.38, 0.76, 72.38, 0.86, 0xf3f2e7)
    for (let j = 0; j < 34; j++) {
      const left = a + (j * arc) / 34,
        right = left + arc / 56
      const color = day ? 0xf9faeb : 0xc2c5c9
      solid.band(left, right, 72.35, 0.04, 72.35, 0.94, color)
      solid.quad(
        at(left, 72.35, 0.94),
        at(right, 72.35, 0.94),
        at((left + right) / 2, 72.35, 1.05),
        at((left + right) / 2, 72.35, 1.05),
        color,
      )
    }
  }
}
