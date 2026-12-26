import * as THREE from 'three'
import { canvas, texture, randomSource, suiteMap } from './groundArt.js'
import { Batch, arc, at, sectors, tau } from './groundKit.js'

// Leave three bays either side of the bowler open to the harbour. The
// boundary rope and both regulation sight screens still run across the gap.
export const harbourGap = 3 * arc
export const inlet = (a) => Math.cos(a) > Math.cos(harbourGap)

function fascia(group, solid, day) {
  const ctx = canvas(1024, 112)
  ctx.fillStyle = '#102e41'
  ctx.fillRect(0, 0, 1024, 112)
  ctx.fillStyle = '#ffad5a'
  ctx.fillRect(0, 0, 1024, 6)
  ctx.fillStyle = '#bbf5ef'
  ctx.fillRect(0, 106, 1024, 6)
  ctx.fillStyle = '#fef6df'
  ctx.textAlign = 'center'
  ctx.font = 'bold 72px sans-serif'
  ctx.fillText('H A R B O U R   E N D', 512, 82, 732)
  for (const x of [82, 942]) {
    ctx.fillStyle = '#fff0cc'
    ctx.beginPath()
    ctx.moveTo(x - 7, 21)
    ctx.lineTo(x - 38, 76)
    ctx.lineTo(x - 7, 67)
    ctx.fill()
    ctx.fillStyle = '#4cced0'
    ctx.beginPath()
    ctx.moveTo(x, 21)
    ctx.lineTo(x + 31, 67)
    ctx.lineTo(x, 66)
    ctx.fill()
    ctx.fillRect(x - 28, 79, 60, 6)
  }
  const sign = new Batch()
  for (const a of [0, Math.PI]) {
    const p = (x, y, r = 72.5) => at(a, r, y, x)
    solid.quad(p(-7, 5.68, 72.65), p(7, 5.68, 72.65), p(7, 7.22, 72.65), p(-7, 7.22, 72.65), 0x405666)
    sign.quad(p(-6.94, 5.73), p(6.94, 5.73), p(6.94, 7.19), p(-6.94, 7.19), day ? 0xe1e7e9 : 0xffffff)
  }
  sign.build(group, 'Harbour End lettering', { map: texture(ctx) })
}

function sail(solid, a, day) {
  // A twisted sail between every pair of spars. The edge rises towards the
  // forward suspension point while the rear falls away to the gutter.
  const span = 3 * arc
  const direction = a >= Math.PI ? -1 : 1
  const start = direction < 0 ? a + span : a
  const edge = (u) => 11.9 + 7.8 * u ** 3 + 1.4 * (1 - u) ** 4
  const point = (u, v, shift = 0) => {
    const r = 76.5 + 3 * (1 - u) ** 2 + 17 * v
    const y = edge(u) * (1 - v) + (11.2 + 5.8 * (1 - u) ** 3) * v - 3.2 * v * (1 - v)
    return at(start + direction * u * span, r, y + shift)
  }
  for (let j = 0; j < 18; j++) {
    const u = j / 18,
      U = (j + 1) / 18
    for (let i = 0; i < 4; i++) {
      const v = i / 4,
        V = (i + 1) / 4
      const light = (day ? 0.98 : 0.68) * (1 - v * 0.55) * (0.72 + 0.24 * u + 0.04 * (j % 2))
      const tint = new THREE.Color(day ? 0xe7ece4 : 0xc7e1f5).multiplyScalar(light)
      solid.quad(point(u, v), point(U, v), point(U, V), point(u, V), tint.getHex())
      if (j % 3 === 0)
        solid.quad(
          point(u, v, -0.03),
          point(u + 0.004, v, -0.03),
          point(u + 0.004, V, -0.03),
          point(u, V, -0.03),
          0x547389,
        )
    }
    const tip = j % 2 ? u : U
    const heel = j % 2 ? U : u
    solid.quad(
      point(tip, 0, -0.47),
      point(heel, 0.06, -0.93),
      point(heel, 0.06, -1.03),
      point(tip, 0, -0.57),
      0x52758a,
    )
    solid.quad(
      point(u, 0.06, -0.88),
      point(U, 0.06, -0.88),
      point(U, 0.06, -0.99),
      point(u, 0.06, -0.99),
      0x597686,
    )
    solid.quad(point(u, 0), point(U, 0), point(U, 0, -0.28), point(u, 0, -0.28), 0x0c4b5e)
    solid.quad(
      point(u, 0, -0.28),
      point(U, 0, -0.28),
      point(U, 0, -0.4),
      point(u, 0, -0.4),
      day ? 0xff9d53 : 0xffca80,
    )
    solid.quad(point(u, 0, -0.4), point(U, 0, -0.4), point(U, 0, -0.49), point(u, 0, -0.49), 0xfeffec)
  }
  const b = start + direction * span
  solid.band(b - 0.0028, b + 0.0028, 90, 0, 85, 22.6, 0xb2c3ca)
  solid.band(b, b + 0.0028, 89.9, 0, 84.9, 22.6, 0x66879b)
  solid.band(b - 0.001, b + 0.001, 76.5, 19.7, 85, 22.5, 0xd2e2e5)
  solid.band(b - 0.001, b + 0.001, 85, 22.5, 96.5, 17, 0xd2e2e5)
  solid.band(b - 0.003, b + 0.003, 85, 22.5, 85, 22.88, day ? 0xbe4531 : 0xff7966)
  // Narrow steel stay and the illuminated maintenance walk behind the spar.
  solid.band(start - 0.0008, start + 0.0008, 79.5, 13.3, 96.5, 17, 0x637f8c)
  solid.band(start - 0.0018, start + 0.0018, 79.5, 13.3, 87, 10.7, 0x5b7d8c)
  for (const phase of [0.42, 0.63, 0.82]) {
    const p = at(b, 85, 22.5)
    solid.quad(point(phase, 0), point(phase + 0.0035, 0), p, at(b - 0.001, 85, 22.5), 0xa6bec6)
  }
}

