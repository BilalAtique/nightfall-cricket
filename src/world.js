import * as T from 'three'
import { createGround } from './ground.js'
import { createPlayer } from './players.js'
import { current } from './match.js'

const V = T.Vector3,
  PI = Math.PI,
  clamp = (x) => Math.min(1, Math.max(0, x)),
  mix = (a, b, u) => a + (b - a) * u
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const tmp = new V()
function place(player, x, z, yaw, action, t, opts) {
  player.root.position.set(x, 0, z)
  player.root.rotation.y = yaw
  player.pose(action, t, opts)
  player.shadow.position.set(x, 0.022, z)
}
function texture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d'),
    gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  gradient.addColorStop(0, '#fff')
  gradient.addColorStop(0.38, '#ffffff99')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 96, 96)
  return new T.CanvasTexture(canvas)
}
function markers(scene) {
  const ball = new T.Mesh(
    new T.SphereGeometry(0.038, 16, 12),
    new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0x878991 }),
  )
  const seam = new T.Mesh(
    new T.TorusGeometry(0.037, 0.002, 4, 32),
    new T.MeshBasicMaterial({ color: 0x55909b }),
  )
  ball.add(seam)
  scene.add(ball)
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: texture(),
      color: 0xf1ffb2,
      opacity: 0.54,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  ball.add(halo)
  halo.scale.set(0.24, 0.24, 1)
  const ring = new T.Mesh(
    new T.RingGeometry(0.25, 0.285, 48),
    new T.MeshBasicMaterial({ color: 0xd5ff53, transparent: true, opacity: 0.94 }),
  )
  ring.rotation.x = -PI / 2
  scene.add(ring)
  const disc = new T.Mesh(
    new T.CircleGeometry(0.25, 48),
    new T.MeshBasicMaterial({ color: 0xd5ff53, transparent: true, opacity: 0.24 }),
  )
  ring.add(disc)
  const verts = new Float32Array(14 * 3),
    colors = new Float32Array(14 * 3)
  for (let i = 0; i < 14; i++)
    colors.set(
      [0.96, 1, 0.77].map((x) => x * (1 - i / 14) ** 2),
      3 * i,
    )
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(verts, 3))
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  const trail = new T.Line(
    g,
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  trail.frustumCulled = false
  scene.add(trail)
  return { ball, ring, trail, verts }
}
export class World {
  constructor(el, day = false) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    }))
    renderer.setClearColor(0x5180aa)
    el.replaceChildren(renderer.domElement)
    this.scene = new T.Scene()
    this.scene.fog = new T.FogExp2(0x9bb2cb, 0.003)
    this.camera = new T.PerspectiveCamera(40, 1, 0.045, 290)
    const hemi = new T.HemisphereLight(0xf3f7ff, 0xc2cbb7, 1.6)
    const key = (this.key = new T.DirectionalLight(0xfff4de, 1.9))
    key.position.set(25, 48, 20)
    const fill = new T.DirectionalLight(0xb3d6ff, 0.7)
    fill.position.set(-10, 15, -24)
    key.castShadow = true
    Object.assign(key.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 26, far: 94 })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.normalBias = 0.015
    key.shadow.bias = -0.00018
    renderer.shadowMap.type = T.PCFShadowMap
    this.scene.add(hemi, key, fill)
    this.hemi = hemi
    this.fill = fill
    this.lighting(day)
    Object.assign(this, markers(this.scene))
    this.shadowMat = new T.MeshBasicMaterial({
      map: texture(),
      transparent: true,
      color: 0x121925,
      opacity: 0.6,
      depthWrite: false,
    })
    this.shadowGeo = new T.PlaneGeometry(1, 1)
    this.ballShadow = this.shadow(0.22, 0.22)
    this.flight = new T.Line(
      new T.BufferGeometry().setFromPoints(Array.from({ length: 110 }, () => new V())),
      new T.LineBasicMaterial({ color: 0xe4ff60, transparent: true, opacity: 0.85 }),
    )
    this.flight.frustumCulled = false
    this.scene.add(this.flight)
    this.actors = []
    this.camPos = new V()
    this.look = new V()
    this.autoHeight = 720
    this.slow = 0
    this.resize()
  }
  lighting(day) {
    if (this.day === day) return
    this.day = day
    this.ground?.dispose()
    this.ground = createGround(this.scene, { day })
    this.hemi.color.setHex(day ? 0xe3f1ff : 0xf3f7ff)
    this.hemi.groundColor.setHex(day ? 0xbfc8a7 : 0xc2cbb7)
    this.hemi.intensity = day ? 1.55 : 1.6
    this.key.color.setHex(day ? 0xfff4da : 0xfff4de)
    this.key.intensity = day ? 2.55 : 1.9
    this.key.position.set(day ? -28 : 25, 48, day ? 22 : 20)
    this.fill.color.setHex(day ? 0xbadaff : 0xb3d6ff)
    this.fill.intensity = day ? 0.33 : 0.7
    this.fill.position.set(day ? 12 : -10, 15, -24)
    this.scene.fog.color.setHex(day ? 0xc9e2f3 : 0x9bb2cb)
    this.scene.fog.density = day ? 0.0022 : 0.003
  }
  resize() {
    const h = this.quality === 'low' ? 460 : this.quality === 'high' ? 1200 : this.autoHeight
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, h / innerHeight))
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }
  configure(p) {
    this.quality = p.graphics
    this.renderer.shadowMap.enabled = p.graphics !== 'low' && (p.graphics === 'high' || this.autoHeight > 570)
    this.resize()
  }
  adapt(dt) {
    if (this.quality !== 'auto' || dt > 0.22 || this.autoHeight <= 455) return
    this.slow = Math.max(0, this.slow + (dt > 0.038 ? 1 : -0.32))
    if (this.slow > 22) {
      this.autoHeight = Math.round(this.autoHeight * 0.75)
      this.slow = 0
      this.configure({ graphics: 'auto' })
    }
  }
  shadow(w, h) {
    const mesh = new T.Mesh(this.shadowGeo, this.shadowMat)
    mesh.rotation.x = -PI / 2
    mesh.scale.set(w, h, 1)
    this.scene.add(mesh)
    return mesh
  }
  player(index, role, team, n, detail = 'low') {
    const key = role + team.code + n
    const old = this.actors[index]
    if (old?.key === key) return old
    if (old) {
      this.scene.remove(old.root, old.shadow)
      old.root.traverse((x) => {
        if (!x.isMesh) return
        x.geometry.dispose()
        if (x.material.map) {
          x.material.map.dispose()
          x.material.dispose()
        }
      })
    }
    const skin = ['#b46f4b', '#915335', '#d49064', '#965334', '#cb8254', '#75422f'][n % 6]
    const p = createPlayer({
      role,
      detail,
      primary: team.primary,
      secondary: team.secondary,
      skin,
      team: team.city.toUpperCase(),
      name: team.players[n].toUpperCase(),
      number: [7, 18, 29, 40, 51, 62, 73, 84, 95, 11, 23][n],
    })
    p.root.traverse((x) => {
      if (x.isMesh) x.castShadow = detail === 'high'
    })
    p.key = key
    p.shadow = this.shadow(1.6, 1.15)
    this.actors[index] = p
    this.scene.add(p.root)
    return p
  }
  prepare(m) {
    const { battingTeam: bat, fieldTeam: field, bowler } = current(m)
    this.striker = this.player(0, 'batter', bat, m.i.striker, 'high')
    this.partner = this.player(1, 'batter', bat, m.i.partner)
    this.ump = this.player(2, 'umpire', field, 0)
    this.field = Array.from({ length: 11 }, (_, i) =>
      this.player(
        3 + i,
        i === 0 ? 'keeper' : i === 1 ? 'bowler' : 'fielder',
        field,
        i === 1 ? bowler : i === bowler ? 1 : i,
        i === 1 ? 'high' : 'low',
      ),
    )
    this.reset()
  }
  reset() {
    this.ground.resetWickets()
    this.broken = false
  }
  players(g, after, clock) {
    const { d, r, shot, time, field, batting, replay } = g
    const a = this.striker,
      b = this.partner
    const willRun = r?.throwTime != null && (r.runningRuns > 0 || r.wicket === 'Run out')
    if (willRun && after > 0.34) {
      const total = r.runningRuns + (r.wicket ? 1 : 0)
      const span = Math.max(0.2, r.duration - 0.34)
      const progress = clamp((after - 0.34) / Math.min(span, 2.86 * total)) * (total - (r.wicket ? 0.12 : 0))
      const f = 1 - Math.abs((progress % 2) - 1)
      const yaw = progress % 2 > 1 ? PI : 0
      const phase = progress * 6.7
      place(
        a,
        -0.32 - 0.85 * clamp((after - 0.34) * 3),
        9.3 - 18.6 * f,
        yaw,
        progress >= total ? 'idle' : 'run',
        phase,
      )
      place(
        b,
        1.85 - 0.62 * clamp((after - 0.34) * 3),
        -9.3 + 18.6 * f,
        PI - yaw,
        progress >= total ? 'idle' : 'run',
        phase + 0.38,
      )
    } else {
      const swing = shot && shot.timing != null
      const offset = (r || g.pending)?.hit ? 0 : shot?.timing || 0
      const t = 0.45 + (after - offset) / 0.63
      const windup = !swing && after > -0.28 && after < 0.16 && g.phase !== 'setup'
      const pose =
        r?.wicket && after > r.duration + 0.16 ? 'out' : windup || (swing && t > 0) ? 'shot' : 'stance'
      const swingTime = windup
        ? Math.min(0.22, clamp(0.45 + after / 0.63)) * (1 - smooth(after / 0.16))
        : clamp(t)
      place(a, -0.32, 9.3, 0, pose, pose === 'shot' ? swingTime : clock, {
        ...shot,
        contact: { x: d.contact.x + 0.32, y: d.contact.y, z: -0.65 },
      })
      place(b, 1.85, -9.48, PI + 0.16, 'idle', clock)
    }
    const signal = g.phase === 'result' ? this.signal(g) : null
    if (signal === 'salute') place(a, -0.32, 9.3, -0.96, signal, clamp((after - r.duration - 0.22) * 0.71))
    place(
      this.ump,
      0,
      -11.7,
      PI,
      signal && signal !== 'salute' ? signal : 'idle',
      signal ? clamp((after - r.duration - 0.22) * 0.71) : clock,
    )
    const landing = r && after > 0 ? r.at(r.fieldTime) : null
    this.field.forEach((player, j) => {
      let { x, z } = field[j]
      const bowler = j === 1,
        keeper = j === 0
      player.root.visible = player.shadow.visible = !(
        keeper &&
        batting &&
        !replay &&
        (after < 0.33 || !r?.hit)
      )
      if (bowler && time < 0.4) {
        if (g.phase === 'setup') {
          place(player, 0.8, -8.95 + time * 5.2, PI, 'idle', clock)
          return
        }
        const progress = 0.72 + time / 0.81
        const step = clamp(time / 0.4)
        const shift = time < 0 ? time * 5.2 : step * 2.35
        place(
          player,
          0.8 + step * 0.55,
          -8.95 + shift,
          PI,
          progress < 0 || time > 0.227 ? 'run' : 'bowl',
          progress < 0 || time > 0.227 ? time * 2.36 : progress,
          { runPhase: time * 2.36 },
        )
        return
      }
      let yaw = Math.atan2(x, z - 9),
        action = 'ready',
        t = clock + j * 0.3,
        opts = {}
      if (r && after > 0) {
        const take = r.fielderIndex === j && r.fieldPoint
        const dest = take || landing
        const dx = dest.x - x,
          dz = dest.z - z,
          len = Math.hypot(dx, dz) || 0.01
        const delay = keeper ? 0.02 : Math.min(0.26, r.fieldTime * 0.3)
        const moving = Math.max(0, after - delay)
        const stretch = take ? Math.max(0, len - 0.65) : Math.min(len * 0.36, Math.max(0, (31 - len) * 0.5))
        const dist = take
          ? stretch * clamp(moving / Math.max(0.01, r.fieldTime - delay))
          : Math.min(stretch, 5.2 * moving)
        x += (dist * dx) / len
        z += (dist * dz) / len
        if (dist > 0 && dist < stretch) {
          yaw = Math.atan2(-dx, -dz)
          action = 'run'
          t = moving * 2.65
        }
        if (take && after > r.fieldTime - 0.24) {
          yaw = Math.atan2(-dx, -dz)
          action = 'catch'
          t = clamp((after - r.fieldTime + 0.24) / 0.4)
          opts = { height: take.y - 0.45 }
          if (r.throwTime && after > r.fieldTime + 0.04) {
            action = 'throw'
            yaw = Math.atan2(x, z - 10 * r.throwEnd)
            t = clamp(((after - r.fieldTime - 0.04) / (r.throwTime - r.fieldTime - 0.04)) * 0.61)
          }
        }
        if (r.wicket && after > r.duration + 0.09) {
          action = 'celebrate'
          t = clamp((after - r.duration - 0.09) * 1.5)
        }
      }
      place(player, x, z, yaw, action, t, opts)
    })
  }
  signal(g) {
    const r = g.r
    if (g.milestone) return 'salute'
    if (r.wicket && r.wicket !== 'Bowled') return 'dismiss'
    if (r.extra) return { Wide: 'wide', 'No ball': 'noBall', 'Leg bye': 'legBye' }[r.extra]
    return r.boundary?.toLowerCase()
  }
  view(g, u, pos, dt) {
    const { batting, replay, r } = g
    const high = g.prefs.camera === 'wide'
    let fov = batting ? (high ? 38 : 41) : 32
    const from = this.camPos,
      to = this.look
    if (batting) {
      from.set(0.48, high ? 4.2 : 2.49, high ? 19 : 16.3)
      to.set(0.05, high ? 0.5 : 0.9, 0)
    } else {
      const runup = smooth((g.time + 1.42) / 1.46)
      from.set(mix(2.4, -1.1, runup), mix(3.4, 4.05, runup), mix(-25.4, -19.8, runup))
      to.set(0.15, 0.93, 4.6)
      fov = mix(36, 32, runup)
    }
    if (replay) {
      const q = clamp((g.time + 0.26) / 1.2)
      from.set(4.8 - q * 0.77, 1.37, 6.3 + q * 2.5)
      to.set(0, 0.79, 8.62)
      fov = 35
      if (g.angle === 'end') {
        from.set(0.12, 2.74, -14.5)
        to.set(0, 1.12, 8.8)
        fov = 14.5
      }
      if (g.angle === 'aerial') {
        from.set(0, 21, 3)
        to.set(0, 0, 2)
        fov = 66
      }
    }
    if ((r?.hit || r?.pad) && u > 0.135) {
      const f = smooth((u - 0.135) / (replay ? 0.81 : 0.49))
      const dx = Math.sin(r.aim),
        dz = -Math.cos(r.aim)
      const dist = Math.hypot(pos.x, pos.z - 8.65)
      const side = replay ? -1 : 1
      const travel = dist * 0.64
      const scale = clamp(dist / 30)
      const lift = clamp(pos.y / 12)
      const offset = (replay ? 18 : 9) * side
      from.lerp(
        tmp.set(
          dx * (travel - 6) - dz * offset,
          4 + scale * 7 + lift * 6,
          8.65 + dz * (travel - 6) + dx * offset,
        ),
        f,
      )
      to.lerp(tmp.set(pos.x, Math.max(pos.y * 0.8, 0.9), pos.z), f)
      fov = mix(fov, 33 + lift * 7, f)
    }
    if (replay && g.angle === 'aerial' && u > 0) {
      const x = pos.x,
        z = pos.z
      const f = smooth(u / 0.64)
      const focus = mix(2, z * 0.74, f)
      from.set(x * 0.74 * f, 21 + smooth(u * 0.56) * 28, focus + 1)
      to.set(x * 0.74 * f, 0, focus)
      fov = 66
    }
    const cam = this.camera
    const signal = g.phase === 'result' && this.signal(g)
    if (signal) {
      const pan = smooth((u - r.duration - 0.25) / 2)
      if (signal === 'salute') {
        from.set(3 + pan * 0.45, 1.42, 6.5 + pan * 0.45)
        to.set(0.39, 1.28, 9.4)
      } else {
        from.set(-1.43 + pan * 0.78, 1.22, -7.72 - pan * 0.28)
        to.set(0.44, 1.08, -11.7)
      }
      fov = 39
    }
    if (!signal && g.angle !== 'aerial' && u > 0.15 && (r?.hit || r?.pad) && dt > 0) {
      const factor = 1 - Math.exp(-dt * 10)
      cam.position.lerp(from, factor)
    } else cam.position.copy(from)
    cam.lookAt(to)
    cam.fov = fov
    cam.updateProjectionMatrix()
  }
  render(g, dt, clock) {
    const { d, r, time, batting, replay } = g
    const u = time - d.contactTime
    this.players(g, u, clock)
    const sightline = replay && g.angle === 'end' && u < 0.6
    this.ump.root.visible = this.ump.shadow.visible = !sightline
    this.partner.root.visible = this.partner.shadow.visible = true
    // Keep the broadcast close-up clear even on a return catch or a custom field.
    const closeUp = g.phase === 'result' && this.signal(g)
    if (closeUp) {
      const focus = closeUp === 'salute' ? this.striker : this.ump
      for (const p of [this.partner, ...this.field]) {
        if (p.root.position.distanceTo(focus.root.position) < 5) {
          p.root.visible = p.shadow.visible = false
        }
      }
    } else if (sightline) {
      this.field[1].root.visible = this.field[1].shadow.visible = false
    }
    const { ball, ballShadow, ring, trail } = this
    const at = (t) => (r && t >= d.contactTime ? r.at(t - d.contactTime) : d.at(t))
    if (time < 0) this.field[1].hand.getWorldPosition(ball.position)
    else ball.position.copy(at(time))
    const pos = ball.position
    this.view(g, u, pos, dt)
    ball.visible =
      !(g.phase === 'result' && this.signal(g)) &&
      !(r?.fielderIndex >= 0 && !r.throwTime && u > r.fieldTime + 0.03)
    ball.rotation.set(time * 22, time * 7, 0.52)
    ball.scale.setScalar(Math.max(1, pos.distanceTo(this.camera.position) * 0.097))
    ballShadow.visible = ball.visible && pos.y < 7
    ballShadow.position.set(pos.x, 0.028, pos.z)
    const size = 0.16 + Math.min(pos.y, 3) * 0.08
    ballShadow.scale.set(size, size, 1)
    ring.visible = !replay && time < d.bounceTime && (!batting || g.prefs.guide === 'on')
    ring.position.set(d.bounce.x, 0.025, d.bounce.z)
    ring.scale.setScalar(1 + 0.08 * Math.sin(clock * 7))
    trail.visible = time > 0 && ball.visible && (!r || u < r.duration)
    if (trail.visible) {
      for (let i = 0; i < 14; i++) {
        const p = at(Math.max(0, time - i * (u > 0 ? 0.007 : 0.0038)))
        this.verts.set([p.x, p.y, p.z], i * 3)
      }
      trail.geometry.attributes.position.needsUpdate = true
    }
    this.flight.visible = replay && g.angle !== 'side'
    if (this.flight.visible) {
      const path = this.flight.geometry.attributes.position
      const duration = Math.min(time, d.contactTime + r.fieldTime)
      for (let j = 0; j < path.count; j++) {
        const p = at((duration * j) / (path.count - 1))
        path.setXYZ(j, p.x, p.y, p.z)
      }
      path.needsUpdate = true
    }
    if (!this.broken && r?.wicket && u >= r.duration && (r.wicket === 'Bowled' || r.wicket === 'Run out')) {
      this.ground.breakWicket(r.throwEnd || 1)
      this.broken = true
    }
    this.ground.update(clock)
    this.renderer.render(this.scene, this.camera)
  }
}
