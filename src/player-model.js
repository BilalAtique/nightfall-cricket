// All lengths are metres. Each articulated section is one indexed mesh, with
// seams, pads and garment panels baked into its vertex colours.
import * as T from 'three'

const V = T.Vector3,
  PI = Math.PI,
  TAU = PI * 2
const ivory = '#f7f8f3',
  ice = '#d1dce5',
  rubber = '#233042',
  hair = '#211b1c'
const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })
const skinSurface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.13 })
const shade = (c, s) => new T.Color(c).multiplyScalar(s)

class Part {
  positions = []
  colors = []
  indices = []
  uvs = []
  strip(rows, n, paint, sample, closed = false) {
    const first = this.positions.length / 3,
      stride = closed ? n : n + 1
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < stride; i++) {
        const [x, y, z, brightness = 1, color = paint] = sample(i / n, j)
        this.positions.push(x, y, z)
        const c = shade(color, brightness)
        this.colors.push(c.r, c.g, c.b)
        this.uvs.push(i / n, j / (rows - 1))
        if (j && i < n) {
          const a = first + (j - 1) * stride + i
          const b = first + (j - 1) * stride + ((i + 1) % stride)
          this.indices.push(a, b, b + stride, a, b + stride, a + stride)
        }
      }
    }
  }
  // Sections from bottom to top: height, radii, lateral offsets, occlusion.
  loft(c, rows, n = 12, from = 0, arc = TAU) {
    this.strip(
      rows.length,
      n,
      c,
      (t, j) => {
        const [y, rx, rz, x = 0, z = 0, ao = 1] = rows[j],
          a = from + arc * t
        return [x + rx * Math.sin(a), y, z + rz * Math.cos(a), ao]
      },
      arc === TAU,
    )
  }
  oval(c, x, y, z, rx, ry, rz, n = 10, m = 6) {
    const rows = []
    for (let k = 0; k <= m; k++) {
      const a = PI * (k / m - 0.5)
      rows.push([y + ry * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a), x, z])
    }
    this.loft(c, rows, n)
  }
  pipe(c, points, radius, n = 5) {
    const path = points.map((p) => new V(...p)),
      normals = []
    let side = new V(0, 1, 0)
    for (let k = 0; k < path.length; k++) {
      const tangent = new V()
        .subVectors(path[Math.min(k + 1, path.length - 1)], path[Math.max(0, k - 1)])
        .normalize()
      if (Math.abs(side.dot(tangent)) > 0.98) side.set(1, 0, 0)
      const across = new V().crossVectors(tangent, side).normalize()
      side = new V().crossVectors(across, tangent).normalize()
      normals.push([across, side])
    }
    this.strip(
      path.length,
      n,
      c,
      (t, j) => {
        const [a, b] = normals[j]
        return path[j]
          .clone()
          .addScaledVector(a, radius * Math.sin(t * TAU))
          .addScaledVector(b, radius * Math.cos(t * TAU))
          .toArray()
      },
      true,
    )
  }
  mesh(name, parent, material = cloth) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    if (material.map) g.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const m = new T.Mesh(g, material)
    m.name = name
    m.castShadow = true
    parent.add(m)
    return m
  }
}

function jerseyTexture({ primary, secondary, name, number, team, low, official, hand }) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = low ? 512 : 1024
  canvas.height = low ? 256 : 512
  const c = canvas.getContext('2d')
  if (low) c.scale(0.5, 0.5)
  c.fillStyle = primary
  c.fillRect(0, 0, 1024, 512)
  const wash = c.createLinearGradient(0, 0, 0, 512)
  wash.addColorStop(0, '#e8faff27')
  wash.addColorStop(0.42, '#060e1a07')
  wash.addColorStop(1, '#060e1a65')
  c.fillStyle = wash
  c.fillRect(0, 0, 1024, 512)
  // Tonal chevrons woven into the front, a contrasting gusset under each
  // sleeve and double-needle seams running from the collar to the sides.
  for (let i = 0; i < 32; i++) {
    const y = 50 + i * 16
    c.strokeStyle = i % 3 === 0 ? '#ffffff14' : '#00103018'
    c.lineWidth = i % 3 === 0 ? 4 : 8
    c.beginPath()
    c.moveTo(515, y - 128)
    c.lineTo(768, y)
    c.lineTo(1020, y - 128)
    c.stroke()
  }
  for (let x = 0; x < 1024; x += 4) {
    c.fillStyle = x % 8 ? '#ffffff0b' : '#08080d12'
    c.fillRect(x, 0, 1, 512)
  }
  for (const x of [0, 512, 1024]) {
    c.fillStyle = '#071d39a2'
    c.beginPath()
    c.moveTo(x - 96, 0)
    c.bezierCurveTo(x - 32, 176, x - 62, 403, x - 37, 512)
    c.lineTo(x + 37, 512)
    c.bezierCurveTo(x + 62, 403, x + 32, 176, x + 96, 0)
    c.fill()
    for (let j = 0; j < 9; j++) {
      c.fillStyle = j % 2 ? '#ffffff12' : '#132d3b35'
      c.fillRect(x - 29 + j * 7, 0, 3, 512)
    }
    for (const s of [-1, 1]) {
      c.strokeStyle = secondary
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(x + 96 * s, 0)
      c.bezierCurveTo(x + 32 * s, 176, x + 62 * s, 403, x + 37 * s, 512)
      c.stroke()
      c.lineWidth = 1.2
      c.strokeStyle = '#ffffff52'
      c.setLineDash([3, 3])
      c.beginPath()
      c.moveTo(x + 103 * s, 0)
      c.bezierCurveTo(x + 39 * s, 176, x + 69 * s, 403, x + 44 * s, 512)
      c.stroke()
      c.setLineDash([])
    }
  }
  c.fillStyle = '#08182d88'
  c.fillRect(0, 0, 1024, 60)
  c.fillStyle = secondary
  c.fillRect(0, 59, 1024, 5)
  c.textAlign = 'center'
  c.font = '900 39px sans-serif'
  if (official) {
    c.fillStyle = '#f2f6f9'
    c.font = '900 46px sans-serif'
    c.fillText('UMPIRE', 256, 201, 268)
    c.font = '900 italic 58px sans-serif'
    c.fillText('NF', 866, 138)
    c.font = 'bold 22px sans-serif'
    c.fillText('OFFICIAL', 656, 137)
    c.fillRect(189, 227, 134, 3)
  } else {
    c.fillStyle = '#fff'
    c.fillText(String(name).toUpperCase(), 256, 119, 273)
    c.font = '900 246px sans-serif'
    c.lineWidth = 8
    c.strokeStyle = '#071626'
    c.strokeText(number, 256, 332, 270)
    c.lineWidth = 4
    c.strokeStyle = secondary
    c.strokeText(number, 256, 332, 270)
    c.fillText(number, 256, 332, 270)
    c.font = '900 italic 52px sans-serif'
    c.lineWidth = 4
    c.strokeStyle = '#07162665'
    c.strokeText(String(team).toUpperCase(), 768, 239, 318)
    c.fillText(String(team).toUpperCase(), 768, 239, 318)
    c.fillStyle = secondary
    c.fillRect(712, 255, 112, 3)
    c.font = 'bold 14px sans-serif'
    c.fillText('C R I C K E T   C L U B', 768, 278)
    c.fillStyle = '#f8ffff'
    c.font = '900 italic 42px sans-serif'
    c.fillText('///', 665, 139)
    c.fillStyle = secondary
    c.beginPath()
    for (const [x, y] of [
      [837, 102],
      [891, 102],
      [888, 133],
      [864, 150],
      [840, 133],
    ])
      c.lineTo(x, y)
    c.closePath()
    c.fill()
    c.fillStyle = '#10213e'
    c.font = '900 italic 35px sans-serif'
    c.fillText(String(team)[0].toUpperCase(), 864, 133)
    c.fillStyle = secondary
    for (const x of [256, 864]) {
      for (let i = -1; i <= 1; i++) c.fillRect(x + i * 12 - 3, x === 256 ? 49 : 88, 6, 6)
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  if (hand === -1) {
    // The world mirrors the rig. Reflect the texture about the middle of
    // each shirt panel (u = 1/4 and 3/4), keeping the side seams continuous.
    map.wrapS = T.RepeatWrapping
    map.repeat.x = -1
    map.offset.x = 0.5
  }
  return map
}

function matchShirt(body, kit) {
  const shirt = new Part(),
    map = jerseyTexture(kit)
  const profile = [
    [-0.044, 0.192, 0.136],
    [0.014, 0.194, 0.136],
    [0.073, 0.18, 0.12],
    [0.121, 0.169, 0.112],
    [0.207, 0.17, 0.112],
    [0.286, 0.177, 0.118],
    [0.37, 0.197, 0.13],
    [0.421, 0.205, 0.129],
    [0.463, 0.224, 0.12],
    [0.498, 0.204, 0.106],
    [0.536, 0.115, 0.072],
    [0.547, 0.075, 0.061],
  ]
  const n = kit.low ? 16 : 38,
    m = kit.low ? 10 : 32
  shirt.strip(m, n, map ? '#ffffff' : kit.primary, (u, j) => {
    const y = -0.044 + (0.591 * j) / (m - 1)
    const [width, depth] = section(profile, y)
    const phi = (u - 0.25) * TAU,
      c = Math.cos(phi),
      s = Math.sin(phi)
    const side = Math.abs(s),
      ax = Math.abs(s * width)
    const drape = Math.sin(58 * y + 3.4 * c) + 0.47 * Math.sin(119 * y + 8.2 * s + 1.7 * c)
    const crease =
      0.0081 * drape * bell((y - 0.113) / 0.121) +
      0.0051 * Math.sin(11 * phi - 14 * y) * bell((y - 0.277) / 0.153) +
      0.0062 * Math.sin(70 * y - 6 * Math.abs(c)) * side * bell((y - 0.31) / 0.135)
    const chest = 0.013 * bell((ax - 0.098) / 0.07) * bell((y - 0.396) / 0.068)
    const seam = 1 - 0.23 * bell((y + 0.012) / 0.017) - 0.17 * bell((y - 0.54) / 0.037)
    const ao = seam * (1 - 0.29 * side ** 6 * bell((y - 0.406) / 0.086) + 7.8 * crease)
    return [(width + crease) * s, y, (depth + crease + chest) * c, ao]
  })
  const fabric = map ? new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.8 }) : cloth
  shirt.mesh('match jersey', body, fabric)
}