function stands(group, solid, people, rand, day, tier, suites) {
  const glass = new Batch()
  for (let k = 0; k < sectors; k++) {
    const a = k * arc,
      b = a + arc
    if (inlet((a + b) / 2)) {
      // Low salt-sprayed sea wall, bollards and horizontal stainless rails.
      solid.band(a, b, 73.7, 0, 73.7, 0.22, 0x657a80)
      solid.band(a, b, 73.7, 0.22, 74.2, 0.22, 0xd5e0df)
      for (const y of [0.51, 0.81]) solid.band(a, b, 73.72, y, 73.72, y + 0.045, 0x8e9ea9)
      for (let j = 0; j < 6; j++) {
        const t = a + (j * arc) / 6
        solid.band(t, t + 0.0013, 73.58, 0.19, 73.58, 0.88, 0x344a57)
      }
      continue
    }
    tier(solid, people, rand, k, false, day)
    solid.band(a, b, 73.95, 0, 73.95, 1.31, 0x17475a)
    solid.band(a, b, 73.95, 1.31, 74.6, 1.31, 0xdde4e3)
    solid.band(a, b, 73.93, 1.68, 73.93, 1.75, 0xbbcad5)
    for (let j = 0; j < 6; j++) {
      const t = a + (j * arc) / 6
      solid.band(t, t + 0.001, 73.75, 1.31, 73.75, 1.72, 0x627482)
    }
    solid.band(a, b, 86.4, 7.12, 86.4, 8.22, 0x126177)
    solid.band(a, b, 86.35, 7.69, 86.35, 7.83, 0xffa563)
    solid.band(a, b, 86.35, 7.87, 86.35, 7.95, 0xf0e8d3)
    suites(solid, glass, rand, a, b, 86.9, 8.2, 2.33, day)
    solid.band(a, b, 86.75, 10.51, 86.75, 10.79, 0x93a9ab)
    solid.band(a, b, 86.7, 10.77, 92, 10.77, 0x536f7d)
    if (k % 3 === 0) sail(solid, a, day)
  }
  for (const a of [harbourGap, -harbourGap]) {
    solid.quad(at(a, 74.6, 0), at(a, 90, 0), at(a, 90, 9.6), at(a, 74.6, 1.8), 0x2a5163)
    solid.quad(at(a, 74.6, 1.8), at(a, 90, 9.6), at(a, 90, 9.78), at(a, 74.6, 1.98), 0xd2c1ab)
    solid.band(a - 0.002, a + 0.002, 96.5, 0, 96.5, 17.15, 0x6f8e9f)
    solid.band(a - 0.004, a + 0.004, 96.5, 17, 96.5, 17.24, 0xf6964d)
  }
  glass.build(group, 'Quayside suites', { map: suiteMap(day) })
  fascia(group, solid, day)
}

