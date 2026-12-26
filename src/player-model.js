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
const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 })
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
        const [x, y, z, brightness = 1] = sample(i / n, j)
        this.positions.push(x, y, z)
        const c = shade(paint, brightness)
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

function printJersey(body, { name, number, team, primary, secondary, low }) {
  if (typeof document === 'undefined') return
  // Curved print sits on the same sections as the shirt, avoiding flat
  // billboards and keeping the player's name readable from the chase camera.
  const canvas = document.createElement('canvas')
  canvas.width = low ? 512 : 1024
  canvas.height = low ? 256 : 512
  const ctx = canvas.getContext('2d')
  if (low) ctx.scale(0.5, 0.5)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.font = '900 77px sans-serif'
  ctx.fillText(String(name).toUpperCase(), 256, 90, 475)
  ctx.font = '900 392px sans-serif'
  ctx.lineWidth = 10
  ctx.strokeStyle = secondary
  ctx.strokeText(String(number), 256, 433, 430)
  ctx.fillText(String(number), 256, 433, 430)
  ctx.font = '900 italic 88px sans-serif'
  ctx.fillText(String(team).toUpperCase(), 768, 302, 485)
  ctx.fillStyle = secondary
  ctx.fillRect(696, 343, 144, 9)
  ctx.beginPath()
  ctx.moveTo(858, 27)
  ctx.lineTo(939, 27)
  ctx.lineTo(939, 88)
  ctx.lineTo(899, 117)
  ctx.lineTo(858, 88)
  ctx.fill()
  ctx.fillStyle = primary
  ctx.font = '900 italic 63px sans-serif'
  ctx.fillText(String(team)[0].toUpperCase(), 898, 85)
  ctx.fillStyle = '#fff'
  ctx.font = '900 italic 43px sans-serif'
  ctx.fillText('///', 632, 82)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const print = new Part()
  for (let face = 0; face < 2; face++) {
    const start = print.uvs.length
    print.loft(
      ivory,
      [
        [0.183, 0.17, 0.112],
        [0.25, 0.174, 0.119],
        [0.33, 0.182, 0.125],
        [0.41, 0.2, 0.129],
        [0.468, 0.205, 0.121],
      ],
      low ? 6 : 14,
      PI * face - 0.93,
      1.86,
    )
    for (let i = start; i < print.uvs.length; i += 2) print.uvs[i] = (print.uvs[i] + face) * 0.5
  }
  const label = print.mesh(
    'kit print',
    body,
    new T.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      roughness: 0.9,
      alphaTest: 0.08,
    }),
  )
  label.castShadow = false
}

function torso(root, kit) {
  const { primary: p, secondary: s, low, official, skin, shadeKit: dark } = kit
  const b = new Part()
  b.loft(
    dark,
    [
      [-0.113, 0.055, 0.065],
      [-0.072, 0.178, 0.116],
      [0.033, 0.161, 0.12],
      [0.075, 0.148, 0.102],
    ],
    low ? 8 : 16,
  )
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
      [0.59, 0.068, 0.069, 0, 0, 0.65],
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
      // Sublimated underarm panels geometry follows the cut of the shirt.
      const a = (PI / 2) * sign
      b.loft(
        dark,
        [
          [0.031, 0.176, 0.127],
          [0.104, 0.16, 0.109],
          [0.18, 0.166, 0.109],
          [0.33, 0.18, 0.123],
          [0.466, 0.203, 0.12],
        ],
        5,
        a - 0.49,
        0.98,
      )
      b.loft(
        s,
        [
          [0.033, 0.177, 0.128],
          [0.105, 0.161, 0.11],
          [0.18, 0.169, 0.111],
          [0.33, 0.182, 0.125],
          [0.46, 0.207, 0.121],
        ],
        2,
        a - 0.39 * sign - 0.038,
        0.076,
      )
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
          [sign * 0.073, 0.552, 0.031],
          [sign * 0.149, 0.526, 0.035],
          [sign * 0.214, 0.495, 0.027],
        ],
        0.009,
      )
      b.pipe(
        shade(p, 0.68),
        [
          [sign * 0.16, 0.089, -0.025],
          [sign * 0.123, 0.106, -0.078],
          [sign * 0.066, 0.112, -0.094],
        ],
        0.005,
      )
    }
  }
  const body = b.mesh('jersey & pelvis', root)
  if ((!low || kit.role === 'batter') && !official) printJersey(body, kit)
  return body
}

