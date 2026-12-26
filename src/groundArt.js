// All surface art is generated locally. The fixed seed keeps the same stadium and
// divots between deliveries, and never shares random state with the match.
import * as THREE from 'three'

export function randomSource(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')
}

function texture(ctx, repeat = false) {
  const map = new THREE.CanvasTexture(ctx.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

function gradient(ctx, x, y, r, color, fade) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, fade)
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

// Interpolated, seamless noise with an adjustable horizontal aspect ratio.
function layer(field, width, height, nx, ny, amplitude, rng) {
  const grid = Float32Array.from({ length: nx * ny }, () => (rng() - 0.5) * amplitude)
  for (let y = 0; y < height; y++) {
    const gy = (y * ny) / height,
      y0 = Math.floor(gy),
      fy = gy - y0
    const a = y0 * nx,
      b = ((y0 + 1) % ny) * nx,
      v = fy * fy * (3 - 2 * fy)
    for (let x = 0; x < width; x++) {
      const gx = (x * nx) / width,
        i = Math.floor(gx),
        j = (i + 1) % nx,
        fx = gx - i
      const u = fx * fx * (3 - 2 * fx)
      field[x + y * width] +=
        (grid[a + i] * (1 - u) + grid[a + j] * u) * (1 - v) + (grid[b + i] * (1 - u) + grid[b + j] * u) * v
    }
  }
}

const saturate = (n) => Math.max(0, Math.min(1, n))

// Bake the cloud banks once. Sampling the noise a short distance toward the
// sun gives each cloud a white rim and a cool, self-shadowed underside.
function summerSky(pixels, cloud, w, h, rand) {
  const sun = 0.106 * Math.PI * 2 // azimuth of the daytime key light
  // Rotate the broken clouds so the broad blue gap sits above the pavilion.
  const shift = Math.round(w * 0.602)
  const sunlit = new Float32Array(w),
    slope = new Int16Array(w)
  for (let x = 0; x < w; x++) {
    const delta = (x / w) * Math.PI * 2 - sun
    sunlit[x] = (Math.cos(delta) + 1) * 0.5
    slope[x] = Math.round(-9 * Math.sin(delta))
  }
  for (let y = 0; y < h; y++) {
    const t = (h - y - 1) / h,
      haze = Math.exp(-t * 5.8)
    const bank = 0.14 + 0.18 * t + Math.max(0, 0.125 - t) * 2.5
    const y1 = Math.max(0, y - 12) * w,
      y2 = Math.max(0, y - 28) * w
    const fade = saturate((0.92 - t) * 6)
    for (let x = 0; x < w; x++) {
      const k = y * w + x,
        dx = slope[x],
        u = (x + shift) % w
      const s = sunlit[x],
        scatter = (30 * s * s * s * t + s * haze * 15) * fade
      const red = 26 + 188 * haze + scatter
      const green = 106 + 119 * haze + scatter
      const blue = 193 + 48 * haze + scatter * 0.78
      const v = cloud[y * w + u],
        density = saturate((v - bank) * 6.7) * fade
      const occlusion = cloud[y1 + ((u + w + dx) % w)] * 0.66 + cloud[y2 + ((u + w + 2 * dx) % w)] * 0.34
      const shade = saturate((occlusion - 0.05) * 2.6 + 0.16 * (v - 0.3))
      const dither = rand() * 2 - 1
      pixels[k * 4] = red + (255 - shade * 65 - red) * density + dither
      pixels[k * 4 + 1] = green + (254 - shade * 47 - green) * density + dither
      pixels[k * 4 + 2] = blue + (249 - shade * 25 - blue) * density + dither
      pixels[k * 4 + 3] = 255
    }
  }
}

export function skyMap(day) {
  const rand = randomSource(day ? 131 : 127),
    w = 2048,
    h = day ? 512 : 256
  const ctx = canvas(w, h)
  // A narrow equirectangular band above the horizon contains most of the
  // visible cloud detail. Stretch the last few texels to solid zenith blue.
  const cloud = new Float32Array(w * h)
  for (let i = 1; i <= 64; i *= 2)
    layer(cloud, w, h, (day ? 22 : 13) * i, (day ? 9 : 5) * i, 1 / i ** 0.66, rand)
  const image = ctx.createImageData(w, h),
    pixels = image.data
  if (day) {
    summerSky(pixels, cloud, w, h, rand)
    ctx.putImageData(image, 0, 0)
  } else {
    eveningSky(ctx, image, cloud, w, h, rand)
  }
  const map = texture(ctx)
  map.wrapS = THREE.RepeatWrapping
  return map
}

function eveningSky(ctx, image, cloud, w, h, rand) {
  const pixels = image.data
  const stops = [
    [0, 255, 187, 123],
    [0.09, 250, 145, 122],
    [0.15, 148, 114, 157],
    [0.225, 60, 81, 137],
    [0.34, 26, 50, 102],
    [0.62, 8, 22, 50],
    [1, 6, 15, 38],
  ]
  for (let y = 0; y < h; y++) {
    const t = (h - y - 1) / h
    const i = stops.findIndex((s) => s[0] > t)
    const lo = stops[i - 1],
      hi = stops[i],
      p = (t - lo[0]) / (hi[0] - lo[0])
    const red = lo[1] + (hi[1] - lo[1]) * p,
      green = lo[2] + (hi[2] - lo[2]) * p
    const blue = lo[3] + (hi[3] - lo[3]) * p
    for (let x = 0; x < w; x++) {
      const k = y * w + x,
        v = cloud[k],
        dusk = Math.max(0, 1 - t * 2.1)
      const sunlight = 0.55 + 0.45 * Math.cos((x / w - 0.71) * Math.PI * 2)
      const shadow = Math.min(1, Math.max(0, (v - 0.015) * 3.3)) * dusk
      const rim = Math.max(0, 1 - Math.abs(v - 0.063) * 12) * dusk
      const cool = (1 - sunlight) * dusk,
        noise = rand() * 2.4 - 1.2
      pixels[k * 4] = red * (1 - 0.75 * cool) - shadow * 67 + rim * 40 + noise
      pixels[k * 4 + 1] = green * (1 - 0.32 * cool) - shadow * 50 + rim * 16 + noise
      pixels[k * 4 + 2] = blue + cool * 22 - shadow * 32 + rim * 9 + noise
      pixels[k * 4 + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = 'rgba(220,236,253,' + rand() * 0.7 + ')'
    ctx.fillRect(rand() * w, rand() * h * 0.71, 1, 1)
  }
}

function grassGrain(rand) {
  const size = 512,
    ctx = canvas(size, size),
    img = ctx.createImageData(size, size)
  const pile = new Float32Array(size * size)
  layer(pile, size, size, 9, 9, 14, rand)
  layer(pile, size, size, 46, 50, 17, rand)
  for (let i = 0; i < pile.length; i++) {
    const d = 126 + pile[i] + (rand() - 0.5) * 78
    img.data[i * 4] = d + (rand() - 0.5) * 18
    img.data[i * 4 + 1] = img.data[i * 4 + 2] = d
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  for (let i = 0; i < 18000; i++) {
    const x = rand() * size,
      y = rand() * size
    ctx.strokeStyle = i % 2 ? '#ffffff28' : '#00000034'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.35) * 3, y + 1 + rand() * 4)
    ctx.stroke()
  }
  const map = texture(ctx, true)
  map.colorSpace = THREE.NoColorSpace
  return map
}

function outfield(rand, day) {
  const size = 1024,
    ctx = canvas(size, size)
  const img = ctx.createImageData(size, size)
  const soil = new Float32Array(size * size)
  layer(soil, size, size, 16, 16, 12, rand)
  layer(soil, size, size, 47, 51, 12, rand)
  layer(soil, size, size, 169, 172, 10, rand)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i / size - 0.5) * 150,
        z = (j / size - 0.5) * 150,
        p = j * size + i
      const radius = Math.sqrt(x * x + z * z)
      const shade = Math.min(1, Math.max(0, (radius - 30) / 45))
      const cut = (Math.floor((x + 2.9) / 5.8) & 1) * 12 + (Math.floor(z / 5.8) & 1) * 6
      const rough = soil[p] + (rand() - 0.5) * 11
      const mow = day
        ? cut * 1.25 + rough - 7 * shade - 20 * shade ** 6
        : cut + rough - 18 * shade - 28 * shade ** 6
      const edge = Math.min(7.68 - Math.abs(x), 11.9 - Math.abs(z)) + rough * 0.018
      const square = Math.min(1, Math.max(0, edge * 1.35))
      img.data[p * 4] = (day ? 67 : 53) + mow + rough * 0.36 + square * 24
      img.data[p * 4 + 1] = (day ? 131 : 123) + mow
      img.data[p * 4 + 2] = (day ? 54 : 67) + mow * 0.55 + shade * 8 - square * 5
      img.data[p * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // The field restriction line has two semicircles centred on the wickets.
  ctx.translate(size / 2, size / 2)
  ctx.scale(size / 150, size / 150)
  ctx.strokeStyle = '#fffde7e5'
  ctx.lineWidth = 0.21
  ctx.lineCap = 'round'
  ctx.setLineDash([0.22, 4.84])
  ctx.beginPath()
  ctx.arc(0, -10.06, 27.43, Math.PI, Math.PI * 2)
  ctx.arc(0, 10.06, 27.43, 0, Math.PI)
  ctx.closePath()
  ctx.stroke()
  return texture(ctx)
}

function strip(rand) {
  // One centimetre per texel. Both ends share dimensions but have independent
  // abrasion, boot marks and high-impact spots on the good length.
  const w = 768,
    h = 2560,
    ctx = canvas(w, h)
  const image = ctx.createImageData(w, h),
    pixels = image.data
  const soil = new Float32Array(w * h)
  layer(soil, w, h, 19, 44, 20, rand)
  layer(soil, w, h, 61, 177, 18, rand)
  layer(soil, w, h, 229, 711, 20, rand)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = x + y * w,
        dx = Math.abs(x - w / 2),
        dz = Math.abs(y - h / 2)
      const grit = soil[p] + (rand() - 0.5) * 30
      const edge = Math.max(dx - 152.5, dz - 1130)
      const baked = Math.min(1, Math.max(0, 0.53 - (edge + grit * 0.18) / 5))
      const dust = Math.min(1, Math.max(0, 1 - dx / 100)) * 13
      const grain = grit - (Math.floor(x / 26) & 1) * 4
      pixels[4 * p] = 96 + baked * (94 + dust) + grain
      pixels[4 * p + 1] = 130 + baked * (27 + dust) + grain
      pixels[4 * p + 2] = 71 + baked * (43 + dust) + grain
      pixels[4 * p + 3] = Math.min(32, 383 - dx, 1279 - dz) * 8
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.translate(w / 2, h / 2)
  for (const end of [1, -1]) {
    ctx.save()
    ctx.scale(end, end)
    for (let i = 0; i < 85; i++) {
      const x = (rand() - 0.5) * 275,
        z = 30 + rand() * 1040
      gradient(ctx, x, z, 6 + rand() * 25, '#5d3d1d38', '#70431900')
    }
    // Light branching hairline fractures on the rolled surface.
    for (let i = 0; i < 68; i++) {
      let x = rand() * 260 - 130,
        y = rand() * 1060
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let s = 0; s < 8; s++) {
        x += rand() * 7 - 3.5
        y += rand() * 4
        ctx.lineTo(x, y)
        if (rand() < 0.16) {
          ctx.lineTo(x + rand() * 10 - 5, y + 5)
          ctx.moveTo(x, y)
        }
      }
      ctx.lineWidth = 0.56 + rand() * 0.5
      ctx.strokeStyle = '#4722145e'
      ctx.stroke()
    }
    for (let i = 0; i < 2500; i++) {
      const x = (rand() + rand() - 1) * 108,
        y = 245 + (rand() + rand()) * 193
      ctx.fillStyle = i % 3 ? '#77431d20' : '#efe7ba4c'
      ctx.fillRect(x, y, rand() * 2, rand() * 3)
    }
    for (const side of [-1, 1]) {
      gradient(ctx, side * 58, 944, 58, '#673f224e', '#79481700')
      for (let i = 0; i < 140; i++) {
        const x = side * 51 + (rand() + rand() - 1) * 49,
          y = 942 + (rand() + rand() - 1) * 152
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate((rand() - 0.5) * 1.8)
        ctx.fillStyle = i % 3 ? '#7143203f' : '#f0dcac41'
        for (let j = 0; j < 6; j++) ctx.fillRect(rand() * 5, j * 2, 4 + rand() * 4, 1.4)
        ctx.restore()
      }
    }
    // Return, bowling and popping creases. Blue marks guide the wide call.
    ctx.fillStyle = '#4075aeb9'
    for (const side of [-1, 1]) ctx.fillRect(side * 89 - 1.8, 884, 3.6, 122)
    ctx.fillStyle = '#fffde9'
    ctx.fillRect(-135, 1006, 270, 5)
    ctx.fillRect(-192, 879, 384, 5)
    for (const side of [-1, 1]) ctx.fillRect(side * 135 - 3, 884, 6, 244)
    for (let i = 0; i < 1400; i++) {
      const x = (rand() - 0.5) * 370,
        y = (i % 2 ? 882 : 1008) + (rand() - 0.5) * 9
      ctx.fillStyle = i % 3 ? '#af8f6f52' : '#fffbe979'
      ctx.fillRect(x, y, rand() * 2, rand() * 1.4)
    }
    for (const x of [-9.52, 0, 9.52]) gradient(ctx, x, 1006, 8, '#2c1c0ee6', '#482c0e00')
    ctx.restore()
  }
  return texture(ctx)
}

export function turf(day) {
  const rng = randomSource(423)
  const material = new THREE.MeshLambertMaterial({ map: outfield(rng, day) })
  const detail = grassGrain(rng),
    pitch = strip(rng)
  // These two textures live only in shader uniforms, outside material.map.
  material.addEventListener('dispose', () => {
    detail.dispose()
    pitch.dispose()
  })
  // Blend the playing strip in the grass shader so all shadows cross the
  // crease with no z-fighting or halo at the edges of the cut surface.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grassDetail = { value: detail }
    shader.uniforms.playingStrip = { value: pitch }
    shader.fragmentShader =
      'uniform sampler2D grassDetail;\nuniform sampler2D playingStrip;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec2 surfaceMeters = (vMapUv - 0.5) * 150.0;
        vec2 stripUv = surfaceMeters / vec2(7.68, 25.6) + 0.5;
        vec4 baked = texture2D(playingStrip, stripUv);
        // Distant mip levels can bleed the pitch into the entire outfield
        // when sampling the clamped outer texels at a shallow angle.
        vec2 edge = abs(stripUv - 0.5);
        baked.a *= 1.0 - smoothstep(0.49, 0.5, max(edge.x, edge.y));
        vec3 blade = texture2D(grassDetail, surfaceMeters / 3.8).rgb * 2.0;
        diffuseColor.rgb = mix(diffuseColor.rgb * blade, baked.rgb, baked.a);
      `,
      )
  }
  const field = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), material)
  field.rotation.x = -Math.PI / 2
  field.receiveShadow = true
  field.name = 'Outfield and rolled wicket'
  return field
}

export function crowdMap() {
  const ctx = canvas(1024, 512),
    rand = randomSource(921)
  const jerseys = [
    '#159bb4',
    '#b4e7e7',
    '#d54e58',
    '#f2af59',
    '#e6edf7',
    '#e1e8ff',
    '#fcf4e9',
    '#537cbb',
    '#2d6aab',
    '#f2b23b',
    '#92a8d4',
    '#2a917b',
    '#8699be',
    '#172f60',
  ]
  const faces = ['#f0b690', '#ab725b', '#824840', '#eaa883', '#bc815d', '#794c44']
  const oval = (x, y, rx, ry, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // Eight separate strips of spectators. Each seating row samples a different
  // starting seat, length, tint and strip rather than repeating one billboard.
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 32; col++) {
      ctx.save()
      ctx.translate(col * 32, row * 64)
      ctx.fillStyle = '#253e63'
      ctx.fillRect(0, 38, 32, 26)
      oval(16, 39, 14, 16, '#42759a')
      if (rand() < 0.94) {
        const x = 14 + rand() * 4,
          y = 11 + rand() * 13
        const shirt = jerseys[Math.floor(rand() * jerseys.length)]
        const skin = faces[Math.floor(rand() * faces.length)]
        if (rand() < 0.18) {
          ctx.lineWidth = 5
          ctx.strokeStyle = skin
          ctx.beginPath()
          ctx.moveTo(12, y + 21)
          ctx.lineTo(5, y + 15)
          ctx.lineTo(2, y - 9)
          ctx.stroke()
        }
        oval(x, y + 23, 15, 13, shirt)
        ctx.fillStyle = shirt
        ctx.fillRect(x - 13, y + 23, 26, 13)
        ctx.fillStyle = '#0a1b4269'
        ctx.fillRect(x - 13, y + 23, 7, 13)
        oval(x, y + 12, 6, 4, '#4a3030')
        oval(x, y, 8, 10, skin)
        oval(x - 2, y - 4, 8, 7, '#201f2c')
        oval(x + 2, y + 2, 6, 6, skin)
        if (rand() < 0.5) {
          oval(x, y - 6, 9, 5, shirt)
          ctx.fillRect(x - 6, y - 6, 17, 3)
        }
      }
      const shadow = ctx.createLinearGradient(0, 36, 0, 64)
      shadow.addColorStop(0, '#0a152800')
      shadow.addColorStop(1, '#0a1528f5')
      ctx.fillStyle = shadow
      ctx.fillRect(0, 36, 32, 28)
      ctx.restore()
    }
  }
  return texture(ctx, true)
}

export function sponsorMap() {
  const ctx = canvas(2048, 128)
  ctx.fillStyle = '#081b49'
  ctx.fillRect(0, 0, 2048, 128)
  ctx.save()
  ctx.transform(1, 0, -0.35, 1, 22, 0)
  ctx.fillStyle = '#1040d4'
  ctx.fillRect(0, 0, 640, 128)
  ctx.fillStyle = '#75ffe3'
  for (const x of [0, 26, 52]) ctx.fillRect(x, 0, 14, 128)
  ctx.fillStyle = '#2fdcc9'
  ctx.fillRect(1040, 0, 552, 128)
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const name = (x, word, font, color) => {
    ctx.fillStyle = color
    ctx.font = font
    ctx.fillText(word, x, 70)
  }
  name(358, 'NIGHTFALL', 'italic 900 82px sans-serif', '#f3fdff')
  name(849, 'A E R O', 'bold 61px sans-serif', '#f9ffff')
  name(1318, 'SIX CLUB', 'italic 900 90px sans-serif', '#0b2151')
  name(1828, 'JETLINE', 'italic 900 82px sans-serif', '#cddaff')
  ctx.fillStyle = '#04112528'
  for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 2048, 1)
  ctx.fillStyle = '#faffff9e'
  ctx.fillRect(0, 0, 2048, 3)
  return texture(ctx, true)
}

export function pavilionMap() {
  const ctx = canvas(1024, 96)
  const g = ctx.createLinearGradient(0, 0, 0, 96)
  g.addColorStop(0, '#122137')
  g.addColorStop(0.8, '#234064')
  g.addColorStop(1, '#0b1b39')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 1024, 96)
  ctx.fillStyle = '#e7f9ff'
  ctx.font = 'bold 58px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText('C R E S C E N T    O V A L', 550, 52, 800)
  ctx.fillStyle = '#55efde'
  ctx.beginPath()
  ctx.arc(108, 48, 33, 0.25 * Math.PI, 1.75 * Math.PI)
  ctx.quadraticCurveTo(71, 48, 131, 71)
  ctx.fill()
  return texture(ctx)
}

export function glowMap() {
  const ctx = canvas(256, 256)
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.14, 'rgba(255,255,255,.92)')
  g.addColorStop(0.27, 'rgba(216,238,255,.66)')
  g.addColorStop(0.42, 'rgba(165,209,255,.31)')
  g.addColorStop(0.7, 'rgba(110,169,255,.09)')
  g.addColorStop(1, 'rgba(89,150,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  const map = texture(ctx)
  map.anisotropy = 1
  return map
}

export function lampMap() {
  const ctx = canvas(768, 256),
    rng = randomSource(512)
  ctx.fillStyle = '#355078'
  ctx.fillRect(0, 0, 768, 256)
  for (let x = 32; x < 768; x += 64) {
    for (let y = 32; y < 256; y += 64) {
      gradient(ctx, x, y, 42, '#ffffff', '#4470ac00')
      ctx.fillStyle = rng() > 0.18 ? '#ffffff' : '#cde8ff'
      ctx.beginPath()
      ctx.arc(x, y, 25, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x - 12, y - 12, 24, 24)
    }
  }
  return texture(ctx)
}

export function stumpMap() {
  const ctx = canvas(256, 1024)
  ctx.fillStyle = '#1539ab'
  ctx.fillRect(0, 0, 256, 1024)
  ctx.fillStyle = '#1ff0bd'
  for (const y of [33, 54, 73, 490, 511, 930, 954]) ctx.fillRect(0, y, 256, 13)
  ctx.fillStyle = '#f5fdff'
  ctx.fillRect(0, 0, 256, 27)
  ctx.fillRect(0, 999, 256, 25)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'italic 900 58px sans-serif'
  ctx.rotate(-Math.PI / 2)
  for (const y of [64, 192]) {
    ctx.fillText('NIGHTFALL', -288, y)
    ctx.fillText('NIGHTFALL', -729, y)
  }
  return texture(ctx)
}