function torso(root, kit) {
  const { primary: p, secondary: s, low, skin, shadeKit: dark } = kit
  const b = new Part()
  b.loft(
    dark,
    [
      [-0.124, 0, 0],
      [-0.12, 0.068, 0.084, 0, 0, 0.66],
      [-0.097, 0.141, 0.107],
      [-0.061, 0.175, 0.12],
      [0.033, 0.166, 0.113],
      [0.075, 0.148, 0.102],
    ],
    low ? 8 : 16,
  )
  if (low && kit.role !== 'batter')
    b.loft(
      p,
      [
        [0.007, 0.168, 0.121, 0, 0, 0.52],
        [0.035, 0.174, 0.125],
        [0.073, 0.173, 0.116],
        [0.1, 0.158, 0.106, 0, 0, 0.75],
        [0.176, 0.164, 0.108],
        [0.25, 0.169, 0.114],
        [0.33, 0.177, 0.12],
        [0.41, 0.195, 0.124],
        [0.468, 0.2, 0.116],
        [0.5, 0.197, 0.1],
        [0.548, 0.078, 0.075, 0, 0, 0.76],
      ],
      low ? 8 : 20,
    )
  b.loft(
    skin,
    [
      [0.482, 0.069, 0.068, 0, 0, 0.34],
      [0.56, 0.074, 0.071, 0, 0, 0.77],
      [0.59, 0.064, 0.065, 0, 0, 0.65],
      [0.64, 0.075, 0.077, 0, -0.012, 0.52],
    ],
    low ? 6 : 12,
  )
  b.loft(
    dark,
    [
      [0.527, 0.104, 0.091],
      [0.562, 0.08, 0.079],
    ],
    low ? 8 : 18,
  )
  if (!low) {
    b.loft(
      s,
      [
        [0.55, 0.088, 0.083],
        [0.562, 0.084, 0.082],
      ],
      18,
    )
    for (const sign of [-1, 1]) {
      b.pipe(
        s,
        [
          [sign * 0.077, 0.552, -0.041],
          [sign * 0.045, 0.526, -0.088],
          [0, 0.481, -0.118],
        ],
        0.006,
      )
      b.pipe(
        s,
        [
          [sign * 0.073, 0.549, 0.031],
          [sign * 0.149, 0.519, 0.035],
          [sign * 0.198, 0.497, 0.027],
        ],
        0.009,
      )
    }
  }
  const body = b.mesh('jersey & pelvis', root)
  if (!low || kit.role === 'batter') matchShirt(body, kit)
  return body
}

// Cross-sections describe the jaw, temples, brow and crown. Sculpt the face
// into the same surface so that the features cast a continuous silhouette.
const skull = [
  [-0.119, 0.009, 0.016, -0.061],
  [-0.113, 0.03, 0.037, -0.052],
  [-0.101, 0.045, 0.052, -0.042],
  [-0.087, 0.057, 0.064, -0.028],
  [-0.066, 0.068, 0.078, -0.011],
  [-0.051, 0.072, 0.088, -0.003],
  [-0.026, 0.079, 0.096, 0.001],
  [0.003, 0.08, 0.098, 0.003],
  [0.026, 0.081, 0.102, 0.003],
  [0.065, 0.077, 0.1, 0.007],
  [0.098, 0.064, 0.083, 0.009],
  [0.124, 0.039, 0.055, 0.012],
  [0.135, 0, 0, 0.015],
]
function section(rows, y) {
  let k = 1
  while (k < rows.length - 1 && rows[k][0] < y) k++
  const a = rows[k - 1],
    b = rows[k],
    t = T.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1)
  return [1, 2, 3].map((i) => T.MathUtils.lerp(a[i] ?? 0, b[i] ?? 0, t))
}
const bell = (x) => Math.exp(-x * x)