// A small tiling atlas gives the towers hundreds of lit windows each without
// instancing glass panes or needing a draw call per facade.
function windowMap(day, rand) {
  const ctx = canvas(512, 512)
  ctx.fillStyle = day ? '#d9e1e2' : '#352e44'
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 32; i++) {
    const lit = rand() * 0.51
    for (let j = 0; j < 32; j++) {
      const hot = rand() < lit
      ctx.fillStyle = day
        ? hot
          ? '#6c8996'
          : '#457194'
        : hot
          ? rand() < 0.68
            ? '#ffd090'
            : '#b4e2ff'
          : '#10273c'
      ctx.fillRect(j * 16 + 1, i * 16 + 1, 14, 11)
      ctx.fillStyle = hot ? '#fff8c19c' : '#f8f5f021'
      ctx.fillRect(j * 16 + 1, i * 16 + 1, 14, 2)
      ctx.fillStyle = '#12213565'
      ctx.fillRect(j * 16 + 6, i * 16 + 2, 1, 8)
      ctx.fillStyle = day ? '#d4e9ff' : '#556978'
      ctx.fillRect(j * 16 + 1, i * 16 + 11, 14, 1)
    }
  }
  return texture(ctx, true)
}

function skyline(group, day) {
  const city = new Batch(),
    glass = new Batch(),
    rand = randomSource(728)
  for (let i = 0; i < 144; i++) {
    const a = (i * tau) / 144,
      b = ((i + 1) * tau) / 144
    const h = 0.8 + rand() * 0.025
    // Low coastal slopes close the horizon in overhead and side-on replays.
    const ridge = (a) => 9 + 2 * Math.cos(13 * a) + 3 * Math.sin(7 * a) - 7 * Math.max(0, Math.cos(a)) ** 16
    city.quad(
      at(a, 217, -1),
      at(b, 217, -1),
      at(b, 217, ridge(b)),
      at(a, 217, ridge(a)),
      day ? 0x8dacbc : 0x835666,
    )
    if (Math.cos(a) < 0.65) city.band(a, b, 82, -0.3, 181, -0.3, day ? 0x587568 : 0x334657)
    // A stone quay ties the bases of the buildings into one shoreline.
    city.band(a, b, 181, -2, 181, h, day ? 0x536e79 : 0x293248)
    city.band(a, b, 181, h, 215, h, day ? 0x718082 : 0x374755)
    city.band(a, b, 180.9, h - 0.25, 180.9, h, day ? 0xb2b9b7 : 0xffb36c)
    // Keep a distant channel open between the marina and the container pier.
    if (Math.cos(a) > 0.96 && Math.sin(a) > -0.035) continue
    for (let layer = 0; layer < 2; layer++) {
      const radius = 183 + layer * 16 + rand() * 7
      const x = ((i + rand() * 0.6) * tau) / 144
      const width = 4.1 + rand() * 5.4
      const height = layer === 0 ? 5 + rand() * 10 : 12 + rand() ** 2 * 29
      const tint = day ? [0xe3d4c8, 0x8eadc2, 0xaccad2, 0xc1d7df] : [0x8a94af, 0xf8dddd, 0xbdd9f3, 0xfedcb7]
      const skew = 1.41 * Math.cos(i * 2)
      const p = (s, y, d = 0) => at(x, radius + d + skew * s, y, (s * width) / 2)
      const c = tint[i % 4]
      const u = rand(),
        v = rand()
      glass.quad(
        p(-1, 0),
        p(1, 0),
        p(1, height),
        p(-1, height),
        c,
        u,
        v,
        width / (i % 2 ? 32 : 25),
        height / 55,
      )
      for (const side of [-1, 1]) {
        glass.quad(
          p(side, 0),
          p(side, 0, 6),
          p(side, height, 6),
          p(side, height),
          day ? 0x788b9c : 0x626688,
          u,
          v,
          0.235,
          height / 55,
        )
      }
      city.quad(p(-1, height), p(1, height), p(1, height, 6), p(-1, height, 6), 0x647887)
      city.quad(
        p(-1, height - 0.48, -0.05),
        p(1, height - 0.48, -0.05),
        p(1, height + 0.23, -0.05),
        p(-1, height + 0.23, -0.05),
        day ? 0x8399aa : 0x31364a,
      )
      if (Math.cos(a) > 0.67) {
        // Spandrel panels on the lower apartments, lit rooflines on the
        // higher offices. The side panels catch the last light of the sun.
        const trim = day ? 0xcfd7d2 : 0x707387
        for (const s of [-1, 0.94])
          city.quad(
            p(s, 1, -0.06),
            p(s + 0.06, 1, -0.06),
            p(s + 0.06, height, -0.06),
            p(s, height, -0.06),
            trim,
          )
        if (i % 2) {
          for (let y = 2; y < height; y += 3.4)
            city.quad(p(-1, y, -0.14), p(1, y, -0.14), p(1, y + 0.26, -0.14), p(-1, y + 0.26, -0.14), trim)
        } else {
          city.quad(
            p(-0.7, height - 0.32, -0.14),
            p(0.97, height - 0.32, -0.14),
            p(0.97, height - 0.1, -0.14),
            p(-0.7, height - 0.1, -0.14),
            day ? 0xdeeff4 : 0xffb177,
          )
        }
      }
      if (rand() < 0.48) {
        city.quad(
          p(-0.3, height, 1),
          p(0.68, height, 1),
          p(0.68, height + 1.65, 1),
          p(-0.3, height + 1.65, 1),
          day ? 0x7191a6 : 0x2b3849,
        )
        city.quad(
          p(0.17, height, 2),
          p(0.22, height, 2),
          p(0.22, height + 5, 2),
          p(0.17, height + 5, 2),
          0x526375,
        )
      }
    }
  }
  // Headlands on the opposite bank. Keep their ridges below the solar disc.
  for (let layer = 0; layer < 3; layer++) {
    let previous = 0
    for (let i = 0; i < 136; i++) {
      const x = -23 + i * 0.8,
        d = 214 - layer * 6
      const ridge =
        8.1 -
        layer * 2.8 +
        Math.sin(i * 0.145 + layer * 1.9) * 1.3 +
        Math.cos(i * 0.051 + layer) * 2 +
        rand() * 0.77
      const tint = day ? [0x99b2c1, 0x658c9c, 0x456f7d] : [0xc88b7f, 0x966874, 0x634966]
      city.quad([x, 0, -d], [x + 0.8, 0, -d], [x + 0.8, ridge, -d], [x, previous, -d], tint[layer])
      previous = ridge
      if (layer === 2 && !day && rand() < 0.56)
        facade(city, x, 180, 0.9 + rand() * 0.62, 0.18 + rand() * 0.44, 0.22, 0xffe091)
    }
  }
  city.build(group, 'Harbour skyline')
  glass.build(group, 'Port city windows', { map: windowMap(day, rand) })
}

