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
const leather = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.54 })
const skinSurface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
const shell = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.13 })
const shade = (c, s) => new T.Color(c).multiplyScalar(s)

class Part {
  positions = []
  colors = []
  indices = []
  uvs = []
  strip(rows, n, paint, sample, closed = false, tile = this.tile) {
    const first = this.positions.length / 3,
      stride = closed ? n : n + 1
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < stride; i++) {
        const [x, y, z, brightness = 1, color = paint] = sample(i / n, j)
        this.positions.push(x, y, z)
        const c = shade(color, brightness)
        this.colors.push(c.r, c.g, c.b)
        const u = i / n,
          v = j / (rows - 1)
        // Mirror fabric around closed sections so the last panel doesn't
        // squeeze a whole texture into the seam.
        if (tile) {
          const along = closed ? 1 - Math.abs(2 * u - 1) : u
          this.uvs.push((tile[0] + tile[2] * along) / 256, (tile[1] + tile[3] * v) / 256)
        } else this.uvs.push(u, v)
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
    if (this.tile) {
      g.setAttribute(
        'uv',
        new T.Uint8BufferAttribute(
          this.uvs.map((x) => Math.round(255 * x)),
          2,
          true,
        ),
      )
    } else if (material.map) g.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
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
  // A rolled toe, a narrow waist under the arch and a cupped heel. All
  // overlays follow the last, including the lace ends and the sole trim.
  const last = [
    [-0.093, 0.055, 0.123, -0.045],
    [-0.088, 0.061, 0.134, -0.051],
    [-0.081, 0.064, 0.14, -0.055],
    [-0.071, 0.065, 0.141, -0.055],
    [-0.061, 0.065, 0.143, -0.056],
    [-0.054, 0.063, 0.142, -0.056],
    [-0.04, 0.062, 0.137, -0.056],
    [-0.03, 0.06, 0.124, -0.049],
    [-0.021, 0.058, 0.108, -0.039],
    [-0.009, 0.056, 0.088, -0.026],
    [0.007, 0.055, 0.075, -0.015],
    [0.023, 0.054, 0.062, -0.004],
    [0.04, 0.053, 0.058, 0],
    [0.049, 0.049, 0.053, 0],
    [0.052, 0.043, 0.047, 0],
  ]
  function point(angle, y, lift = 0, light = 1) {
    const [w, d, z] = section(last, y)
    const s = Math.sin(angle),
      c = Math.cos(angle)
    const arch = bell((c - 0.23) / 0.44)
    const x = (w + lift) * Math.sign(s) * Math.abs(s) ** 0.84 * (1 - 0.096 * c - 0.12 * arch)
    const toe = Math.max(0, -c) ** 5
    return [
      x + sign * 0.005 * toe,
      y + 0.012 * toe + 0.005 * arch * (s * sign < 0 ? 1 : 0.22),
      z + (d + lift) * c,
      light,
    ]
  }
  function wrap(i, k, color) {
    part.strip(k - i + 1, 16, color, (u, j) => point(TAU * u, last[i + j][0], 0, j === 0 ? 0.75 : 0.99), true)
  }
  wrap(0, 2, graphite)
  wrap(2, 5, ice)
  wrap(5, 12, ivory)
  wrap(12, 14, shadeKit)
  part.strip(2, 16, graphite, (u, j) => (j ? point(u * TAU, -0.093) : [0, -0.09, -0.05]), true)
  // Woven overlays, TPU heel support and two-piece midsole.
  const overlay = (start, span, y, h, color, lift = 0.002, n = 8) => {
    part.strip(2, n, color, (u, j) => point(start + span * u, y(u) + j * h, lift))
  }
  overlay(-0.96, 1.92, (u) => -0.034 + 0.021 * bell((u - 0.5) / 0.31), 0.015, primary, 0.003)
  overlay(-0.92, 1.84, (u) => -0.034 + 0.021 * bell((u - 0.5) / 0.31), 0.003, secondary, 0.004)
  overlay(-0.23, 0.46, () => -0.009, 0.043, shadeKit, 0.004, 4)
  overlay(PI - 0.81, 1.62, (u) => -0.047 + 0.005 * Math.cos(u * TAU), 0.005, trim, 0.003)
  overlay(PI - 0.76, 1.52, (u) => -0.051 + 0.005 * Math.cos(u * TAU), 0.002, shadeKit, 0.003)
  for (const s of [-1, 1]) {
    const side = (s * PI) / 2
    const heel = (u) => u * (s > 0 ? 1 : -1) + (s > 0 ? 0 : 1)
    const slash = (u) => -0.03 - 0.018 * Math.sin(PI * heel(u)) + 0.011 * heel(u)
    overlay(side - 0.73, 1.46, slash, 0.014, primary, 0.003, 10)
    overlay(side - 0.54, 1.08, (u) => slash(0.13 + 0.74 * u) + 0.014, 0.004, secondary, 0.004, 8)
    overlay(side - 0.65, 1.3, (u) => -0.068 + 0.004 * Math.sin(PI * heel(u)), 0.004, shadeKit, 0.0026)
    overlay(side - 0.58, 1.16, () => -0.084, 0.003, primary, 0.002)
    // Visible metal-tipped studs set into the dark rubber tread.
    for (let i = 0; i < 5; i++) {
      const z = 0.037 - 0.047 * i,
        x = s * (i === 4 ? 0.028 : 0.034)
      const h = i === 4 ? -0.091 : -0.098
      part.loft(
        graphite,
        [
          [h + 0.002, 0.006, 0.007, x, z],
          [h + 0.014, 0.012, 0.014, x, z],
        ],
        6,
      )
      part.loft(
        trim,
        [
          [h - 0.001, 0.004, 0.004, x, z],
          [h + 0.004, 0.006, 0.006, x, z],
        ],
        6,
      )
    }
  }
  // Cross the laces over the tongue rather than letting them pass through it.
  for (let i = 0; i < 5; i++) {
    const y = 0.019 - i * 0.01
    for (const s of [-1, 1]) {
      const angle = PI + s * 0.55
      overlay(angle - 0.092, 0.184, () => y - 0.004, 0.008, graphite, 0.005, 3)
      overlay(
        PI - 0.55,
        1.1,
        (u) => y - 0.005 + s * 0.011 * (u - 0.5),
        0.0036,
        i % 2 ? ivory : ice,
        s > 0 ? 0.005 : 0.004,
        6,
      )
    }
  }
}

function battingPad(part, { primary, secondary, shadeKit }, sign) {
  const piping = '#a0afbb',
    seam = '#778895'
  // Radius and rebound foam depth change from the knee roll to the instep.
  const shell = [
    [-0.08, 0.032, 0.015, 0.077],
    [-0.071, 0.074, 0.044, 0.071],
    [-0.048, 0.094, 0.058, 0.065],
    [0.004, 0.099, 0.064, 0.061],
    [0.067, 0.099, 0.06, 0.06],
    [0.107, 0.098, 0.058, 0.06],
    [0.233, 0.094, 0.061, 0.055],
    [0.344, 0.088, 0.06, 0.054],
    [0.383, 0.092, 0.058, 0.057],
    [0.406, 0.099, 0.058, 0.062],
    [0.422, 0.088, 0.048, 0.064],
    [0.427, 0.068, 0.032, 0.065],
  ]
  // Curve the instep up above the laces on a deeply flexed ankle.
  const cuff = (y) => y - 0.047 * Math.max(0, (y - 0.29) / 0.138)
  part.loft(
    '#bcc9d1',
    [
      [-0.081, 0, 0, 0, 0.077],
      ...shell.map(([y, w, d, z]) => [cuff(y), w, d, 0, z]),
      [cuff(0.428), 0, 0, 0, 0.065],
    ],
    14,
  )
  function surface(theta, y, extra, light = 1) {
    const [w, d, z] = section(shell, y)
    return [(w + extra * 0.26) * Math.sin(theta), cuff(y), z + (d + extra) * Math.cos(theta), light]
  }
  // Narrow canes of closed-cell foam under stitched covers. Keep the
  // channels rounded at the top where they tuck beneath the knee roll.
  function ribs(count, span, rows) {
    for (let i = 0; i < count; i++) {
      const k = i - (count - 1) / 2
      part.strip(rows.length, 5, ivory, (u, j) => {
        const [y, padding, scale] = rows[j]
        const crease = (2 * u - 1) ** 4
        const theta = (k + (u - 0.5) * scale) * span
        return surface(theta, y, padding - 0.017 * crease, 0.98 - 0.38 * crease - 0.018 * Math.abs(k))
      })
    }
  }
  ribs(7, 0.291, [
    [0.1, 0.003, 0.73],
    [0.114, 0.02, 0.97],
    [0.144, 0.023, 1],
    [0.346, 0.022, 1],
    [0.377, 0.017, 0.94],
    [0.388, 0.005, 0.72],
  ])
  ribs(5, 0.366, [
    [-0.061, 0.002, 0.71],
    [-0.043, 0.014, 0.99],
    [0.004, 0.018, 1],
    [0.047, 0.015, 0.98],
    [0.064, 0.002, 0.73],
  ])
  const band = (color, y, h, rise, span, arc = 0) => {
    part.strip(3, 12, color, (u, j) =>
      surface((u - 0.5) * span, y + arc * (2 * u - 1) ** 2 + j * h * 0.5, rise),
    )
  }
  band(shadeKit, 0.065, 0.046, 0.019, 2.55, -0.002)
  band(primary, 0.071, 0.034, 0.021, 2.52, -0.002)
  band(secondary, 0.078, 0.004, 0.022, 2.1, -0.002)
  band(ice, 0.101, 0.004, 0.022, 2.26, -0.002)
  band(ivory, 0.378, 0.034, 0.022, 2.65, -0.008)
  band(piping, 0.39, 0.005, 0.025, 2.38, -0.006)
  band(shadeKit, 0.4, 0.011, 0.025, 2.38, -0.006)
  for (const side of [-1, 1]) {
    part.strip(shell.length, 5, ivory, (u, j) => {
      const edge = (2 * u - 1) ** 4
      return surface(side * 1.26 + 0.5 * (u - 0.5), shell[j][0], 0.014 - 0.017 * edge, 0.99 - 0.29 * edge)
    })
    part.strip(shell.length, 1, shadeKit, (u, j) =>
      surface(side * 1.22 + 0.044 * (u - 0.5), shell[j][0], 0.02),
    )
  }
  // Straps start inside the side wings and wrap around the calf. The
  // adjustable overlap and fabric pull tab sit on the outside of each leg.
  for (const [y, w, d, z] of [
    [0.052, 0.085, 0.094, -0.005],
    [0.187, 0.078, 0.085, -0.01],
    [0.322, 0.071, 0.072, 0],
  ]) {
    const strap = (a, lift, h) => [(w + lift) * Math.sin(a), y + h, z + (d + lift) * Math.cos(a)]
    part.strip(5, 15, ice, (u, j) => {
      const edge = (j - 2) / 2
      return [
        ...strap(0.99 + u * (TAU - 1.98), 0.003 - 0.006 * edge ** 4, 0.0175 * edge),
        1 - 0.39 * edge ** 4,
      ]
    })
    for (const edge of [-1, 1])
      part.strip(2, 12, seam, (u, j) => strap(1.22 + u * (TAU - 2.44), 0.003, edge * 0.013 + j * 0.0015))
    for (const [t, width, rise, paint] of [
      [2.07, 0.94, 0.005, ivory],
      [2.42, 0.15, 0.007, shadeKit],
      [2.32, 0.045, 0.008, secondary],
    ])
      part.strip(2, 4, paint, (u, j) => strap(sign * t + width * (u - 0.5), rise, (j - 0.5) * 0.031))
  }
}

function legs(root, kit, sign) {
  const { primary: p, low, padded, shadeKit: dark } = kit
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
  // In shin space +Z faces outward from the knee, +Y points to the ankle.
  if (padded && !low) battingPad(b, kit, sign)
  else if (padded) {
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

function plainArm(upper, lower, kit, sign) {
  const { primary, skin } = kit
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
}

// On both sides of the elbow +Z faces the fold and +X follows the hinge.
// The final sleeve ring and first forearm ring share a moving cross-section.
function battingArm(upper, lower, { low, skin, shadeKit }, sign) {
  const n = low ? 7 : 14
  const joint = [0, 0.043, 0.042, 0, -0.002, 0.91]
  upper.loft(
    skin,
    [
      ...(low
        ? [[0.196, 0.056, 0.055, 0, 0, 0.54]]
        : [
            [0.181, 0.057, 0.057, 0, 0.002, 0.49],
            [0.199, 0.059, 0.061, 0, 0.002, 0.78],
            [0.217, 0.056, 0.06, 0, 0.005, 0.95],
            [0.231, 0.054, 0.058, 0, 0.006],
          ]),
      [0.245, 0.051, 0.054, 0, 0.004],
      [0.288, 0.046, 0.047],
      [0.315, ...joint.slice(1)],
    ],
    n,
  )
  const rows = [
    joint,
    [0.027, 0.047, 0.044, sign * 0.002, 0.001, 0.97],
    [0.06, 0.052, 0.048, sign * 0.004, 0.002],
    ...(!low
      ? [
          [0.092, 0.05, 0.047, sign * 0.003, 0.003],
          [0.13, 0.045, 0.043, sign * 0.001, 0.002],
          [0.175, 0.038, 0.036],
        ]
      : []),
    [0.226, 0.033, 0.031],
    [0.241, 0.032, 0.03, 0, 0, 0.69],
  ]
  lower.strip(
    rows.length,
    n,
    skin,
    (u, j) => {
      const [y, rx, rz, dx = 0, dz = 0, light = 1] = rows[j]
      const a = TAU * u
      const muscle = Math.sin(Math.min(1, y / 0.21) * PI) * Math.cos(3 * a + sign * y * 11)
      return [
        Math.sin(a) * (rx + 0.003 * muscle) + dx,
        y,
        Math.cos(a) * (rz + 0.003 * muscle) + dz,
        light + 0.064 * muscle,
      ]
    },
    true,
  )
  if (low) {
    lower.loft(
      ivory,
      [
        [0.226, 0.032, 0.031],
        [0.235, 0.042, 0.04],
        [0.301, 0.041, 0.038],
        [0.348, 0.026, 0.025, 0, 0, 0.63],
      ],
      n,
    )
    lower.loft(
      shadeKit,
      [
        [0.246, 0.043, 0.041],
        [0.265, 0.043, 0.041],
      ],
      n,
    )
  }
}

// Rotate a pair of skin rings toward the angle bisector. Only this short
// span changes, leaving the rigid sleeve, wrist band and gloves untouched.
function elbowSkin(upper, lower, n) {
  const rings = [upper, lower].map((mesh, i) => {
    const { position, normal } = mesh.geometry.attributes
    position.setUsage(T.DynamicDrawUsage)
    normal.setUsage(T.DynamicDrawUsage)
    const first = i ? 0 : position.count - n
    const step = i ? 1 : -1
    const samples = []
    for (let k = 0; k < n; k++) {
      const j = first + k
      const x = Math.sin((TAU * k) / n),
        z = Math.cos((TAU * k) / n)
      samples.push({ j, x, z, depth: position.getZ(j), next: position.getZ(j + step * n) })
    }
    return { position, normal, first, step, samples }
  })
  return () => {
    const half = upper.quaternion.angleTo(lower.quaternion) * 0.5
    const sine = Math.sin(half),
      cosine = Math.cos(half)
    const midSin = Math.sin(half * 0.5),
      midCos = Math.cos(half * 0.5)
    for (const { position, normal, first, step, samples } of rings) {
      const origin = step === 1 ? 0 : 0.315
      const scale = step === 1 ? lower.scale.y : upper.scale.y
      for (const { j, x, z, depth, next } of samples) {
        position.setY(j, origin + (step * depth * sine) / scale)
        position.setZ(j, depth * cosine)
        normal.setXYZ(j, x, step * z * sine * scale, z * cosine)
        const k = j + step * n
        // Compress the inside of a deep bend, leaving the elbow tip full.
        const fold = Math.min(1, Math.max(0, z) * 1.4) * sine * sine
        position.setY(k, origin + step * (0.027 + (next * midSin * (1 - 0.48 * fold)) / scale))
        position.setZ(k, next * midCos * (1 - 0.75 * fold))
        normal.setXYZ(k, x, step * z * midSin * scale * (1 - 1.42 * fold), z * midCos)
      }
      for (const attr of [position, normal]) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(3 * (step === 1 ? first : first - n), 6 * n)
        attr.needsUpdate = true
      }
    }
  }
}

function sleeve(upper, lower, kit, sign) {
  const { primary, secondary, shadeKit } = kit
  const crease = (y, x, z) => 0.0031 * Math.sin(y * 96 + x * 4.3 + z * 1.8) * bell((y - 0.106) / 0.083)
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
      const ripple = crease(y, x, z)
      const light = 0.91 + 0.11 * x * sign + 0.075 * z - 0.23 * bell((y - 0.191) / 0.01) + ripple * 17
      const panel = x * sign < -0.55 ? shadeKit : primary
      return [(rx + ripple) * x, y, (rz + ripple) * z, light, panel]
    },
    true,
    kit.battingFabric ? weave : undefined,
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
  if (kit.battingFabric) {
    // Follow the contraction of the sleeve toward the underarm.
    for (const side of [-1, 1]) {
      upper.strip(12, 1, shadeKit, (u, j) => {
        const y = -0.039 + (0.202 * j) / 11
        const a = (sign * PI) / 2 + side * (0.177 + 0.04 * u + 0.09 * Math.sin((j * PI) / 11))
        const [rx, rz] = section(sleeveRows, y)
        const x = Math.sin(a),
          z = Math.cos(a)
        const rise = 0.002 + crease(y, x, z)
        return [(rx + rise) * x, y, (rz + rise) * z]
      })
    }
  }
  if (kit.role === 'batter') battingArm(upper, lower, kit, sign)
  else plainArm(upper, lower, kit, sign)
  if (kit.padded) {
    // Ribbed towelling and a hook-and-loop closure, joined to the forearm.
    if (kit.battingFabric) lower.tile = towelling
    lower.loft(
      ivory,
      [
        [0.226, 0.034, 0.033],
        [0.231, 0.04, 0.038],
        [0.241, 0.042, 0.039],
        [0.267, 0.042, 0.04],
        [0.275, 0.041, 0.038],
        [0.29, 0.043, 0.04],
        [0.3, 0.041, 0.037],
        [0.314, 0.039, 0.037, 0, 0, 0.78],
        [0.32, 0.036, 0.035, 0, 0, 0.65],
        ...(kit.role === 'batter'
          ? [
              [0.338, 0.032, 0.031, 0, 0, 0.63],
              [0.348, 0.025, 0.026, 0, 0, 0.51],
            ]
          : []),
      ],
      14,
    )
    for (const [y, h, r, tint] of [
      [0.235, 0.004, 0.042, secondary],
      [0.245, 0.019, 0.043, shadeKit],
      [0.27, 0.003, 0.042, secondary],
      [0.291, 0.003, 0.0435, ice],
    ]) {
      lower.loft(
        tint,
        [
          [y, r, r - 0.002],
          [y + h, r, r - 0.002],
        ],
        14,
      )
    }
    if (kit.battingFabric) {
      // A curved pull tab overlaps the darker elastic on the outside wrist.
      lower.strip(
        5,
        10,
        primary,
        (u, j) => {
          const bevel = Math.max(Math.abs(u * 2 - 1) ** 6, Math.abs(j / 2 - 1) ** 4)
          const a = (sign * PI) / 2 + (u - 0.5) * 1.68
          const r = 0.0443 - 0.0021 * bevel
          return [
            r * Math.sin(a),
            0.255 + (j - 2) * 0.007 * (1 - 0.2 * Math.abs(2 * u - 1) ** 5),
            (r - 0.002) * Math.cos(a),
            1 - 0.38 * bevel,
          ]
        },
        false,
        stitched,
      )
      for (const [shift, tint] of [
        [-0.15, secondary],
        [0.07, ivory],
      ]) {
        lower.strip(3, 1, tint, (u, j) => {
          const a = (sign * PI) / 2 + shift + 0.1 * u + 0.105 * Math.abs(j - 1)
          return [0.0448 * Math.sin(a), 0.255 + (j - 1) * 0.008, 0.0428 * Math.cos(a)]
        })
      }
    }
    return
  }
  lower.loft(
    primary,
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

// The sleeves, cuffs and gloves share one greyscale print. Leave a white
// swatch for bare skin, so the fabric can stay in the same forearm mesh.
const plain = [16, 16, 0, 0]
const grain = [40, 5, 82, 51]
const weave = [6, 68, 116, 54]
const towelling = [133, 5, 118, 118]
const stitched = [5, 133, 118, 118]
const ventilated = [133, 133, 118, 118]

function battingPrint() {
  const pixels = new Uint8Array(256 * 256 * 4)
  let state = 61
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const noise = (state >>> 24) / 255
      let light = 222 + 33 * noise
      if (y >= 128) {
        const u = x % 128,
          v = y - 128
        const dx = Math.min(u, 127 - u),
          dy = Math.min(v, 127 - v)
        const edge = Math.min(dx, dy)
        // Recessed lockstitch around each padded panel.
        if (edge < 10) light *= 0.53 + 0.046 * edge
        if (edge === 14 || edge === 15) light *= (dx < dy ? v : u) % 12 < 8 ? 0.43 : 0.84
        if (edge === 17) light = 255
        if (x >= 128 && dx > 22 && dy > 29) {
          const hole = Math.hypot(dx - 41, ((v + 2) % 20) - 10)
          if (hole < 3.6) light *= hole < 2.6 ? 0.16 : 0.64
          else if (hole < 5) light = 255
        }
      } else if (x >= 128) {
        light = 177 + 62 * noise + 15 * Math.cos((TAU * x) / 5)
      } else if (y >= 64) {
        light = 232 + 19 * noise - ((x + Math.floor(y / 5)) % 5 === 0 ? 39 : 0)
      } else if (x < 32 && y < 32) light = 255
      const i = 4 * (256 * y + x)
      pixels[i] = pixels[i + 1] = pixels[i + 2] = light
      pixels[i + 3] = 255
    }
  }
  return pixels
}

// Player removal disposes its material and GPU texture. The pixel pattern
// is independent of team colours and can be reused at the next changeover.
let fabricPixels
function battingMaterial() {
  fabricPixels ??= battingPrint()
  const map = new T.DataTexture(fabricPixels, 256, 256)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.64 })
}