function portrait(a, kit) {
  const { skin, number, helmet } = kit
  const narrow = 1 + ((number % 7) - 3) * 0.009
  const beard = [0.79, 0.96, 0.39, 0.55][number % 4]
  const dark = shade(skin, 0.26),
    lip = new T.Color(skin).lerp(new T.Color('#8e4241'), 0.51)
  function faceZ(x, y, shape) {
    const [w, d, z] = shape ?? section(skull, y)
    const r = Math.abs(x)
    const front = Math.sqrt(Math.max(0, 1 - (r / Math.max(0.00001, w)) ** 2))
    // Soft tissue over the brow, cheekbone and orbicularis, with a separate
    // sharper bridge, nostril wings and folded inner corner at the eyes.
    const eye = bell((r - 0.032) / 0.024)
    const orbit = eye * (0.008 * bell((y + 0.003) / 0.011) - 0.0065 * bell((y - 0.014) / 0.011))
    const cheek = 0.009 * bell((y + 0.023) / 0.019) * bell((r - 0.041) / 0.023)
    const tip = 0.012 * bell((y + 0.038) / 0.008) * bell(r / 0.011)
    const bridge = 0.014 * bell((y + 0.022) / 0.027) * bell(r / (0.009 * narrow))
    const wing = 0.009 * bell((y + 0.043) / 0.006) * bell((r - 0.011) / 0.007)
    const muzzle = 0.008 * bell((y + 0.057) / 0.019) * bell(r / 0.024)
    const chin = 0.006 * bell((y + 0.095) / 0.012) * bell(r / 0.026)
    return z - d * front + orbit - cheek - tip - bridge - wing - muzzle - chin
  }
  const rows = 40
  a.strip(
    rows,
    42,
    skin,
    (u, j) => {
      // Concentrate samples on the nose and eyes, away from the covered scalp.
      const v = j / (rows - 1)
      const y =
        v < 0.16
          ? -0.119 + (0.045 * v) / 0.16
          : v < 0.72
            ? -0.074 + (0.094 * (v - 0.16)) / 0.56
            : 0.02 + (0.115 * (v - 0.72)) / 0.28
      const [rx, rz, cz] = section(skull, y)
      const phi = u * TAU + 0.462 * Math.sin(u * TAU),
        x = rx * Math.sin(phi),
        c = Math.cos(phi),
        r = Math.abs(x)
      const z = c < 0 ? faceZ(x, y, [rx, rz, cz]) : cz + rz * c
      const cheek = bell((r - 0.041) / 0.022) * bell((y + 0.028) / 0.019)
      const socket = bell((r - 0.031) / 0.023) * bell(y / 0.01)
      const beardLine = -0.088 + 0.059 * (r / 0.075) ** 2
      const jaw = c < 0.17 ? 1 - T.MathUtils.smoothstep(y, beardLine - 0.009, beardLine + 0.008) : 0
      const moustache = bell((y + 0.058 + 0.008 * (r / 0.027) ** 3) / 0.005) * bell((r - 0.012) / 0.017)
      const stubble = beard * Math.max(jaw, moustache)
      const complexion = new T.Color(skin).lerp(lip, 0.26 * cheek).lerp(new T.Color(hair), stubble)
      const occlusion =
        1 -
        0.4 * socket -
        0.16 * bell((y + 0.048) / 0.006) * bell(r / 0.018) -
        0.18 * bell((y + 0.118) / 0.019)
      const grain = Math.sin(4177 * x + 2539 * y) * Math.cos(3674 * z) * (0.045 + 0.125 * stubble)
      return [x, y, z, (occlusion + grain) * (helmet ? 0.83 : 1), complexion]
    },
    true,
  )
  for (const side of [-1, 1]) {
    // The eye is an almond-shaped patch. Its edges lie on the skin, and the
    // cornea rises gradually towards the pupil under a shadow from the lid.
    const eyePoint = (u, v) => {
      const q = u * 2 - 1,
        x = -side * 0.031 + 0.015 * q
      const arc = Math.sqrt(Math.max(0, 1 - q * q))
      const y = -0.004 - 0.0014 * side * q + arc * (-0.004 + 0.009 * v)
      return [x, y, faceZ(x, y) - 0.0007 - 0.0044 * arc * (1 - (v - 0.5) ** 2)]
    }
    a.strip(6, 14, '#d4bda4', (u, j) => {
      const [x, y, z] = eyePoint(1 - u, j / 5)
      const r = Math.hypot(u - 0.5, (j / 5 - 0.52) * 0.29)
      return [x, y, z, 0.96 - j * 0.046, r < 0.109 ? '#191818' : r < 0.193 ? '#503021' : '#dcc8ba']
    })
    const rim = [],
      crease = [],
      brow = []
    for (let i = 0; i <= 8; i++) {
      const u = i / 8
      const [x, y, z] = eyePoint(u, 1)
      rim.push([x, y, z - 0.0004])
      crease.push([x, y + 0.003, faceZ(x, y + 0.003) - 0.0004])
      const xb = side * (0.012 + 0.041 * u)
      const yb = 0.009 + 0.006 * Math.sin(u * PI * 0.87)
      brow.push([xb, yb, faceZ(xb, yb) - 0.00025])
    }
    a.pipe(dark, crease, 0.00072, 4)
    a.pipe(hair, rim, 0.00082, 4)
    a.pipe(hair, brow, 0.0027, 5)
    a.pipe(
      hair,
      brow.slice(0, 6).map(([x, y, z]) => [x, y + 0.002, z]),
      0.0017,
      4,
    )
    const [x, y, z] = eyePoint(0.58, 0.64)
    a.oval('#dedbc4', x, y, z - 0.0008, 0.00094, 0.00078, 0.00086, 5, 3)
    const nx = side * 0.009
    a.oval(dark, nx, -0.046, faceZ(nx, -0.046), 0.0037, 0.0017, 0.002, 8, 4)
    a.oval(skin, side * 0.079, -0.019, 0.001, 0.013, 0.032, 0.019, 10, 7)
    a.oval(shade(skin, 0.54), side * 0.088, -0.017, 0.001, 0.006, 0.021, 0.012, 9, 5)
    a.pipe(
      skin,
      [
        [side * 0.085, -0.033, -0.007],
        [side * 0.091, -0.009, -0.01],
        [side * 0.092, 0.004, -0.002],
        [side * 0.091, 0.001, 0.01],
        [side * 0.088, -0.023, 0.012],
      ],
      0.0032,
    )
  }
  a.strip(6, 16, lip, (u, j) => {
    const x = (0.5 - u) * 0.049,
      v = j / 5,
      arc = 1 - (2 * u - 1) ** 2
    const y = -0.07 + 0.0019 * arc + arc * ((v - 0.46) * 0.012 + 0.0017 * bell((Math.abs(x) - 0.006) / 0.004))
    return [
      x,
      y,
      faceZ(x, y) - 0.00055 - arc * 0.004 * Math.sin(PI * v),
      [0.63, 0.88, 0.4, 0.83, 0.71, 0.52][j],
    ]
  })
  const cut = number % 3
  // A swept hairline with shorter sides, receding towards the nape.
  a.strip(
    8,
    34,
    hair,
    (u, j) => {
      const v = j / 7,
        phi = u * TAU,
        c = Math.cos(phi)
      const edge = -0.049 + 0.113 * T.MathUtils.smoothstep(-c, -0.3, 0.88) - 0.016 * bell((c + 0.02) / 0.22)
      const y = T.MathUtils.lerp(edge, 0.135, 1 - (1 - v) ** 1.35),
        [w, d, z] = section(skull, y)
      const tuft = helmet ? 0 : 0.007 + 0.005 * cut
      const flow = Math.sin(phi * 17 + v * 2.1) + 0.32 * Math.sin(phi * 47)
      const width = (0.003 + 0.015 * v + flow * 0.0014) * (1 - v ** 8)
      return [
        (w + width) * Math.sin(phi) + v * v * tuft * 0.8,
        y + tuft * v,
        z + (d + width) * c,
        0.91 + 0.2 * flow,
      ]
    },
    true,
  )
  if (!helmet) {
    for (let i = -9; i <= 9; i++) {
      const x = i * 0.0071,
        c = i / 10
      const z = -0.091 + 0.047 * c * c
      const length = (0.06 + 0.003 * cut) * (1 - 0.32 * c * c)
      const y = 0.069 - 0.012 * c * c + 0.005 * Math.sin(i * 11)
      const path = []
      for (let k = 0; k < 6; k++) {
        const v = k / 5
        path.push([x + 0.021 * v - 0.018 * v * c, y + length * Math.sin(v * 1.52), z + 0.068 * v * v - 0.003])
      }
      a.pipe(shade(hair, 1.6 + 0.57 * Math.sin(i * 33)), path, 0.0058, 5)
    }
  }
}

