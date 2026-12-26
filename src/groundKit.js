import * as THREE from 'three'

export const tau = 2 * Math.PI
export const sectors = 48
export const arc = tau / sectors
export const at = (a, r, y, tangent = 0) => [
  Math.sin(a) * r + Math.cos(a) * tangent,
  y,
  -Math.cos(a) * r + Math.sin(a) * tangent,
]

// Static details are batched by material. Spectator rows, glass, roof panels
// and trusses need only a few draw calls regardless of the seating capacity.
export class Batch {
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

// Divide a seating row into small clusters. The upper vertices of each group
// move independently in the vertex shader, keeping their seats anchored.
export class Spectators extends Batch {
  sway = []
  quad(a, b, c, d, tint, u, v, w, h) {
    const interpolate = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t)
    const count = Math.round(w * 32)
    const row = this.pos.length / 12
    for (let i = 0; i < count; i += 4) {
      const start = i / count,
        end = Math.min(1, (i + 4) / count)
      super.quad(
        interpolate(a, b, start),
        interpolate(a, b, end),
        interpolate(d, c, end),
        interpolate(d, c, start),
        tint,
        u + w * start,
        v + 0.003,
        w * (end - start),
        h - 0.006,
      )
      const phase = (row * 1.754 + i * 2.19) % tau
      const amount = (row + i) % 7 === 0 ? 0.168 : 0.049
      this.sway.push(0, 0, 0, 0, phase, amount, phase + 0.15, amount)
    }
  }
  animate(group, map) {
    const mesh = this.build(group, 'Spectators', { map, alphaTest: 0.42 })
    const time = { value: 0 }
    mesh.geometry.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 2))
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.crowdTime = time
      shader.vertexShader =
        'uniform float crowdTime;\nattribute vec2 sway;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        float wave = crowdTime * (2.5+sway.x*.14) + sway.x;
        transformed.y += sway.y * (0.4 + sin(wave));
        transformed.x += .33 * sway.y * cos(wave*.91);
        `,
        )
    }
    return (clock) => {
      time.value = clock
    }
  }
}