// Sections in millimetres: centre, finger half-width, leather thickness on
// the gripping side, padded depth on the knuckle side. The frame follows
// each joint independently, including the thumb's opposing curl.
function gloveSection(part, rows, sign, kind, segments) {
  const points = rows.map(([x, y, z]) => new V(x, y, z * sign))
  const frames = points.map((p, i) => {
    // At the wrist the sleeve may enter at any angle. Keep the broad
    // knuckle panel on a single axis so it doesn't fold over at the heel.
    const tangent =
      kind === 'palm'
        ? new V(1, 0, sign < 0 ? 0.08 : -0.22).normalize()
        : points[Math.min(i + 1, points.length - 1)]
            .clone()
            .sub(points[Math.max(i - 1, 0)])
            .normalize()
    const outside = new V(-tangent.z, 0, tangent.x)
      .normalize()
      .multiplyScalar(kind === 'thumb' ? -sign : sign)
    const side = new V().crossVectors(tangent, outside)
    return { p, outside, side }
  })
  const point = (j, angle, raise = 0, ao = 1, color) => {
    const { p, outside, side } = frames[j]
    const [, , , half, inner, outer] = rows[j]
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const depth = c * (c > 0 ? outer : inner > 0 ? inner + 2.6 : 0) + raise
    const v = p
      .clone()
      .addScaledVector(outside, depth)
      .addScaledVector(side, s * half)
    // Compress the leather against the 35 mm grip.
    const press = Math.max(1, 17.25 / Math.max(1, Math.hypot(v.x, v.z)))
    return [v.x * 0.001 * press, v.y * 0.001, v.z * 0.001 * press, ao, color]
  }
  part.strip(
    rows.length,
    segments,
    ice,
    (u, j) => {
      const angle = u * TAU
      const light = Math.cos(angle)
      return point(j, angle, 0, 0.71 + 0.1 * light, light < -0.05 ? '#e0c59a' : ice)
    },
    true,
  )
  return point
}