function head(root, kit) {
  const { skin, low, helmet, official, primary: p, secondary: s, role } = kit
  let a = new Part()
  const n = low ? 7 : 30
  const mask = shade(p, 0.29).lerp(new T.Color('#172441'), 0.48)
  if (!low) portrait(a, kit)
  else {
    a.loft(
      skin,
      [
        [-0.124, 0.027, 0.041, 0, -0.041, 0.55],
        [-0.112, 0.055, 0.069, 0, -0.027, 0.78],
        [-0.069, 0.078, 0.09, 0, -0.011],
        [-0.022, 0.087, 0.098, 0, -0.005],
        [0.028, 0.085, 0.098, 0, 0, 0.73],
        [0.091, 0.08, 0.081],
        [0.118, 0.049, 0.064],
      ],
      n,
    )
    if (!low || official) {
      for (const sign of [-1, 1]) {
        a.oval(skin, sign * 0.084, -0.015, 0.001, 0.015, 0.034, 0.021)
        a.oval(shade(skin, 0.53), sign * 0.094, -0.015, -0.005, 0.007, 0.021, 0.013)
        a.oval(shade(skin, 0.55), sign * 0.033, -0.005, -0.094, 0.022, 0.009, 0.006)
        a.oval('#ded4c7', sign * 0.033, -0.005, -0.098, 0.015, 0.0045, 0.003, 8, 4)
        a.oval('#211b19', sign * 0.033, -0.005, -0.1, 0.005, 0.005, 0.0025, 8, 4)
        a.pipe(
          hair,
          [
            [sign * 0.014, 0.008, -0.1],
            [sign * 0.036, 0.013, -0.096],
            [sign * 0.056, 0.011, -0.082],
          ],
          0.004,
        )
      }
      a.loft(
        skin,
        [
          [-0.055, 0.015, 0.008, 0, -0.104, 0.62],
          [-0.044, 0.016, 0.016, 0, -0.111],
          [-0.013, 0.009, 0.012, 0, -0.099],
          [0.012, 0.008, 0.006, 0, -0.09],
        ],
        9,
      )
      a.oval(shade(skin, 0.44), 0, -0.073, -0.101, 0.026, 0.0045, 0.003, 10, 4)
      a.loft(
        shade(hair, 1.5),
        [
          [-0.125, 0.033, 0.045, 0, -0.042],
          [-0.109, 0.061, 0.073, 0, -0.024],
          [-0.091, 0.071, 0.081, 0, -0.02],
        ],
        14,
      )
      for (const sign of [-1, 1]) {
        a.pipe(
          shade(hair, 1.4),
          [
            [sign * 0.076, -0.034, -0.045],
            [sign * 0.063, -0.08, -0.069],
            [sign * 0.046, -0.1, -0.08],
          ],
          0.009,
        )
        a.pipe(
          shade(hair, 1.4),
          [
            [sign * 0.035, -0.068, -0.097],
            [sign * 0.023, -0.061, -0.102],
            [sign * 0.004, -0.06, -0.104],
          ],
          0.004,
        )
      }
    }
    a.loft(
      hair,
      [
        [-0.061, 0.079, 0.073, 0, 0.032],
        [-0.002, 0.09, 0.085, 0, 0.025],
        [0.05, 0.092, 0.106],
        [0.1, 0.082, 0.095],
        [0.134, 0.045, 0.058],
        [0.14, 0, 0],
      ],
      n,
    )
  }
  const skullMesh = !low && helmet ? a.mesh('head', root, skinSurface) : null
  if (helmet) {
    if (!low) a = new Part()
    a.loft(
      mask,
      [
        [0.016, 0.112, 0.12],
        [0.031, 0.119, 0.13],
        [0.062, 0.118, 0.128],
        [0.089, 0.112, 0.119],
        [0.113, 0.101, 0.107],
        [0.131, 0.088, 0.094],
        [0.154, 0.055, 0.061],
        [0.163, 0, 0],
      ],
      n,
    )
    a.oval(mask, 0, 0.023, -0.117, 0.114, 0.011, 0.073, n, 5)
    a.loft(
      mask,
      [
        [-0.082, 0.105, 0.105],
        [-0.042, 0.116, 0.122],
        [0.02, 0.119, 0.13],
      ],
      n,
      -2.06,
      4.12,
    )
    if (!low) {
      a.loft(
        shade(mask, 1.5),
        [
          [0.014, 0.115, 0.123],
          [0.021, 0.117, 0.127],
        ],
        18,
      )
      // Bonded rim, tapered nape protector and twin crown vents.
      a.loft(
        shade(mask, 0.49),
        [
          [-0.089, 0.103, 0.103],
          [-0.078, 0.11, 0.112],
          [-0.071, 0.11, 0.112],
        ],
        20,
        -2.06,
        4.12,
      )
      a.loft(
        shade(mask, 1.65),
        [
          [0.029, 0.12, 0.131],
          [0.034, 0.12, 0.131],
        ],
        30,
      )
      a.loft(
        '#182436',
        [
          [-0.118, 0.079, 0.096],
          [-0.098, 0.092, 0.113],
          [-0.071, 0.108, 0.115],
        ],
        14,
        -1.08,
        2.16,
      )
      a.loft(
        s,
        [
          [-0.108, 0.088, 0.107],
          [-0.105, 0.09, 0.108],
        ],
        12,
        -0.69,
        1.38,
      )
      a.loft(
        shade(mask, 1.5),
        [
          [0.053, 0.012, 0.004, 0, -0.13],
          [0.061, 0.023, 0.005, 0, -0.128],
          [0.087, 0.024, 0.005, 0, -0.122],
        ],
        9,
      )
      a.loft(
        s,
        [
          [0.055, 0.004, 0.002, 0, -0.135],
          [0.064, 0.019, 0.003, 0, -0.133],
          [0.086, 0.02, 0.003, 0, -0.126],
        ],
        10,
      )
      for (const sign of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const z = 0.013 + 0.025 * i
          a.oval('#0d182a', sign * (0.11 - 0.004 * i), 0.089, z, 0.004, 0.006, 0.011, 8, 4)
        }

        a.pipe(
          '#202936',
          [
            [sign * 0.097, -0.061, -0.039],
            [sign * 0.083, -0.091, -0.034],
            [sign * 0.044, -0.123, -0.046],
            [0, -0.126, -0.055],
          ],
          0.0065,
          6,
        )
        a.oval('#1a2030', sign * 0.115, -0.018, -0.039, 0.006, 0.017, 0.018, 10, 5)
        a.oval('#89969d', sign * 0.12, -0.018, -0.039, 0.005, 0.009, 0.009, 8, 4)
        a.pipe(
          '#1f2a3c',
          [
            [sign * 0.113, -0.031, -0.04],
            [sign * 0.119, -0.061, -0.063],
            [sign * 0.115, -0.091, -0.065],
          ],
          0.006,
          6,
        )
      }
      a.pipe(
        mask,
        [
          [-0.011, 0.078, -0.132],
          [0, 0.064, -0.137],
          [0.012, 0.08, -0.132],
        ],
        0.004,
      )
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 3; j++)
          a.oval('#0a111b', sign * 0.114, -0.048, -0.006 + j * 0.015, 0.009, 0.009, 0.005, 7, 4)
        a.oval('#9cabb4', sign * 0.12, 0.003, -0.033, 0.005, 0.009, 0.009, 7, 4)
        a.pipe(
          rubber,
          [
            [sign * 0.119, 0.001, -0.034],
            [sign * 0.131, -0.05, -0.069],
            [sign * 0.115, -0.119, -0.065],
          ],
          0.006,
        )
        a.pipe(
          '#516071',
          [
            [sign * 0.109, -0.036, -0.092],
            [sign * 0.103, -0.13, -0.082],
          ],
          0.0035,
        )
        a.pipe(
          '#596474',
          [
            [sign * 0.041, -0.031, -0.165],
            [sign * 0.04, -0.132, -0.149],
          ],
          0.003,
        )
      }
    }
    for (let j = 0; j < (low ? 1 : 4); j++) {
      const path = []
      for (let i = -6; i <= 6; i++) {
        const t = (i * PI) / 12
        path.push([
          (0.128 - j * 0.004) * Math.sin(t),
          -0.033 - j * 0.033 + 0.01 * Math.abs(Math.sin(t)),
          -0.053 - (0.118 - j * 0.007) * Math.cos(t),
        ])
      }
      a.pipe('#46505a', path, 0.0036, 4)
    }
  } else if (official || role === 'fielder') {
    const cap = official ? ivory : p
    a.loft(
      cap,
      [
        [0.022, 0.1, 0.118],
        [0.084, 0.1, 0.115],
        [0.127, 0.083, 0.093],
        [0.139, 0.076, 0.071],
        [0.142, 0, 0],
      ],
      n,
    )
    a.oval(cap, 0, 0.023, official ? 0 : -0.12, official ? 0.185 : 0.098, 0.013, official ? 0.2 : 0.074, n, 4)
    if (official) {
      a.loft(
        rubber,
        [
          [0.03, 0.102, 0.12],
          [0.061, 0.101, 0.119],
        ],
        n,
      )
      for (const sign of [-1, 1]) {
        a.oval('#19293d', sign * 0.036, -0.009, -0.102, 0.034, 0.019, 0.009, 8, 4)
        a.pipe(
          rubber,
          [
            [0, -0.004, -0.11],
            [sign * 0.063, -0.004, -0.099],
            [sign * 0.09, 0, 0.006],
          ],
          0.004,
        )
      }
    }
  }
  if (skullMesh) {
    a.mesh('helmet', skullMesh, shell)
    return skullMesh
  }
  return a.mesh('head', root, low ? cloth : skinSurface)
}