function head(root, kit) {
  const { skin, low, helmet, official, primary: p, secondary: s, role } = kit
  const a = new Part(),
    n = low ? 7 : 16
  const mask = shade(p, 0.29).lerp(new T.Color('#172441'), 0.48)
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
  if (helmet) {
    a.loft(
      mask,
      [
        [-0.013, 0.114, 0.123],
        [0.031, 0.119, 0.13],
        [0.089, 0.113, 0.119],
        [0.131, 0.088, 0.094],
        [0.154, 0.055, 0.061],
        [0.163, 0, 0],
      ],
      n,
    )
    a.oval(mask, 0, 0.021, -0.117, 0.116, 0.013, 0.073, n, 4)
    a.loft(
      mask,
      [
        [-0.09, 0.1, 0.099],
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
          [0.006, 0.118, 0.13],
          [0.015, 0.119, 0.132],
        ],
        18,
      )
      a.oval(s, 0, 0.069, -0.124, 0.022, 0.023, 0.004)
      a.pipe(
        mask,
        [
          [-0.013, 0.078, -0.129],
          [0, 0.061, -0.131],
          [0.014, 0.08, -0.129],
        ],
        0.004,
      )
      for (const sign of [-1, 1]) {
        for (let j = 0; j < 3; j++)
          a.oval('#0a111b', sign * 0.106, -0.048, -0.006 + j * 0.015, 0.009, 0.009, 0.005, 7, 4)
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
        [0.153, 0, 0],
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
  } else if (!low) {
    for (let i = -3; i <= 3; i++)
      a.oval(hair, i * 0.017, 0.103, -0.057 + i * 0.005, 0.034, 0.041, 0.051, 8, 5)
  }
  return a.mesh('head', root)
}

// Limbs are modelled along +Y from the proximal joint to the distal joint.
// The rig scales the longitudinal axis to match the solved endpoints.
function legs(root, kit, sign) {
  const { primary: p, secondary: s, low, padded, shadeKit: dark } = kit
  const n = low ? 7 : 12,
    a = new Part(),
    b = new Part(),
    c = new Part()
  const side = (sign * PI) / 2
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
  if (!low) {
    a.loft(
      dark,
      [
        [0.014, 0.1, 0.112],
        [0.121, 0.097, 0.11],
        [0.32, 0.08, 0.09],
        [0.416, 0.079, 0.086],
      ],
      4,
      side - 0.38,
      0.76,
    )
    a.loft(
      s,
      [
        [0.014, 0.101, 0.113],
        [0.121, 0.098, 0.111],
        [0.32, 0.081, 0.091],
        [0.416, 0.08, 0.087],
      ],
      2,
      side - 0.045,
      0.09,
    )
    b.loft(
      s,
      [
        [0.008, 0.078, 0.084],
        [0.157, 0.076, 0.086, 0, -0.012],
        [0.326, 0.061, 0.058],
        [0.417, 0.074, 0.072],
      ],
      2,
      side - 0.044,
      0.088,
    )
    b.loft(
      shade(p, 0.73),
      [
        [0.35, 0.066, 0.065],
        [0.392, 0.074, 0.074],
        [0.404, 0.07, 0.071],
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
  if (!low) {
    c.loft(
      rubber,
      [
        [-0.095, 0.054, 0.125, 0, -0.044],
        [-0.086, 0.059, 0.136, 0, -0.047],
      ],
      n,
    )
    for (const x of [-1, 1]) {
      c.pipe(
        p,
        [
          [x * 0.052, -0.014, 0.006],
          [x * 0.062, -0.051, -0.053],
          [x * 0.053, -0.056, -0.111],
        ],
        0.008,
      )
      c.pipe(
        s,
        [
          [x * 0.056, -0.019, -0.016],
          [x * 0.065, -0.057, -0.055],
        ],
        0.005,
      )
    }
    for (let j = 0; j < 3; j++)
      c.pipe(
        ice,
        [
          [-0.024, 0.008 - j * 0.01, -0.075 - j * 0.021],
          [0.024, 0.008 - j * 0.01, -0.075 - j * 0.021],
        ],
        0.004,
      )
  }
  return [a.mesh('thigh', root), b.mesh('shin', root), c.mesh('shoe', root)]
}

function arms(root, kit, sign) {
  const { primary: p, secondary: s, low, skin, padded, official } = kit
  const a = new Part(),
    b = new Part(),
    c = new Part()
  const n = low ? 7 : 12,
    arm = official ? p : skin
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
  if (!low) {
    a.loft(
      s,
      [
        [-0.043, 0.066, 0.067],
        [0.024, 0.082, 0.082],
        [0.119, 0.077, 0.078],
        [0.184, 0.072, 0.074],
      ],
      3,
      (sign * PI) / 2 - 0.13,
      0.26,
    )
    b.loft(
      p,
      [
        [0.194, 0.039, 0.04],
        [0.24, 0.035, 0.036],
      ],
      n,
    )
    b.loft(
      s,
      [
        [0.211, 0.039, 0.04],
        [0.222, 0.039, 0.04],
      ],
      n,
    )
  }
  const merged = low && !official
  const hand = merged ? b : c,
    h = merged ? 0.32 : 0
  if (padded) {
    hand.oval(ice, 0, h, 0, 0.056, 0.051, 0.065, n, 5)
    if (!low) {
      for (let i = -1.5; i < 2; i++) {
        hand.oval(ivory, 0, h + i * 0.023, -0.03, 0.056, 0.014, 0.038, 8, 5)
        hand.oval(ivory, 0, h + i * 0.023, 0.025, 0.058, 0.014, 0.041, 8, 5)
      }
      hand.oval(ivory, -sign * 0.034, h + 0.014, -0.019, 0.028, 0.026, 0.052)
      hand.oval(p, sign * 0.052, h, 0.022, 0.01, 0.042, 0.032)
    }
  } else if (official) {
    hand.oval(skin, 0, 0, 0, 0.044, 0.056, 0.036, n, 5)
    hand.oval(skin, sign * 0.036, 0.005, -0.019, 0.017, 0.034, 0.018, 8, 4)
  } else {
    hand.oval(skin, 0, h, 0, 0.042, 0.072, 0.031, n, 5)
    if (!low) {
      hand.oval(skin, sign * 0.037, h - 0.008, -0.018, 0.017, 0.037, 0.016, 8, 4)
      for (let i = -1.5; i < 2; i++) hand.oval(skin, i * 0.017, h + 0.047, 0, 0.009, 0.043, 0.015, 7, 4)
    }
  }
  const palm = merged ? null : c.mesh('hand', root)
  if (official && sign === 1) {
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
    for (let i = -5; i <= 5; i++)
      a.pipe(
        '#d9b87d',
        [
          [i * 0.009, -0.712, -0.017],
          [i * 0.009, -0.178, -0.017],
        ],
        0.00056,
        4,
      )
    for (let i = 0; i < 4; i++)
      a.loft(
        ivory,
        [
          [0.108 + i * 0.009, 0.0185, 0.0185],
          [0.111 + i * 0.009, 0.0185, 0.0185],
        ],
        10,
      )
    for (const face of [-1, 1]) {
      const sticker = (color, height, length, lift) =>
        a.strip(2, 4, color, (t, j) => {
          const x = (t - 0.5) * 0.091 * face,
            y = height + j * length + x * 0.52
          return [x, y, face < 0 ? -0.018 - lift : 0.034 - Math.abs(x) * 0.25 + lift]
        })
      sticker(dark, -0.423, 0.212, 0.0001)
      for (let j = 0; j < 3; j++) sticker(j === 1 ? ivory : s, -0.403 + j * 0.037, 0.022, 0.0006)
      sticker(dark, -0.661, 0.025, 0.0002)
      sticker(s, -0.69, 0.021, 0.0003)
    }
  }
  return a.mesh('willow', root)
}

export function model({ role, primary, secondary, name, team, number, skin, detail }) {
  const root = new T.Group(),
    official = role === 'umpire'
  const kit = {
    role,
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
  return {
    root,
    torso: torso(root, kit),
    head: head(root, kit),
    bat: role === 'batter' ? blade(root, kit) : null,
    legs: [-1, 1].map((sign) => legs(root, kit, sign)),
    arms: [-1, 1].map((sign) => arms(root, kit, sign)),
  }
}