function battingGlove(part, kit, sign) {
  const { low, primary, secondary, shadeKit } = kit
  const top = sign === -1
  // The two heels sit on opposite sides of the handle. Carry each well
  // inside its forearm cuff so the wrist stays covered as the elbows roll.
  const [x, y, z] = top ? [-55, 21, 36] : [-41, 11, 49]
  const palm = gloveSection(
    part,
    [
      [x - 22, y + 6, z + 12, 0, 0, 0],
      [x - 17, y + 4, z + 8, 25, 24, 24],
      [x - 5, y, z + 2, 32, 29, 27],
      [top ? -43 : -34, 7, top ? 33 : 41, 39, 26, 23],
      [-24, 2, top ? 32 : 35, 44, 30, 22],
      [-12, 0, 31, 48, 17, 20],
      [1, -2, 32, 47, 15, 16],
      [10, -4, 31, 38, 10, 9],
      [14, -4, 30, 0, 0, 0],
    ],
    sign,
    'palm',
    low ? 7 : 14,
  )

  const binding = '#344456',
    mesh = '#647583',
    suede = '#92785e'
  // A cap has a flatter crown than the leather underneath it. Rolling the
  // corners down into the lining leaves a flexible hinge between the caps.
  function plate(point, start, length, from, to, rise, color, n = 6) {
    const surface = (u, row, lift = 0) => {
      const side = 2 * u - 1,
        end = ((2 * row) / length - 1) ** 4
      const bevel = Math.max(end, side ** 4)
      const angle = from + (to - from) * (0.5 + 0.5 * side * (1 - 0.22 * end))
      const height = (rise + 3.8 * side ** 2) * (1 - bevel) - 1.2
      return point(start + row, angle, height + lift, 1 - 0.47 * bevel)
    }
    part.strip(length + 1, n, color, surface, false, stitched)
    return surface
  }
  // On the impact side each rigid block has flat shoulders with a short
  // bevel at either end. Leave the dark gusset down in the joint.
  function armor(point, start, rise) {
    const surface = (u, row, lift = 0) => {
      const side = 2 * u - 1
      const angle = side * (1.97 - 0.58 * side ** 2)
      const edge = Math.abs(side) ** 5
      const level = Math.min(1, row * 2.4, (4 - row) * 2.4)
      const h = (rise + 6.1 * side ** 2) * (1 - edge) * level - 1.3 + lift
      const turn = angle * (0.84 + 0.16 * level)
      const j = Math.floor(row),
        f = row - j
      const a = point(start + j, turn, h)
      const ao = (0.61 + 0.39 * level) * (1 - 0.56 * edge)
      if (!f) return [a[0], a[1], a[2], ao]
      const b = point(start + j + 1, turn, h)
      return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2]), ao]
    }
    const rows = [0.06, 0.44, 1, 2, 3, 3.56, 3.94]
    part.strip(rows.length, 4, ivory, (u, j) => surface(u, rows[j]), false, ventilated)
    return surface
  }
  // Bias tape follows the panel's own surface, even over a bent knuckle.
  function tape(surface, row, start, width, color, skew = 0) {
    part.strip(2, 4, color, (u, j) => {
      const a = surface(1 / 6 + (u * 2) / 3, row, 0.95)
      const b = surface(1 / 6 + (u * 2) / 3, row + 1, 0.95)
      const k = start + width * j + Math.abs(2 * u - 1) * skew
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    })
  }
  if (!low) {
    // Split the back of the hand either side of the metacarpal shield.
    plate(palm, 2, 5, -1.47, -0.67, 7.5, ice, 4)
    plate(palm, 2, 5, 0.67, 1.47, 7.5, ice, 4)
    const shield = plate(palm, 2, 4, -0.7, 0.7, 10, primary, 6)
    tape(shield, 1, 0.11, 0.34, secondary, 0.42)
    tape(shield, 2, 0.02, 0.19, ivory, 0.41)
    // Reinforce the exposed edge of the little finger.
    plate(palm, 3, 4, sign * 1.64 - 0.33, sign * 1.64 + 0.33, 5, ice, 4)
  }

  let index
  for (let i = 0; i < 4; i++) {
    // The index rises from the web, the middle finger reaches farthest
    // and the little finger turns inward sooner. Their tips converge.
    const y = [top ? 37 : 41, top ? 12 : 14, -13, top ? -40 : -35][i]
    const w = [top ? 12.1 : 12.8, 12.4, 12.2, top ? 11.6 : 10.4][i]
    const short = [1, 0, 1.9, 6.6][i],
      drop = [top ? 9 : 5, 6, 5, top ? 4 : 3][i]
    const bend = y - drop,
      toe = bend + [0, 0, 2, 4][i]
    const arc = [
      [-14, y - 2, 31, w * 0.38, 5, 5],
      [-2, y + 1, 32, w * 1.11, 14, 17],
      [11 - short * 0.42, y, 32 - short * 0.34, w * 1.04, 15, 16],
      [22 - short * 0.4, y - drop * 0.24, 25, w, 14, 14],
      [28 - short * 0.45, y - drop * 0.42, 15, w * 0.96, 13, 12],
      [31 - short * 0.31, y - drop * 0.72, 5, w * 1.02, 13, 13],
      [29 - short * 0.25, bend, -7, w, 12, 12],
      [23 + short * 0.17, bend, -17 + short * 0.35, w * 0.97, 12, 11],
      [14 + short * 0.65, toe, -24 + short * 0.41, w * 0.92, 11, 9],
      [4 + short * 1.28, toe, -27 + short * 0.31, w * 0.89, 10, 9],
      [-7 + short * 1.7, toe + 1, -25, w * 0.82, 9, 8],
      [-15 + short * 1.65, toe + 2, -20 - short * 0.77, w * 0.73, 8, 8],
      [-20 + short * 1.75, toe + 3, -13 - short * 1.23, w * 0.63, 6, 6],
      [-22 + short * 1.74, toe + 3, -8 - short * 1.65, 0, 0, 0],
    ]
    const finger = gloveSection(
      part,
      low ? arc.filter((_, j) => j % 2 || j === 0) : arc,
      sign,
      'finger',
      low ? 5 : 8,
    )
    if (low) continue
    if (i === 0) index = finger
    const scale = i === 3 ? 0.84 : 1
    const base = armor(finger, 0, 9.6 * scale)
    const knuckle = armor(finger, 4, 8.7 * scale)
    plate(finger, 8, 4, -1.14, 1.14, 5.2 * scale, ice, 4)
    tape(base, 1, 0.09, 0.47, i === 0 ? secondary : shadeKit, 0.13)
    tape(knuckle, 1, 0.06, 0.14, i === 0 ? primary : mesh, 0.26)
    // Darken the two recessed flex joints, leaving the tips soft.
    for (const joint of [4, 8]) {
      part.strip(3, 5, joint === 4 ? binding : mesh, (u, j) => {
        const angle = (u - 0.5) * 1.95
        const a = finger(joint, angle, 0.57)
        const b = finger(joint + j - 1, angle, 4.2)
        return [
          a[0] * 0.875 + b[0] * 0.125,
          a[1] * 0.875 + b[1] * 0.125,
          a[2] * 0.875 + b[2] * 0.125,
          j === 1 ? 0.58 : 1,
        ]
      })
    }
  }

  // Oppose the thumb over the middle phalanx. The upper hand's thumb
  // locks farther across the fingers. The lower hand has a softer grip.
  const thumb = gloveSection(
    part,
    [
      [-40, 17, 32, 14, 12, 12],
      [-37, 24, 21, 19, 18, 17],
      [-33, top ? 32 : 34, 8, 18, 15, 16],
      [-31, top ? 36 : 38, -7, 16, 15, 14],
      [-25, top ? 35 : 37, -21, 15, 13, 13],
      [-17, 30, -33, 14, 12, 14],
      [-6, 22, -41, 14, 11, 13],
      [5, top ? 13 : 16, -44, 12, 11, 12],
      [13, top ? 6 : 10, -43, 9, 8, 9],
      [17, top ? 2 : 7, -41, 0, 0, 0],
    ],
    sign,
    'thumb',
    low ? 6 : 10,
  )
  if (!low) {
    plate(thumb, 0, 4, -1.32, 1.32, 8, ivory)
    const tip = plate(thumb, 4, 4, -1.34, 1.34, 7, ivory)
    tape(tip, 1, 0.05, 0.36, primary, 0.25)
    tape(tip, 1, 0.49, 0.21, secondary, 0.23)
    // The two bindings converge in the leather saddle on the wrist side
    // of the grip. Keep both arms of the V pressed against their panels.
    const saddle = [
      [-46, 40, 28],
      [-34, 45, 25],
      [-25, 46, 19],
      [-16, 47, 29],
      [-3, top ? 51 : 54, 36],
    ]
    part.pipe(
      suede,
      saddle.map(([x, y, z]) => [x * 0.001, y * 0.001, sign * z * 0.001]),
      0.0012,
      4,
    )
    part.strip(6, 1, suede, (u, j) => thumb(j + 1, sign * (1.26 + 0.23 * (j / 5) ** 2) + u * 0.123, 1.9))
    part.strip(5, 1, suede, (u, j) => index(j + 1, -sign * (1.43 - 0.026 * j) + u * 0.126, 1.9))
  }
}