// Limbs are modelled along +Y from the proximal joint to the distal joint.
// The rig scales the longitudinal axis to match the solved endpoints.
function trousers(upper, lower, kit, sign) {
  const quad = [
    [-0.091, 0, 0],
    [-0.064, 0.063, 0.075],
    [-0.03, 0.081, 0.093],
    [0.02, 0.092, 0.104],
    [0.085, 0.097, 0.108],
    [0.141, 0.096, 0.105],
    [0.228, 0.087, 0.1],
    [0.298, 0.08, 0.089],
    [0.361, 0.078, 0.085],
    [0.416, 0.076, 0.077],
    [0.461, 0.07, 0.068],
    [0.486, 0.052, 0.051],
    [0.507, 0.024, 0.026],
    [0.514, 0, 0],
  ]
  const calf = [
    [-0.068, 0, 0],
    [-0.056, 0.041, 0.044],
    [-0.034, 0.063, 0.065],
    [0.015, 0.075, 0.076],
    [0.115, 0.073, 0.082],
    [0.16, 0.072, 0.08],
    [0.215, 0.069, 0.072],
    [0.27, 0.065, 0.067],
    [0.322, 0.06, 0.059],
    [0.364, 0.064, 0.06],
    [0.393, 0.068, 0.071],
    [0.428, 0.068, 0.069],
    [0.435, 0.034, 0.036],
    [0.451, 0, 0],
  ]
  for (const [part, contour, isUpper] of [
    [upper, quad, true],
    [lower, calf, false],
  ]) {
    function point(phi, y, lift = 0) {
      const [w, d] = section(contour, y)
      const c = Math.cos(phi),
        s = Math.sin(phi),
        side = s * sign
      const fold = isUpper
        ? 0.0053 * Math.sin(88 * y + 2 * side + 3 * c) * bell((y - 0.339) / 0.074) +
          0.0048 * Math.sin(56 * y - 6 * c) * bell((y - 0.071) / 0.098)
        : 0.0066 * Math.sin(103 * y + 1.8 * side - 1.76 * c) * bell((y - 0.347) / 0.061) +
          0.0043 * Math.sin(91 * y + 2 * c - 3 * side) * bell((y - 0.055) / 0.079)
      const bulge = isUpper ? 0.009 * bell((y - 0.146) / 0.135) : -0.012 * bell((y - 0.147) / 0.081)
      const shadow = isUpper ? 1 - 0.213 * bell((y + 0.04) / 0.085) : 1 - 0.19 * bell((y - 0.408) / 0.031)
      const ao = shadow * (0.957 + 0.081 * side + 0.043 * c + 12 * fold)
      return [
        s * (w + lift + fold),
        y,
        c * (d + lift + fold) + bulge,
        ao,
        side > 0.919 ? kit.shadeKit : kit.primary,
      ]
    }
    const bottom = contour[0][0],
      top = contour.at(-1)[0]
    part.strip(18, 14, kit.primary, (u, j) => point(u * TAU, bottom + ((top - bottom) * j) / 17), true)
    part.strip(14, 1, kit.secondary, (u, j) => {
      const y = isUpper ? 0.022 + (0.421 * j) / 13 : 0.012 + (0.39 * j) / 13
      return point(sign * PI * 0.5 + (u - 0.5) * 0.095, y, 0.0025).slice(0, 4)
    })
  }
}

function spikes(part, kit, sign) {
  const { primary, secondary, shadeKit } = kit
  const graphite = '#273040',
    trim = '#bbc8d0'
  const sole = [
    [-0.093, 0.057, 0.125, 0, -0.049],
    [-0.087, 0.062, 0.134, 0, -0.052],
    [-0.078, 0.063, 0.14, 0, -0.054],
    [-0.066, 0.065, 0.142, 0, -0.054],
    [-0.059, 0.063, 0.144, 0, -0.056],
  ]
  part.loft(graphite, [[-0.093, 0, 0], sole[0], sole[1]], 13)
  part.loft(trim, sole.slice(1), 13)
  part.loft(
    ivory,
    [
      sole.at(-1),
      [-0.048, 0.064, 0.142, 0, -0.059],
      [-0.034, 0.061, 0.134, 0, -0.058],
      [-0.025, 0.061, 0.12, 0, -0.049],
      [-0.016, 0.058, 0.101, 0, -0.036],
      [0.002, 0.056, 0.078, 0, -0.017],
      [0.023, 0.055, 0.063, 0, -0.003],
      [0.047, 0.051, 0.056, 0, 0, 0.7],
      [0.049, 0.042, 0.042, 0, 0, 0.57],
    ],
    13,
  )
  part.loft(
    shadeKit,
    [
      [0.029, 0.056, 0.064],
      [0.043, 0.056, 0.059],
      [0.044, 0.051, 0.051],
    ],
    11,
  )
  for (let i = 0; i < 4; i++) {
    const y = 0.011 - i * 0.0099,
      z = -0.083 - i * 0.017
    for (const s of [-1, 1]) {
      part.pipe(
        trim,
        [
          [s * 0.027, y - 0.002, z],
          [s * 0.009, y + 0.007, z - 0.007],
          [-s * 0.025, y - 0.012, z - 0.019],
        ],
        0.0029,
        4,
      )
      part.oval(graphite, s * 0.027, y - 0.003, z, 0.004, 0.003, 0.004, 5, 3)
    }
  }
  for (const s of [-1, 1]) {
    const x = s * sign
    part.pipe(
      primary,
      [
        [x * 0.045, 0.014, 0.023],
        [x * 0.058, -0.015, -0.015],
        [x * 0.062, -0.045, -0.068],
        [x * 0.052, -0.048, -0.127],
      ],
      0.0072,
      6,
    )
    part.pipe(
      secondary,
      [
        [x * 0.053, -0.004, -0.031],
        [x * 0.063, -0.033, -0.067],
        [x * 0.057, -0.042, -0.098],
      ],
      0.004,
      5,
    )
    part.pipe(
      shadeKit,
      [
        [x * 0.042, -0.019, 0.043],
        [x * 0.054, -0.044, 0.021],
        [x * 0.056, -0.056, 0.008],
      ],
      0.005,
      5,
    )
    for (let i = 0; i < 4; i++) {
      const z = 0.026 - 0.051 * i
      part.loft(
        graphite,
        [
          [-0.099, 0.005, 0.006, x * 0.034, z],
          [-0.091, 0.011, 0.012, x * 0.034, z],
        ],
        5,
      )
    }
  }
  part.oval(primary, 0, -0.031, 0.069, 0.036, 0.019, 0.008, 10, 5)
}