// Coordinates along the waterfront are in metres, with distance measured
// northwards from the pitch. All small hard surfaces share one material.
function facade(batch, x, d, y, w, h, color) {
  batch.quad([x, y, -d], [x + w, y, -d], [x + w, y + h, -d], [x, y + h, -d], color)
}

function lighthouse(batch, day, rand) {
  const d = 123,
    x = -27
  for (let j = 0; j < 70; j++) {
    const X = x + 5 - j * 0.62
    const y = 0.6 + rand() * 0.78,
      z = -d + rand() * 3
    const c = rand() < 0.5 ? 0x394856 : 0x4d595e
    batch.quad([X - 0.76, -0.78, z], [X + 1.12, -0.78, z], [X + 0.62, y - 0.24, z], [X - 0.2, y, z], c)
    batch.quad(
      [X - 0.2, y, z],
      [X + 0.62, y - 0.24, z],
      [X + 0.5, y - 0.37, z - 0.72],
      [X - 0.49, y - 0.18, z - 0.81],
      0x80766a,
    )
  }
  batch.quad(
    [x - 39, 0.4, -d - 3],
    [x + 4, 0.4, -d - 3],
    [x + 4, 0.4, -d + 1],
    [x - 39, 0.4, -d + 1],
    0x676764,
  )
  facade(batch, x - 5, d, 0.2, 10, 0.84, 0x848684)
  const ring = (y, r, Y, R, tint) => {
    for (let i = 0; i < 16; i++) {
      const a = (i * tau) / 16,
        b = ((i + 1) * tau) / 16
      const p = (a, r, y) => [x + r * Math.sin(a), y, -d + r * Math.cos(a)]
      const shade = 0.48 + 0.52 * Math.max(0, Math.cos(a + (day ? 0.79 : -1.3)))
      batch.quad(
        p(a, r, y),
        p(b, r, y),
        p(b, R, Y),
        p(a, R, Y),
        new THREE.Color(tint).multiplyScalar(shade).getHex(),
      )
    }
  }
  const red = 0xd43825,
    ivory = 0xfff7df,
    navy = 0x24394a
  for (let i = 0; i < 5; i++)
    ring(1 + i * 2.65, 2.06 - 0.15 * i, 1 + (i + 1) * 2.65, 1.91 - 0.15 * i, i % 2 ? red : ivory)
  ring(14.25, 1.31, 14.8, 1.94, navy)
  ring(14.8, 1.94, 15.07, 1.94, red)
  ring(15.07, 1.15, 16.88, 1.15, day ? 0x83b8ca : 0xffe8ad)
  ring(16.88, 1.45, 17.96, 0.15, red)
  ring(17.96, 0.08, 19.15, 0.08, navy)
  for (let i = -3; i <= 3; i++) facade(batch, x + i * 0.61, d - 1.89, 15, 0.067, 1, navy)
  facade(batch, x - 1.88, d - 1.94, 15.93, 3.76, 0.077, navy)
  for (let i = 0; i < 3; i++) facade(batch, x - 0.71, d - 2.1, 2.1 + i * 5.25, 0.45, 0.84, navy)
  for (let i = -1; i <= 1; i++) facade(batch, x + i * 0.95, d - 1.2, 15.07, 0.09, 1.8, navy)
}