function keeperGlove(part, kit, sign) {
  const { primary, secondary, shadeKit } = kit
  const palm = sign === 1 ? 1.16 : -0.86
  const point = (arc, y, r, light = 1) => [r * Math.sin(arc + palm), y, r * Math.cos(arc + palm), light]
  const seam = '#7a8995',
    lining = '#b9c4c7'
  part.loft(
    lining,
    [
      [-0.053, 0.017, 0.017],
      [-0.052, 0.036, 0.035, 0, 0, 0.71],
      [-0.045, 0.044, 0.044],
      [0.045, 0.044, 0.044],
      [0.052, 0.036, 0.035, 0, 0, 0.71],
      [0.053, 0.017, 0.017],
    ],
    16,
  )
  // A softly rounded, trapezoidal foam block. Recess its ends into the soft
  // leather underlay rather than cutting the finger pads straight across.
  const pad = (a, b, y, half, radius, tint, skew = 0, n = 6) => {
    part.strip(5, n, tint, (u, j) => {
      const end = Math.abs(2 * u - 1) ** 8,
        edge = (j - 2) / 2
      const corner = 1 - 0.09 * end
      const angle = a + (b - a) * (u + (0.5 - u) * 0.09 * edge ** 4)
      const r = radius - 0.014 * edge ** 4 - 0.0135 * end
      return point(
        angle,
        y + edge * corner * half + skew * (u - 0.5),
        r,
        0.99 - 0.27 * edge ** 4 - 0.18 * end,
      )
    })
  }
  for (let i = 0; i < 4; i++) {
    const y = (i - 1.5) * 0.025 * sign,
      small = i === 0,
      radius = small ? 0.055 : 0.058,
      shift = (i - 1) * 0.038
    pad(0.73 + shift, 2.05 + shift, y, 0.012, radius, ivory, sign * 0.003, 8)
    pad(2.06 + shift, 3.24 + shift, y + sign * 0.001, 0.0119, radius - 0.002, ivory, -sign * 0.002, 8)
    pad(3.24 + shift, 3.91 + shift, y, 0.011, radius - 0.006, ice, -sign * 0.004, 4)
    // Contrast the flex joint and leave a fine stitch line on the knuckle.
    part.strip(2, 3, i === 3 ? secondary : shadeKit, (u, j) =>
      point(
        1.67 + shift - j * 0.072 + 0.033 * u,
        y + 0.016 * (u - 0.5),
        radius + 0.001 - 0.004 * (2 * u - 1) ** 4,
      ),
    )
    part.strip(2, 5, seam, (u, j) =>
      point(
        0.89 + shift + 0.96 * u,
        y - 0.0076 + 0.001 * j + sign * 0.003 * (u - 0.5),
        radius - 0.001 - 0.003 * (2 * u - 1) ** 4,
      ),
    )
    part.strip(2, 5, i === 3 ? secondary : ice, (u, j) =>
      point(2.25 + shift + 0.775 * u, y + 0.004 + 0.002 * j, radius - 0.0016 - 0.002 * (2 * u - 1) ** 4),
    )
  }
  // Split metacarpal protection with a recessed leather badge. The chevron
  // follows the rounded foam instead of floating on a flat rectangle.
  pad(-1.31, 0.82, 0, 0.052, 0.0605, ice, 0, 11)
  pad(-1.21, -0.71, 0, 0.046, 0.064, ivory, 0, 5)
  pad(-0.68, 0.77, 0, 0.048, 0.067, ivory, 0, 10)
  const patch = (width, height, radius, color) => {
    part.strip(7, 8, color, (u, j) => {
      const y = (j - 3) / 3
      return point(
        (u - 0.5) * width * (1 - 0.28 * y ** 4),
        height * y,
        radius - 0.001 * (y ** 4 + (2 * u - 1) ** 4),
        1 - 0.16 * y ** 4,
      )
    })
  }
  patch(1.1, 0.031, 0.0688, shadeKit)
  patch(0.98, 0.0275, 0.0698, primary)
  for (const offset of [-0.006, 0.008]) {
    part.strip(2, 8, offset < 0 ? ivory : secondary, (u, j) =>
      point(
        (u - 0.5) * 0.72,
        offset + 0.017 * (Math.abs(2 * u - 1) - 0.5) + 0.005 * j,
        0.0707 - 0.0005 * (2 * u - 1) ** 4,
      ),
    )
  }
  // Oppose the thumb across the fingers. A separate distal shell rides above
  // a soft leather joint so the tip rounds off as it wraps the barrel.
  const thumb = [
    [-0.92, 0.018, 0.042],
    [-1.25, 0.024, 0.05],
    [-1.68, 0.018, 0.054],
    [-2.09, 0.007, 0.056],
    [-2.45, -0.002, 0.057],
    [-2.72, -0.015, 0.057],
  ]
  part.pipe(
    lining,
    thumb.map(([a, y, r]) => point(a, y * sign, r).slice(0, 3)),
    0.016,
    8,
  )
  pad(-1.84, -1.08, 0.021 * sign, 0.017, 0.073, ivory, 0.002 * sign, 6)
  pad(-2.72, -1.85, 0.0005 * sign, 0.016, 0.073, ivory, 0.03 * sign, 7)
  const [tx, ty, tz] = point(-2.7, -0.014 * sign, 0.057)
  part.oval(ivory, tx, ty, tz, 0.016, 0.016, 0.016, 8, 5)
  part.strip(2, 5, secondary, (u, j) =>
    point(-1.73 + u * 0.54, 0.026 * sign + j * 0.003, 0.0736 - 0.002 * (2 * u - 1) ** 4),
  )
  part.strip(2, 5, shadeKit, (u, j) =>
    point(-2.61 + u * 0.64, sign * (-0.011 + u * 0.025) + j * 0.003, 0.0737 - 0.001 * (2 * u - 1) ** 4),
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
  if (kit.battingFabric) {
    a.tile = plain
    b.tile = plain
    c.tile = grain
  }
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
    if (kit.role === 'batter') battingArm(a, b, kit, sign)
    else {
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
  }
  const fingers = official && sign === 1 && !low ? new Part() : c
  const merged = low && !official && kit.role !== 'batter'
  const hand = merged ? b : c,
    h = merged ? 0.32 : 0
  if (kit.role === 'batter') battingGlove(hand, kit, sign)
  else if (padded) {
    if (low) hand.oval(ice, 0, h, 0, 0.056, 0.051, 0.065, n, 5)
    else keeperGlove(hand, kit, sign)
  } else if (official && low) {
    hand.oval(skin, 0, 0, 0, 0.044, 0.056, 0.036, n, 5)
    hand.oval(skin, sign * 0.036, 0.005, -0.019, 0.017, 0.034, 0.018, 8, 4)
  } else {
    if (low) hand.oval(skin, 0, h, 0, 0.042, 0.072, 0.031, n, 5)
    else bareHand(hand, skin, sign, fingers)
  }
  const palm = merged ? null : c.mesh('hand', root, kit.battingFabric ?? (padded ? leather : cloth))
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
  const parts = [a.mesh('sleeve', root, kit.battingFabric), b.mesh('forearm', root, kit.battingFabric), palm]
  if (kit.role === 'batter') parts.flex = elbowSkin(parts[0], parts[1], low ? 7 : 14)
  return parts
}

// One atlas for both faces of the bat and the knurled rubber grip. The face
// and spine are mapped directly onto the timber, without a second skin.
function willowPrint({ secondary }) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 2048
  const c = canvas.getContext('2d')
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 256, 2048)
  let state = 109
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  const panel = (color, ...xy) => {
    c.fillStyle = color
    c.beginPath()
    c.moveTo(xy[0], xy[1])
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1])
    c.closePath()
    c.fill()
  }
  const label = (s, y, size, width, color = '#fff9eb') => {
    c.fillStyle = color
    c.font = '900 ' + size + 'px sans-serif'
    c.textAlign = 'center'
    c.fillText(s, 128, y, width)
  }
  const ink = '#101b30',
    white = '#fff7de',
    brass = '#daa454'
  for (let face = 0; face < 2; face++) {
    c.save()
    c.translate(0, 896 * face)
    const wood = c.createLinearGradient(8, 0, 248, 0)
    for (const [u, color] of [
      [0, '#c59e66'],
      [0.14, '#edc88e'],
      [0.49, '#f9dfad'],
      [0.65, '#f4d9a3'],
      [0.91, '#e8c289'],
      [1, '#bf965d'],
    ])
      wood.addColorStop(u, color)
    c.fillStyle = wood
    c.fillRect(0, 0, 256, 896)
    // Long growth rings, shorter split fibres and worn spots on the toe.
    c.save()
    c.beginPath()
    c.rect(0, 0, 256, 896)
    c.clip()
    for (let i = 0; i < 220; i++) {
      const x = i * 1.15 + rand() * 3
      const ring = i % 20 === 0
      c.strokeStyle = ring ? '#8d583a62' : i % 2 ? '#81451113' : '#fff8d134'
      c.lineWidth = ring ? 0.9 + rand() : 0.4 + rand() * 0.74
      c.beginPath()
      c.moveTo(x, 0)
      c.bezierCurveTo(x + 6 + rand() * 4, 266, x - 4 + rand() * 4, 550, x + 8, 900)
      c.stroke()
    }
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = rand() > 0.5 ? '#fff8d536' : '#92532122'
      c.fillRect(rand() * 256, rand() * 896, 0.4 + rand(), rand() * 11)
    }
    if (!face)
      for (let i = 0; i < 155; i++) {
        const x = 128 + 64 * (rand() + rand() - 1),
          y = 575 + 100 * (rand() + rand() - 1)
        c.strokeStyle = rand() < 0.5 ? '#80512928' : '#fff7e161'
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + rand() * 8 - 4, y + rand() * 5 - 2)
        c.stroke()
      }
    c.restore()
    // Cane splice and its thin glue lines continue into the shoulders.
    panel('#75422491', 89, 0, 167, 0, 128, 173)
    panel('#e5b877', 93, 0, 163, 0, 128, 152)
    panel('#fff1c6', 102, 0, 106, 0, 128, 140)
    panel('#855c31', 142, 0, 145, 0, 128, 142)
    if (face) {
      panel(ink, 32, 63, 128, 108, 224, 63, 222, 414, 128, 605, 34, 414)
      panel(secondary, 34, 79, 128, 122, 222, 79, 222, 95, 128, 138, 34, 95)
      for (let j = 0; j < 17; j++) {
        const y = j * 12 + 218
        panel('#e1e8ee26', 35, y, 128, y + 69, 221, y, 221, y + 3, 128, y + 72, 35, y + 3)
      }
      panel(secondary, 34, 335, 128, 443, 222, 335, 222, 357, 128, 495, 34, 357)
      panel(white, 35, 371, 128, 508, 221, 371, 221, 378, 128, 529, 35, 378)
      panel(brass, 64, 463, 128, 537, 192, 463, 128, 567)
    } else {
      panel(ink, 30, 127, 226, 70, 226, 295, 30, 352)
      panel(secondary, 30, 91, 226, 58, 226, 80, 30, 137)
      panel(brass, 30, 359, 226, 302, 226, 307, 30, 364)
      for (let i = 0; i < 16; i++) {
        const x = 30 + i * 12
        panel('#3a546a53', x, 148, x + 9, 145, x + 1, 298, x - 4, 299)
      }
      panel(secondary, 30, 328, 226, 274, 226, 284, 30, 339)
      panel(white, 31, 348, 225, 292, 225, 296, 31, 352)
    }
    // A matched pair of cut letterforms, with a narrow metallic outline.
    c.save()
    c.translate(128, face ? 234 : 206)
    c.transform(1, face ? 0 : -0.18, -0.16, 1, 0, 0)
    panel(white, -81, -54, -49, -54, -17, 2, -17, -54, 8, -54, 8, 52, -22, 52, -56, -6, -56, 52, -81, 52)
    panel(white, 16, -54, 84, -54, 84, -31, 44, -31, 44, -12, 78, -12, 78, 11, 44, 11, 44, 52, 16, 52)
    panel(secondary, 52, 19, 78, 19, 52, 49)
    c.restore()
    c.save()
    if (!face) c.transform(1, -0.18, 0, 1, 0, 23)
    label('N I G H T F A L L', face ? 325 : 283, 21, 156)
    c.restore()
    if (face) {
      panel(ink, 61, 727, 195, 727, 195, 813, 61, 813)
      label('01', 779, 57, 100)
      label('P R O   S E R I E S', 801, 12, 114, secondary)
    } else {
      panel(ink, 41, 773, 215, 773, 215, 827, 41, 827)
      panel(secondary, 41, 830, 215, 830, 215, 837, 41, 837)
      label('NF   /   01   PRO', 810, 28, 146)
    }
    for (let i = 0; i < 380; i++) {
      c.fillStyle = rand() > 0.5 ? '#7337112e' : '#60411c1c'
      c.fillRect(rand() * 256, 886 - rand() ** 2 * 44, 1 + rand(), rand() * 6)
    }
    c.restore()
  }
  // The remaining atlas area is sampled only by the handle. Its open seam
  // lies on the back, avoiding the UV join through the embossed diamonds.
  c.fillStyle = '#243047'
  c.fillRect(0, 1792, 256, 226)
  for (let y = 1792; y < 2017; y += 6) {
    for (let x = -6; x < 258; x += 12) {
      panel('#111b2c', x, y, x + 6, y + 2, x + 12, y, x + 6, y + 5)
      panel('#8293a5', x, y, x + 6, y + 1, x + 12, y, x + 6, y + 2)
    }
  }
  for (const y of [1799, 1826, 1974, 1999]) {
    c.fillStyle = secondary
    c.fillRect(0, y, 256, 10)
    c.fillStyle = '#f8f3df'
    c.fillRect(0, y + 11, 256, 2)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

// Local -Z is the striking face. The bat markers remain on the central
// Y axis. The toe curves up from -736 mm and the face is 108 mm wide.
// Rows are height, half width, spine depth, edge depth and face depth.
const toeSections = [
  [-0.736, 0.018, 0, 0, 0],
  [-0.7359, 0.018, 0.003, 0.002, 0.003],
  [-0.735, 0.035, 0.011, 0.008, 0.015],
  [-0.732, 0.046, 0.013, 0.008, 0.017],
  [-0.726, 0.051, 0.014, 0.009, 0.017],
  [-0.72, 0.053, 0.015, 0.009, 0.017],
]

// Project the rounded toe onto the ground normal in bat coordinates.
// Each row bounds the bevel on either side of the blade.
export function toeDrop(down, side, face) {
  let lowest = 0
  for (const [y, width, , , depth] of toeSections) {
    lowest = Math.max(lowest, -y * down + width * Math.abs(side) + depth * Math.abs(face))
  }
  return lowest
}

function blade(root, kit) {
  const a = new Part(),
    map = kit.low ? null : willowPrint(kit)
  const sections = [
    ...toeSections,
    [-0.717, 0.0535, 0.0155, 0.0095, 0.017],
    [-0.703, 0.054, 0.018, 0.011, 0.017],
    [-0.667, 0.054, 0.026, 0.014, 0.017],
    [-0.604, 0.054, 0.04, 0.018, 0.017],
    [-0.539, 0.054, 0.045, 0.019, 0.017],
    [-0.475, 0.054, 0.044, 0.018, 0.017],
    [-0.359, 0.054, 0.039, 0.016, 0.017],
    [-0.277, 0.054, 0.031, 0.014, 0.017],
    [-0.212, 0.054, 0.025, 0.011, 0.017],
    [-0.183, 0.0538, 0.021, 0.009, 0.017],
    [-0.175, 0.053, 0.02, 0.009, 0.017],
    [-0.168, 0.048, 0.019, 0.009, 0.017],
    [-0.158, 0.032, 0.017, 0.008, 0.017],
    [-0.148, 0.019, 0.016, 0.007, 0.015],
    [-0.143, 0.015, 0.015, 0.004, 0.015],
  ]
  const front = [-1, -0.992, -0.962, -0.92, -0.53, 0, 0.53, 0.92, 0.962, 0.992, 1]
  const rear = [-1, -0.989, -0.947, -0.82, -0.54, -0.28, -0.105, 0, 0.105, 0.28, 0.54, 0.82, 0.947, 0.989, 1]
  const shape = kit.low ? [-1, -0.94, 0, 0.94, 1] : null
  const wood = map ? '#ffffff' : '#f4d395'
  const dark = '#15243a'
  for (const face of [-1, 1]) {
    const columns = shape ?? (face === 1 ? rear : front)
    // Split the adjacent surfaces at the rubber edge. Both use the same
    // profile at the join, but share neither texture coordinates nor normals.
    const guardEnd = toeSections.length - 1
    const surface = (u, j, guard) => {
      const [y, width, spine, edge, depth] = sections[j]
      const f = columns[Math.round(u * (columns.length - 1))]
      const r = Math.abs(f),
        x = f * width * face
      // Plane the shoulders into a rounded centre ridge on the back, leaving
      // a narrow rolled bevel on the edge and a level hitting surface.
      let z
      if (face < 0) z = -depth * (r === 1 ? 0 : r > 0.98 ? 0.76 : r > 0.95 ? 0.95 : 1)
      else {
        const ridge = (spine - edge) * Math.max(0, 1 - r / 0.95) ** 1.48
        z = r === 1 ? 0 : r > 0.98 ? edge * 0.76 : edge + ridge
      }
      return [x, y, z, guard ? 0.72 + j * 0.055 : 1 - 0.12 * r ** 12]
    }
    const guardStart = a.uvs.length
    a.strip(guardEnd + 1, columns.length - 1, dark, (u, j) => surface(u, j, true))
    a.uvs.fill(0.0039, guardStart)
    const start = a.uvs.length
    a.strip(sections.length - guardEnd, columns.length - 1, wood, (u, j) => surface(u, guardEnd + j, false))
    for (let i = start; i < a.uvs.length; i += 2) {
      const vertex = (i / 2) * 3
      const x = a.positions[vertex],
        y = a.positions[vertex + 1]
      a.uvs[i] = 0.5 + kit.hand * face * x * 8.48
      a.uvs[i + 1] = 1 - ((face === 1 ? 896 : 0) + 8 + (-y - 0.143) * 1510) / 2048
    }
  }
  const gripStart = a.uvs.length
  const grip = [
    [-0.151, 0.015],
    [-0.148, 0.02],
    [-0.146, 0.019],
    [-0.144, 0.018],
    [-0.131, 0.0186],
    [-0.124, 0.0177],
    [-0.053, 0.0175],
    [0.048, 0.0172],
    [0.108, 0.0176],
    [0.13, 0.018],
    [0.137, 0.0194],
    [0.146, 0.0194],
    [0.15, 0.017],
    [0.151, 0],
  ]
  a.strip(grip.length, kit.low ? 7 : 16, map ? '#ffffff' : dark, (u, j) => {
    const [y, r] = grip[j]
    return [r * Math.sin(TAU * u), y, r * Math.cos(TAU * u), j === 0 || j === grip.length - 1 ? 0.67 : 1]
  })
  for (let i = gripStart; i < a.uvs.length; i += 2) {
    const y = a.positions[(i / 2) * 3 + 1]
    a.uvs[i] = kit.hand === -1 ? 1 - a.uvs[i] : a.uvs[i]
    a.uvs[i + 1] = 1 - (1797 + (0.151 - y) * 701) / 2048
  }
  const first = a.uvs.length
  a.loft(
    kit.secondary,
    [
      [-0.15, 0.0193, 0.0193],
      [-0.147, 0.0203, 0.0203],
    ],
    14,
  )
  a.loft(
    dark,
    [
      [0.143, 0.0199, 0.0199],
      [0.148, 0.0198, 0.0198],
      [0.151, 0.016, 0.016],
      [0.152, 0, 0],
    ],
    16,
  )
  a.uvs.fill(0.0039, first)
  const material = map ? new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.48 }) : cloth
  return a.mesh('willow', root, material)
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
  if (role === 'batter' && !kit.low) kit.battingFabric = battingMaterial()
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