function legs(root, kit, sign) {
  const { primary: p, secondary: s, low, padded, shadeKit: dark } = kit
  const n = low ? 7 : 12,
    a = new Part(),
    b = new Part(),
    c = new Part()
  if (!low) trousers(a, b, kit, sign)
  else {
    a.loft(
      p,
      [
        [-0.074, 0, 0],
        [-0.061, 0.061, 0.07],
        [-0.018, 0.097, 0.11, 0, 0, 0.72],
        [0.117, 0.095, 0.106],
        [0.32, 0.078, 0.087],
        [0.416, 0.077, 0.085, 0, 0.004, 0.78],
        [0.491, 0.051, 0.048],
        [0.506, 0, 0],
      ],
      n,
    )
    b.loft(
      p,
      [
        [-0.073, 0, 0],
        [-0.056, 0.056, 0.055],
        [0.008, 0.076, 0.081],
        [0.157, 0.074, 0.084, 0, -0.012],
        [0.326, 0.059, 0.056],
        [0.417, 0.071, 0.071, 0, 0, 0.7],
        [0.452, 0.038, 0.035],
        [0.461, 0, 0],
      ],
      n,
    )
  }
  if (padded) {
    // +Z points down the knee's facing direction, along the front of the pad.
    for (let i = 0; i < 3; i++) {
      const y = 0.052 + i * 0.133
      if (!low)
        b.loft(
          ice,
          [
            [y, 0.085 - i * 0.005, 0.097 - i * 0.008, 0, -0.007],
            [y + 0.035, 0.085 - i * 0.005, 0.097 - i * 0.008, 0, -0.007],
          ],
          10,
        )
    }
    b.loft(
      ice,
      [
        [-0.073, 0.079, 0.048, 0, 0.061],
        [-0.037, 0.099, 0.068, 0, 0.06],
        [0.087, 0.101, 0.064, 0, 0.06],
        [0.356, 0.088, 0.059, 0, 0.06],
        [0.416, 0.098, 0.064, 0, 0.06],
        [0.434, 0.076, 0.044, 0, 0.06],
      ],
      n,
    )
    b.oval(ivory, 0, 0.007, 0.11, 0.096, 0.079, 0.032, n, 5)
    b.loft(
      dark,
      [
        [0.079, 0.099, 0.038, 0, 0.096],
        [0.114, 0.099, 0.038, 0, 0.095],
      ],
      n,
    )
    if (!low) {
      for (let i = -3; i <= 3; i++) {
        const z = 0.12 - 0.004 * i * i
        b.loft(
          ivory,
          [
            [0.106, 0.009, 0.008, i * 0.027, z],
            [0.125, 0.014, 0.02, i * 0.027, z],
            [0.36, 0.013, 0.019, i * 0.023, z],
            [0.389, 0.01, 0.012, i * 0.024, z],
          ],
          7,
        )
      }
      for (let i = -2; i <= 2; i++)
        b.oval(ice, i * 0.032, 0.005, 0.138 - i * i * 0.004, 0.014, 0.056, 0.007, 7, 4)
      b.loft(
        ivory,
        [
          [0.377, 0.093, 0.036, 0, 0.104],
          [0.408, 0.102, 0.042, 0, 0.1],
          [0.434, 0.086, 0.03, 0, 0.105],
        ],
        n,
      )
      b.pipe(
        s,
        [
          [-0.068, 0.096, 0.127],
          [0, 0.096, 0.136],
          [0.068, 0.096, 0.127],
        ],
        0.005,
      )
    }
  }
  if (!low) spikes(c, kit, sign)
  else {
    c.loft(
      ice,
      [
        [-0.095, 0, 0],
        [-0.094, 0.055, 0.129, 0, -0.046],
        [-0.08, 0.063, 0.142, 0, -0.051],
        [-0.066, 0.065, 0.14, 0, -0.05],
      ],
      n,
    )
    c.loft(
      ivory,
      [
        [-0.069, 0.064, 0.14, 0, -0.05],
        [-0.039, 0.063, 0.135, 0, -0.051],
        [0.005, 0.054, 0.087, 0, -0.018],
        [0.034, 0.047, 0.059],
      ],
      n,
    )
  }
  return [a.mesh('thigh', root), b.mesh('shin', root), c.mesh('shoe', root)]
}

function sleeve(upper, lower, kit, sign) {
  const { primary, secondary, shadeKit, skin } = kit
  const sleeveRows = [
    [-0.076, 0, 0],
    [-0.067, 0.049, 0.05],
    [-0.035, 0.076, 0.077],
    [0.011, 0.084, 0.084],
    [0.06, 0.082, 0.079],
    [0.112, 0.077, 0.072],
    [0.172, 0.069, 0.069],
    [0.19, 0.072, 0.069],
    [0.196, 0.061, 0.064],
  ]
  upper.strip(
    15,
    16,
    primary,
    (u, j) => {
      const y = -0.076 + (0.272 * j) / 14
      const [rx, rz] = section(sleeveRows, y)
      const angle = u * TAU,
        x = Math.sin(angle),
        z = Math.cos(angle)
      const ripple = 0.0031 * Math.sin(y * 96 + x * 4.3 + z * 1.8) * bell((y - 0.106) / 0.083)
      const light = 0.91 + 0.11 * x * sign + 0.075 * z - 0.23 * bell((y - 0.191) / 0.01) + ripple * 17
      const panel = x * sign < -0.55 ? shadeKit : primary
      return [(rx + ripple) * x, y, (rz + ripple) * z, light, panel]
    },
    true,
  )
  upper.loft(
    secondary,
    [
      [0.166, 0.073, 0.072],
      [0.18, 0.075, 0.072],
    ],
    18,
  )
  upper.loft(
    shadeKit,
    [
      [0.181, 0.075, 0.073],
      [0.196, 0.073, 0.071],
      [0.196, 0.047, 0.048],
    ],
    18,
  )
  upper.loft(
    secondary,
    [
      [-0.057, 0.058, 0.059],
      [-0.033, 0.079, 0.079],
      [0.017, 0.086, 0.087],
      [0.09, 0.085, 0.081],
      [0.167, 0.074, 0.073],
    ],
    3,
    sign * PI * 0.5 - 0.12,
    0.24,
  )
  const arm = kit.official ? primary : skin
  upper.loft(
    arm,
    [
      [0.164, 0.052, 0.053, 0, 0.002, 0.54],
      [0.19, 0.059, 0.062, 0, 0.002, 0.64],
      [0.201, 0.057, 0.061, 0, 0.003, 0.84],
      [0.221, 0.055, 0.059, 0, 0.005],
      [0.244, 0.053, 0.055, 0, 0.005],
      [0.267, 0.049, 0.052, 0, 0.002],
      [0.291, 0.045, 0.047, 0, 0, 0.98],
      [0.313, 0.041, 0.043, 0, -0.002, 0.88],
      [0.334, 0.036, 0.035, 0, -0.007, 0.81],
      [0.349, 0.017, 0.018, 0, -0.009, 0.7],
      [0.353, 0, 0],
    ],
    16,
  )
  const contour = [
    [-0.041, 0, 0],
    [-0.033, 0.024, 0.027],
    [-0.018, 0.036, 0.038],
    [0.017, 0.045, 0.041],
    [0.056, 0.051, 0.049],
    [0.095, 0.049, 0.047],
    [0.132, 0.044, 0.042],
    [0.207, 0.034, 0.032],
    [0.24, 0.032, 0.029],
    [0.282, 0.031, 0.025],
    [0.312, 0.031, 0.024],
    [0.333, 0.027, 0.022],
    [0.347, 0, 0],
  ]
  lower.strip(
    15,
    12,
    arm,
    (u, j) => {
      const y = -0.041 + (0.388 * j) / 14,
        [rx, rz] = section(contour, y)
      const theta = u * TAU,
        c = Math.cos(theta),
        s = Math.sin(theta)
      const muscle = bell((y - 0.092) / 0.1) * Math.cos(3 * theta + sign * y * 11)
      return [
        s * (rx + 0.0028 * muscle) + sign * 0.003 * bell((y - 0.061) / 0.07),
        y,
        c * (rz + 0.003 * muscle),
        0.94 + 0.066 * muscle - 0.14 * bell(y / 0.028) + 0.07 * c,
      ]
    },
    true,
  )
  const tape = kit.padded ? ivory : primary
  lower.loft(
    tape,
    [
      [0.214, 0.033, 0.029],
      [0.22, 0.038, 0.035],
      [0.238, 0.039, 0.035],
      [0.259, 0.038, 0.033],
      [0.268, 0.033, 0.03],
    ],
    16,
  )
  lower.loft(
    secondary,
    [
      [0.223, 0.039, 0.036],
      [0.231, 0.04, 0.037],
    ],
    16,
  )
  lower.loft(
    shadeKit,
    [
      [0.245, 0.04, 0.036],
      [0.258, 0.039, 0.035],
    ],
    16,
  )
}