function docks(batch, day, rand) {
  const beam = (x, y, X, Y, d, w, color) => {
    const r = (w * 0.5) / Math.hypot(X - x, Y - y),
      dx = (Y - y) * r,
      dy = (x - X) * r
    batch.quad([x - dx, y - dy, -d], [x + dx, y + dy, -d], [X + dx, Y + dy, -d], [X - dx, Y - dy, -d], color)
  }
  const paint = day ? 0xe46325 : 0xac4a28
  for (const [x, d, h] of [
    [47, 158, 20],
    [67, 168, 25],
  ]) {
    for (const sign of [-1, 1]) {
      const start = x + sign * 5
      beam(start, 1, x + sign * 2.7, h, d, 0.95, paint)
      beam(start, 5, x - sign * 2.8, h * 0.82, d, 0.4, paint)
      beam(x + sign * 2.7, h, x - 0.2, h + 5.6, d, 0.52, paint)
      beam(x - 0.2, h + 5.6, sign < 0 ? x - 17 : x + 7, h, d, 0.14, 0x524747)
    }
    facade(batch, x - 18, d - 0.2, h - 1, 26, 0.23, paint)
    facade(batch, x - 18, d - 0.2, h, 26, 0.19, paint)
    for (let j = -18; j < 8; j++)
      beam(x + j, h - (j % 2 ? 0 : 0.82), x + j + 1, h - (j % 2 ? 0.82 : 0), d - 0.2, 0.16, paint)
    facade(batch, x - 7, d - 0.5, h - 2.2, 2.4, 1.6, day ? 0xeee3d5 : 0xffc782)
    for (let i = 0; i < 2; i++) facade(batch, x - 13 + i * 1.9, d, 9, 0.077, h - 9, 0x3c404d)
    facade(batch, x - 13.3, d, 8.3, 2.43, 0.78, 0xc3632c)
    facade(batch, x - 0.38, d, h + 5.6, 0.57, 0.45, 0xff6036)
  }
  const colors = [0xc55439, 0x214956, 0x63787d, 0x96663a, 0x8c452f]
  for (let i = 0; i < 12; i++) {
    const n = Math.floor(1 + rand() * 3)
    for (let j = 0; j < n; j++) {
      const x = 36 + i * 5.6,
        y = 1 + j * 1.89
      facade(batch, x, 152, y, 5.52, 1.8, colors[Math.floor(rand() * 5)])
      facade(batch, x, 151.95, y + 1.74, 5.52, 0.1, 0xa0a7a7)
      for (let k = 1; k < 14; k++) facade(batch, x + k * 0.39, 151.93, y + 0.2, 0.06, 1.39, 0x273544)
    }
  }
  facade(batch, 35, 151, -0.8, 55, 2, 0x344452)
  batch.quad([35, 1.2, -151], [90, 1.2, -151], [90, 1.2, -182], [35, 1.2, -182], 0x625d55)
  for (let j = 0; j < 15; j++) facade(batch, 36 + j * 3.7, 150.8, 1.3, 0.52, 0.24, day ? 0xc4e1ee : 0xffd68a)
}