function glove(part, kit, sign) {
  const { primary, secondary, shadeKit } = kit
  // The grip passes along the local Y axis, between the palm and the curled
  // fingers. Each knuckle has a separate panel with a flex groove.
  part.loft(
    '#95aabc',
    [
      [-0.055, 0.036, 0.033],
      [-0.046, 0.048, 0.047],
      [0.038, 0.05, 0.046],
      [0.054, 0.038, 0.034],
    ],
    14,
  )
  for (let i = 0; i < 4; i++) {
    const y = (i - 1.5) * 0.025,
      scale = i === 0 ? 0.88 : 1
    for (const z of [-1, 1]) {
      part.loft(
        ivory,
        [
          [y - 0.011, 0.035 * scale, 0.018, 0, z * 0.03, 0.66],
          [y - 0.008, 0.049 * scale, 0.023, 0, z * 0.03],
          [y + 0.006, 0.05 * scale, 0.024, 0, z * 0.03],
          [y + 0.011, 0.033 * scale, 0.018, 0, z * 0.03, 0.71],
        ],
        10,
      )
    }
    part.oval(kit.secondary, sign * 0.047 * scale, y, -0.027, 0.005, 0.008, 0.012, 7, 4)
    part.oval('#f1f1e8', -sign * 0.029, y, -0.021, 0.027 * scale, 0.012, 0.023, 7, 4)
  }
  part.loft(
    ivory,
    [
      [-0.048, 0.017, 0.03, sign * 0.038, 0],
      [-0.038, 0.023, 0.043, sign * 0.04, 0],
      [0.028, 0.024, 0.043, sign * 0.041, 0],
      [0.044, 0.018, 0.034, sign * 0.036, 0],
    ],
    12,
  )
  part.oval(shadeKit, sign * 0.06, 0, 0, 0.007, 0.03, 0.032, 9, 5)
  part.oval(primary, sign * 0.064, 0, 0, 0.006, 0.026, 0.028, 9, 5)
  part.pipe(
    secondary,
    [
      [sign * 0.071, 0.017, -0.013],
      [sign * 0.071, -0.011, 0],
      [sign * 0.071, 0.014, 0.014],
    ],
    0.0031,
  )
  part.pipe(
    ivory,
    [
      [-sign * 0.022, 0.019, 0.04],
      [-sign * 0.043, 0.014, 0.036],
      [-sign * 0.054, 0.002, 0.004],
      [-sign * 0.046, -0.031, -0.014],
    ],
    0.019,
    8,
  )
}

function bareHand(part, skin, sign, fingers = part) {
  part.loft(
    skin,
    [
      [-0.067, 0.023, 0.017],
      [-0.054, 0.031, 0.022],
      [-0.031, 0.038, 0.024],
      [-0.004, 0.042, 0.022],
      [0.017, 0.041, 0.017],
      [0.024, 0.029, 0.013],
      [0.025, 0, 0],
    ],
    12,
  )
  for (let i = 0; i < 4; i++) {
    const x = sign * (i - 1.5) * 0.019,
      length = [0.072, 0.078, 0.073, 0.057][i]
    const tip = x + 0.001 * sign * (i - 2)
    const start = 0.01 - (i === 3 ? 0.008 : 0)
    const r = i === 3 ? 0.008 : 0.0092
    fingers.loft(
      skin,
      [
        [start, r * 1.1, r, x, 0, 0.77],
        [start + length * 0.18, r * 1.05, r * 1.12, x, 0],
        [start + length * 0.46, r, r, x, -0.004],
        [start + length * 0.66, r * 0.96, r, tip, -0.01, 0.91],
        [start + length * 0.86, r * 0.88, r * 0.96, tip, -0.019],
        [start + length * 0.96, r * 0.75, r * 0.73, tip, -0.025],
        [start + length, r * 0.36, r * 0.44, tip, -0.028],
        [start + length * 1.013, 0, 0, tip, -0.028],
      ],
      8,
    )
    fingers.oval(shade(skin, 1.14), tip, start + length * 0.835, -0.011, 0.005, 0.006, 0.0016, 6, 4)
  }
  part.loft(
    skin,
    [
      [-0.051, 0.016, 0.014, -sign * 0.019, -0.007],
      [-0.031, 0.018, 0.017, -sign * 0.032, -0.014],
      [-0.008, 0.015, 0.016, -sign * 0.046, -0.022],
      [0.011, 0.013, 0.014, -sign * 0.047, -0.034],
      [0.029, 0.012, 0.012, -sign * 0.039, -0.042],
      [0.038, 0, 0, -sign * 0.033, -0.045],
    ],
    9,
  )
}

function arms(root, kit, sign) {
  const { primary: p, secondary: s, low, skin, padded, official } = kit
  const a = new Part(),
    b = new Part(),
    c = new Part()
  const n = low ? 7 : 12,
    arm = official ? p : skin
  if (!low) sleeve(a, b, kit, sign)
  else {
    a.loft(
      p,
      [
        [-0.069, 0, 0],
        [-0.064, 0.024, 0.029],
        [-0.044, 0.064, 0.066],
        [0.023, 0.08, 0.081],
        [0.119, 0.075, 0.076],
        [0.202, 0.068, 0.07],
        [0.226, 0.065, 0.066, 0, 0, 0.73],
        [0.224, 0.048, 0.048, 0, 0, 0.42],
      ],
      n,
    )
    a.loft(
      s,
      [
        [0.183, 0.071, 0.073],
        [0.201, 0.07, 0.072],
      ],
      n,
    )
    a.loft(
      arm,
      [
        [0.196, 0.056, 0.055, 0, 0, 0.47],
        [0.246, 0.055, 0.055],
        [0.304, 0.042, 0.043],
        [0.342, 0.025, 0.024],
        [0.353, 0, 0],
      ],
      n,
    )
    b.loft(
      arm,
      [
        [-0.043, 0, 0],
        [-0.026, 0.035, 0.033],
        [0.046, 0.052, 0.048],
        [0.116, 0.047, 0.043],
        [0.232, 0.032, 0.031],
        [0.277, 0.029, 0.03],
        [0.332, 0.027, 0.025],
        [0.345, 0, 0],
      ],
      n,
    )
  }
  const fingers = official && sign === 1 && !low ? new Part() : c
  const merged = low && !official
  const hand = merged ? b : c,
    h = merged ? 0.32 : 0
  if (padded) {
    if (low) hand.oval(ice, 0, h, 0, 0.056, 0.051, 0.065, n, 5)
    else glove(hand, kit, sign)
  } else if (official && low) {
    hand.oval(skin, 0, 0, 0, 0.044, 0.056, 0.036, n, 5)
    hand.oval(skin, sign * 0.036, 0.005, -0.019, 0.017, 0.034, 0.018, 8, 4)
  } else {
    if (low) hand.oval(skin, 0, h, 0, 0.042, 0.072, 0.031, n, 5)
    else bareHand(hand, skin, sign, fingers)
  }
  const palm = merged ? null : c.mesh('hand', root)
  if (official && sign === 1) {
    if (!low) fingers.mesh('open fingers', palm)
    const index = new Part()
    index.loft(
      skin,
      [
        [0.02, 0.015, 0.015],
        [0.069, 0.013, 0.014],
        [0.123, 0.011, 0.011],
        [0.132, 0, 0],
      ],
      8,
    )
    index.mesh('raised finger', palm).visible = false
  }
  return [a.mesh('sleeve', root), b.mesh('forearm', root), palm]
}