function yacht(batch, x, d, s, day) {
  const p = (u, y, z = 0) => [x + u * s, y * s - 0.59, -d + z * s]
  for (const side of [-1, 1]) {
    batch.quad(
      p(-3, -0.45),
      p(2, -0.45),
      p(3.6, 0.92, 0.39 * side),
      p(-4, 0.92, 0.61 * side),
      day ? 0x254869 : 0x132237,
    )
    batch.quad(p(-4, 0.92, 0.61 * side), p(3.6, 0.92, 0.39 * side), p(3.6, 0.92), p(-4, 0.92), 0xe0e5e5)
  }
  facade(batch, x - 3.72 * s, d - 0.63 * s, s * 0.72 - 0.59, 7.08 * s, 0.19 * s, 0xe0e5e5)
  batch.quad(p(0, 0.91), p(0.1, 0.91), p(0.1, 10.25), p(0, 10.25), 0x2b4350)
  batch.quad(p(-2.1, 0.93), p(0.81, 0.93), p(0.42, 1.41), p(-1.93, 1.41), 0xdddacf)
  batch.quad(p(-3.62, 1.44), p(0.1, 1.44), p(0.1, 1.6), p(-3.62, 1.6), 0x384a58)
  batch.quad(p(-0.12, 10.22), p(-1.05, 10.07), p(-1.05, 9.94), p(-0.12, 9.88), 0xcd4d34)
  batch.quad(p(-0.15, 1.6), p(-3.64, 1.6), p(-1.72, 6.7), p(-0.15, 10), day ? 0xfffbdf : 0xf8c8a2)
  batch.quad(p(0.28, 1.62), p(2.8, 1.62), p(0.35, 8.6), p(0.28, 8.6), day ? 0xb6d5e0 : 0x9d99a8)
  batch.quad(p(-0.16, 3.07, 0.04), p(-3.07, 3.07, 0.04), p(-2.91, 3.51, 0.04), p(-0.16, 3.51, 0.04), 0xcc5336)
}

const moorings = [
  [-15, 108, 0.63],
  [17, 123, 0.93],
  [28, 139, 0.57],
]