function willowPrint(part, sections, secondary, hand) {
  if (typeof document === 'undefined') return cloth
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 1024
  const c = canvas.getContext('2d')
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 256, 1024)
  // The upper-left texel stays white for the rubber grip and toe protector.
  const wood = c.createLinearGradient(20, 0, 226, 0)
  wood.addColorStop(0, '#dab784')
  wood.addColorStop(0.46, '#f9e6b5')
  wood.addColorStop(1, '#e9c890')
  c.fillStyle = wood
  c.fillRect(12, 12, 232, 1012)
  for (let i = 0; i < 37; i++) {
    c.strokeStyle = i % 4 ? '#f7efc83f' : '#99653169'
    c.lineWidth = i % 4 ? 0.8 : 1.65
    const x = i * 6 + 22 + Math.sin(i * 7) * 2
    c.beginPath()
    c.moveTo(x, 8)
    c.bezierCurveTo(x + 7, 300, x + 1, 590, x - 3, 1024)
    c.stroke()
  }
  c.beginPath()
  c.moveTo(38, 12)
  c.lineTo(128, 212)
  c.lineTo(218, 12)
  c.fillStyle = '#b476472d'
  c.fill()
  c.fillStyle = '#132132'
  c.beginPath()
  c.moveTo(28, 54)
  c.lineTo(228, 85)
  c.lineTo(228, 379)
  c.lineTo(28, 444)
  c.closePath()
  c.fill()
  c.save()
  c.transform(1, -0.32, 0, 1, 0, 102)
  c.fillStyle = secondary
  c.fillRect(28, 6, 200, 17)
  c.fillRect(28, 304, 200, 12)
  c.fillStyle = '#fff'
  c.fillRect(28, 323, 200, 10)
  c.textAlign = 'center'
  c.font = '900 italic 152px sans-serif'
  c.fillText('NF', 126, 210, 178)
  c.font = 'bold 25px sans-serif'
  c.fillText('NIGHTFALL', 129, 254, 165)
  c.restore()
  c.fillStyle = '#132132'
  c.fillRect(28, 865, 200, 65)
  c.fillStyle = secondary
  c.fillRect(28, 937, 200, 14)
  c.fillStyle = '#eee7d9'
  c.font = 'bold 33px sans-serif'
  c.textAlign = 'center'
  c.fillText('01 / PRO', 128, 909)
  part.uvs.fill(0.0039)
  for (const face of [-1, 1]) {
    const start = part.uvs.length
    part.strip(22, 8, '#ffffff', (u, j) => {
      const x = (u - 0.5) * 0.1 * face,
        y = -0.716 + (0.539 * j) / 21
      const [, depth] = section(sections, y)
      const z = face === -1 ? -0.0174 : depth * (1 - (0.415 * Math.abs(x)) / 0.054) + 0.001
      return [x, y, z]
    })
    for (let i = start; i < part.uvs.length; i += 2) {
      part.uvs[i] = 0.091 + 0.818 * (hand === -1 ? 1 - part.uvs[i] : part.uvs[i])
      part.uvs[i + 1] = 0.967 * part.uvs[i + 1]
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.51 })
}

function blade(root, kit) {
  const a = new Part(),
    wood = '#f4d395',
    dark = '#182844',
    s = kit.secondary
  // Flat striking face (-Z), rounded edges, pronounced spine on the back.
  const sections = [
    [-0.73, 0.05, 0.013],
    [-0.715, 0.054, 0.018],
    [-0.62, 0.054, 0.024],
    [-0.54, 0.054, 0.032],
    [-0.242, 0.054, 0.024],
    [-0.171, 0.053, 0.018],
    [-0.146, 0.018, 0.014],
  ]
  const profile = [
    [-1, -0.7],
    [-0.94, -1],
    [0.94, -1],
    [1, -0.7],
    [1, 0.48],
    [0.84, 0.64],
    [0, 1],
    [-0.84, 0.64],
    [-1, 0.48],
  ].reverse()
  a.strip(
    sections.length,
    profile.length,
    wood,
    (t, j) => {
      const [y, rx, rz] = sections[j],
        [x, z] = profile[Math.round(t * profile.length)]
      return [x * rx, y, z < 0 ? z * 0.017 : z * rz, z < 0 ? 1 : 0.85]
    },
    true,
  )
  a.loft(
    dark,
    [
      [-0.736, 0, 0],
      [-0.735, 0.061, 0.021],
      [-0.718, 0.061, 0.021],
    ],
    12,
  )
  a.loft(
    '#493132',
    [
      [-0.163, 0.017, 0.017],
      [0.147, 0.016, 0.016],
      [0.152, 0, 0],
    ],
    10,
  )
  a.loft(
    s,
    [
      [-0.155, 0.018, 0.018],
      [-0.12, 0.018, 0.018],
    ],
    10,
  )
  a.loft(
    s,
    [
      [0.105, 0.018, 0.018],
      [0.143, 0.018, 0.018],
    ],
    10,
  )
  if (!kit.low) {
    for (let i = 0; i < 4; i++) {
      a.loft(
        ivory,
        [
          [0.11 + 0.009 * i, 0.0186, 0.0186],
          [0.113 + 0.009 * i, 0.0186, 0.0186],
        ],
        10,
      )
      a.loft(
        dark,
        [
          [-0.148 + 0.008 * i, 0.0185, 0.0185],
          [-0.145 + 0.008 * i, 0.0185, 0.0185],
        ],
        10,
      )
    }
  }
  return a.mesh('willow', root, kit.low ? cloth : willowPrint(a, sections, s, kit.hand))
}

export function model({ role, primary, secondary, name, team, number, skin, detail, hand = 1 }) {
  const root = new T.Group(),
    official = role === 'umpire'
  const kit = {
    role,
    hand,
    official,
    name: name || 'RAZA',
    team: team || 'NIGHTFALL',
    number: number ?? 7,
    primary: official ? '#252e42' : primary || '#0953cd',
    secondary: official ? '#f7f8fa' : secondary || '#3af4dc',
    skin: skin ?? '#a76441',
    low: detail === 'low',
    padded: role === 'batter' || role === 'keeper',
    helmet: role === 'batter' || role === 'keeper',
  }
  kit.shadeKit = shade(kit.primary, 0.54)
  root.name = role
  const rig = {
    root,
    torso: torso(root, kit),
    head: head(root, kit),
    bat: role === 'batter' ? blade(root, kit) : null,
    legs: [-1, 1].map((sign) => legs(root, kit, sign)),
    arms: [-1, 1].map((sign) => arms(root, kit, sign)),
  }
  if (!kit.low)
    root.traverse((mesh) => {
      if (mesh.isMesh) mesh.receiveShadow = true
    })
  return rig
}