function marina(group, day, time) {
  const boats = new Batch(),
    pivots = []
  for (const [x, d, s] of moorings) {
    yacht(boats, x, d, s, day)
    while (pivots.length < boats.pos.length / 3) pivots.push(x)
  }
  const mesh = boats.build(group, 'Moored yachts')
  mesh.geometry.setAttribute('pivot', new THREE.Float32BufferAttribute(pivots, 1))
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.tide = time
    shader.vertexShader =
      'attribute float pivot;\nuniform float tide;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float phase=tide*1.7+pivot;
      float angle=.025*sin(phase) + .008*sin(phase*2.8);
      vec2 centre=vec2(pivot,-.62);
      transformed.xy=centre+mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*(position.xy-centre);
      transformed.y+=.075*cos(phase);
    `,
      )
  }
}

function waterMap(day, rand) {
  const w = 1024,
    h = 512,
    ctx = canvas(w, h)
  const sea = ctx.createLinearGradient(0, 0, 0, h)
  sea.addColorStop(0, day ? '#b3d7dd' : '#cc8f7d')
  sea.addColorStop(0.38, day ? '#2d91ae' : '#4e6080')
  sea.addColorStop(1, day ? '#175674' : '#152841')
  ctx.fillStyle = sea
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 8700; i++) {
    ctx.fillStyle = rand() < 0.5 ? '#19233340' : '#d9f3fc52'
    ctx.fillRect(rand() * w, rand() * h, rand() * 24, rand() * 1.8)
  }
  // Streaks lie beneath the sun, beacon and amber quay lights, narrowing
  // towards the far shore. Their UVs move with the wind in the water shader.
  for (const [x, strength] of [
    [0.36, 140],
    [0.62, 1050],
    [0.73, 140],
    [0.78, 120],
    [0.855, 110],
  ]) {
    for (let i = 0; i < strength; i++) {
      const v = rand() ** 1.7
      ctx.fillStyle = day ? '#f4ffffcc' : rand() < 0.5 ? '#ffd15ab8' : '#ffefa9df'
      const u = x - (x - 0.5) * v * 0.56
      ctx.fillRect(w * u + (rand() + rand() - 1) * (16 + 72 * v), h * v, 1 + rand() * 13, 0.5 + rand() * 3)
    }
  }
  for (const [x, d, s] of moorings) {
    const u = ((x + 103) * w) / 206,
      v = ((202 - d) * h) / 128
    for (let j = 0; j < 64; j++) {
      ctx.fillStyle = rand() < 0.46 ? '#101f384f' : '#fff5bc63'
      ctx.fillRect(u + (rand() - 0.8) * 18 * s, v + rand() ** 2 * 44 * s, 2 + rand() * 6, 1.45)
    }
  }
  return texture(ctx)
}

function water(group, day, rand, time) {
  const ripples = new Batch()
  ripples.quad([-103, -0.62, -74], [103, -0.62, -74], [103, -0.62, -202], [-103, -0.62, -202], 0xffffff)
  const mesh = ripples.build(group, 'Tidal basin', { map: waterMap(day, rand), fog: false })
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.tide = time
    shader.fragmentShader =
      'uniform float tide;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 q=vMapUv;
      float phase=q.x*42.0 + q.y*390.0;
      q.x += .005*sin(phase + tide*1.6) + .003*sin(q.y*252.0 - tide*.74);
      q.y += .003*cos(phase*.55-tide*1.1);
      diffuseColor *= texture2D(map,q);
    `,
      )
  }
}

function sunset(group, time) {
  const lights = new Batch(),
    ctx = canvas(256, 256)
  const halo = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [t, c] of [
    [0, '#fffffa'],
    [0.121, '#ffffdc'],
    [0.134, '#ffd75daf'],
    [0.27, '#ff9b415b'],
    [1, '#ff9e3c00'],
  ])
    halo.addColorStop(t, c)
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 256, 256)
  facade(lights, 6, 211, -2, 41, 41, 0xffe5b3)
  facade(lights, -32.7, 120, 10.18, 11.4, 11.4, 0xffb360)
  const light = lights.build(group, 'Sundown and beacon', {
    map: texture(ctx),
    fog: false,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    side: THREE.FrontSide,
  })
  light.renderOrder = 1
  light.material.onBeforeCompile = (shader) => {
    shader.uniforms.tide = time
    shader.vertexShader =
      'uniform float tide;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `
      #include <color_vertex>
      // Only the nearby beacon turns towards the pitch every six seconds.
      if(position.z > -150.) vColor.rgb *= .27+1.2*pow(.5+.5*cos(tide*1.0472-1.3),16.);
    `,
      )
  }
}

export function harbourEnd(group, solid, people, rand, day, tier, suites) {
  stands(group, solid, people, rand, day, tier, suites)
  skyline(group, day)
  lighthouse(solid, day, rand)
  docks(solid, day, rand)
  const time = { value: 0 }
  marina(group, day, time)
  water(group, day, rand, time)
  if (!day) sunset(group, time)
  return (t) => {
    time.value = t
  }
}
