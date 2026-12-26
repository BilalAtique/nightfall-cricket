import { createBatPath } from './bat-path.js'
import { battingPose } from './batting.js'
import { cameraFor } from './cameras.js'
import { scatter, createBall, fieldShadows } from './effects.js'
import * as T from 'three'
import { createGround } from './ground.js'
import { stance, bats } from './lineup.js'
import { createPlayer, walkInOffset, walkOffOffset } from './players.js'
import { current } from './match.js'

const V = T.Vector3,
  PI = Math.PI,
  clamp = (x) => Math.min(1, Math.max(0, x)),
  mix = (a, b, u) => a + (b - a) * u
const spinAxis = new V()
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

function place(player, x, z, yaw, action, t, opts) {
  player.root.position.set(x, 0, z)
  player.root.rotation.y = yaw
  player.pose(action, t, opts)
  player.shadow.position.set(x, 0.022, z)
}
// The field coordinate on a miss is the take, not the keeper's feet.
// Read the line before contact from the delivery alone. A replay already
// knows the result here, but the live keeper must show the very same pose.
function keeperSet(player, g, after) {
  const { d, field } = g
  const scale = player.root.scale.y
  const load = smooth((after + 0.19) / 0.19)
  return {
    x: field[0].x + 0.18 * load * d.contact.x,
    z: field[0].z + 0.63 * scale - (d.advance ? 0.63 : 0),
    pose: { action: 'catch', t: 0.17 * load, opts: { height: d.contact.y / scale - 0.45 } },
  }
}

function keep(player, g, after) {
  const { r, field } = g
  const set = keeperSet(player, g, after)
  if (!r || after <= 0) {
    place(player, set.x, set.z, 0, set.pose.action, set.pose.t, set.pose.opts)
    return
  }
  const scale = player.root.scale.y
  const take = r.fieldPoint
  const progress = clamp(after / r.fieldTime)
  const reach = smooth(progress)
  const sweep = r.stumping && after > r.fieldTime
  const glove = sweep ? r.at(after) : take
  // Shift across with the delivery, then let the shoulders and gloves
  // finish the reach. A wide take is a lateral lunge, not a dive upfield.
  const side = Math.tanh((glove.x - field[0].x) / 0.61)
  const x = mix(set.x, glove.x - 0.302 * side * scale, reach)
  const z = mix(set.z, glove.z + 0.63 * scale, reach)
  const give = clamp((after - r.duration) / 0.22)
  const shuffle = {
    x: (take.x - set.x) / scale - 0.302 * side,
    z: (take.z - set.z) / scale + 0.63,
    progress,
  }
  if (sweep) {
    // The charge needs a second step forward to break the wicket.
    const bails = r.at(r.duration)
    shuffle.x = (bails.x - take.x) / scale - 0.302 * (Math.tanh(bails.x / 0.61) - Math.tanh(take.x / 0.61))
    shuffle.z = (bails.z - take.z) / scale
    shuffle.progress = clamp((after - r.fieldTime) / (r.duration - r.fieldTime))
  }
  const pose = {
    action: 'catch',
    t: 0.17 + 0.43 * progress + 0.4 * give,
    opts: {
      height: mix(set.pose.opts.height, glove.y / scale - 0.45, reach),
      side: side * reach,
      shuffle,
    },
  }
  const celebrate = r.wicket && after > r.duration + 0.09
  const rise = smooth((after - r.duration - 0.09) / 0.24)
  if (celebrate) {
    place(player, x, z, 0, 'celebrate', clamp((after - r.duration - 0.09) * 1.5), { from: pose, blend: rise })
  } else {
    place(player, x, z, 0, pose.action, pose.t, pose.opts)
  }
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
  const ball = createBall()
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
  return { ball, ring, trail, verts, halo }
}
export class World {
  constructor(el, day = false, venue, pitch) {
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
    this.lighting(day, venue, pitch)
    Object.assign(this, markers(this.scene))
    this.scatter = scatter(this.scene)
    this.batPath = createBatPath(this.scene)
    this.shadowMat = new T.MeshBasicMaterial({
      map: texture(),
      transparent: true,
      color: 0x121925,
      opacity: 0.6,
      depthWrite: false,
    })
    this.fieldShadows = fieldShadows(this.scene, this.shadowMat.map)
    this.shadowGeo = new T.PlaneGeometry(1, 1)
    this.ballShadow = this.shadow(0.22, 0.22)
    this.flight = new T.Line(
      new T.BufferGeometry().setFromPoints(Array.from({ length: 110 }, () => new V())),
      new T.LineBasicMaterial({ color: 0xe4ff60, transparent: true, opacity: 0.85 }),
    )
    this.flight.frustumCulled = false
    this.scene.add(this.flight)
    this.actors = []
    this.frustum = new T.Frustum()
    this.bounds = new T.Sphere(new V(), 3.18)
    this.mat = new T.Matrix4()
    this.camPos = new V()
    this.look = new V()
    this.autoHeight = 720
    this.slow = 0
    this.resize()
  }
  lighting(day, venue = 'crescent', pitch = 'balanced') {
    if (this.day === day && this.venue === venue && this.pitch === pitch) return
    this.venue = venue
    this.pitch = pitch
    this.day = day
    this.ground?.dispose()
    this.ground = createGround(this.scene, { day, venue, pitch })
    this.hemi.color.setHex(day ? 0xe3f1ff : 0xf3f7ff)
    this.hemi.groundColor.setHex(day ? 0xbfc8a7 : 0xc2cbb7)
    this.hemi.intensity = day ? 1.55 : 1.6
    this.key.color.setHex(day ? 0xfff4da : 0xfff4de)
    this.key.intensity = day ? 2.55 : 1.9
    this.key.position.set(day ? -28 : 25, 48, day ? 22 : 20)
    this.fill.color.setHex(day ? 0xbadaff : 0xb3d6ff)
    this.fill.intensity = day ? 0.33 : 0.7
    this.fill.position.set(day ? 12 : -10, 15, -24)
    if (!day && venue === 'harbour') {
      this.fill.color.setHex(0xffbe85)
      this.fill.position.set(-6, 7, -28)
      this.fill.intensity = 1.06
      this.hemi.groundColor.setHex(0xc2b7b2)
    }
    this.scene.fog.color.setHex(day ? 0xc9e2f3 : 0x9bb2cb)
    this.scene.fog.density = day ? 0.0022 : 0.003
  }
  resize(stillTime = null) {
    this.stillTime = stillTime
    const h =
      stillTime !== null
        ? 960
        : this.quality === 'low'
          ? 460
          : this.quality === 'high'
            ? 1200
            : this.autoHeight
    this.canRefine = h < Math.min(960, innerHeight * devicePixelRatio)
    this.renderer.setDrawingBufferSize(innerWidth, innerHeight, Math.min(devicePixelRatio, h / innerHeight))
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }
  configure(p) {
    this.quality = p.graphics
    this.renderer.shadowMap.enabled = p.graphics !== 'low' && (p.graphics === 'high' || this.autoHeight > 570)
    this.resize()
    this.batPath.prepare()
  }
  refine(g, clock, now) {
    // Resolve a stopped Bat cam at phone resolution once the thumb
    // settles. Keep live play and moving replays on the normal budget.
    if (!this.canRefine || !g.technique || !g.frozen || now - this.lastReview < 160) return
    this.resize(g.time)
    this.render(g, 0, clock)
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
  player(index, role, team, n, detail = 'low', hand = 1) {
    const key = role + team.code + n + '/' + hand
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
      hand,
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
    if (role !== 'bowler' && role !== 'umpire') {
      p.root.scale.setScalar(1 + 0.039 * Math.sin(n * 20.3 + team.code.charCodeAt(0)))
    }
    p.root.scale.x *= hand
    p.head = p.root.getObjectByName('head')
    p.detailed = detail === 'high'
    p.key = key
    p.shadow = this.shadow(1.6, 1.15)
    this.actors[index] = p
    this.scene.add(p.root)
    return p
  }
  prepare(m, recordedBowler) {
    this.ground.updateWear(m)
    const { battingTeam: bat, fieldTeam: field, bowler } = current(m)
    this.striker = this.player(0, 'batter', bat, m.i.striker, 'high', stance(m))
    this.partner = this.player(1, 'batter', bat, m.i.partner, 'low', bats(m.i.team, m.i.partner))
    this.ump = this.player(2, 'umpire', field, 0, 'high')
    this.field = Array.from({ length: 11 }, (_, i) =>
      this.player(
        3 + i,
        i === 0 ? 'keeper' : i === 1 ? 'bowler' : 'fielder',
        field,
        i === 1 ? (recordedBowler ?? bowler) : i === (recordedBowler ?? bowler) ? 1 : i,
        i < 2 ? 'high' : 'low',
      ),
    )
    this.reset()
  }
  reset() {
    this.ground.resetWickets()
    this.broken = false
  }
  players(g, after, clock) {
    const { d, r, time, field, batting, replay } = g
    const a = this.striker,
      b = this.partner
    const hand = g.d.hand ?? 1
    const guard = -0.32 * hand
    const willRun = r?.runProgress && (r.runningRuns > 0 || r.wicket === 'Run out')
    if (willRun && after > r.runStart) {
      const count = r.runningRuns + Number(r.wicket === 'Run out')
      const progress = r.runProgress(after)
      const leg = Math.min(Math.floor(progress), count - 1)
      const f = progress - leg
      const direction = leg % 2 ? -1 : 1
      const depart = r.runStarts[leg]
      const leave = leg === 0 ? 0 : 1 - smooth((after - depart) / 0.53)
      const yaw = leg * PI - PI * leave
      const phase = progress * 6.28
      const reach = smooth((f - 0.868) / 0.132)
      const start = smooth((after - r.runStart) / 0.45)
      const blend = smooth((after - r.runStart) / 0.21)
      const stopped = progress >= count
      // A second call can come after the runner has started slowing down.
      // Preserve the exact pose at the call and finish turning from there.
      const arrival = r.runTimes[leg - 1]
      const coast = stopped
        ? smooth((after - r.runTimes[leg]) / 0.37)
        : leg
          ? smooth((Math.min(after, depart) - arrival) / 0.37) * leave
          : 0
      const pickup = leg ? 1 - smooth((after - arrival) / 0.37) : 0
      const groundBat = reach * (1 - coast) + pickup
      for (const [player, side] of [
        [a, 1],
        [b, -1],
      ]) {
        const span = 8.84 - 1.3 * player.root.scale.z
        const z = side * direction * (span * (1 - 2 * f) + (stopped ? -1 : 1) * coast * 1.9)
        const origin = side === 1 ? 9.3 - (d.advance || 0) : -9.48
        const lane = side === 1 ? -1.56 : 1.62
        const position = z + (origin - side * span) * (1 - start)
        const stride = phase + (side === 1 ? 0 : 0.38)
        const from =
          blend === 1
            ? null
            : side === 1
              ? battingPose(g, r.runStart, a.root.scale, clock)
              : { action: 'idle', t: clock }
        place(
          player,
          mix(side === 1 ? guard : 1.85, lane, start),
          position,
          (side === 1 ? 0 : PI + 0.16 * (1 - blend)) + yaw + coast * 1.91,
          coast ? 'idle' : 'run',
          coast ? clock : stride,
          coast
            ? { from: coast < 1 ? { action: 'run', t: stride, opts: { groundBat } } : null, blend: coast }
            : { groundBat, from, blend },
        )
      }
    } else {
      if (g.phase === 'intro' && g.intro >= 2.28) {
        const progress = clamp((g.intro - 2.28) / 3.2)
        const offset = walkInOffset(progress)
        place(a, guard + a.root.scale.x * offset.x, 9.3 + a.root.scale.z * offset.z, 0, 'walkIn', progress)
      } else {
        const { z, action, t, opts } = battingPose(g, after, a.root.scale, clock)
        if (action === 'out') {
          const walkOff = clamp((after - r.duration - 0.69) / 1.56)
          const offset = walkOffOffset(walkOff)
          place(a, guard + a.root.scale.x * offset.x, z + a.root.scale.z * offset.z, 0, action, t, {
            ...opts,
            walkOff,
          })
        } else place(a, guard, z, 0, action, t, opts)
      }
      place(b, 1.85, -9.48, PI + 0.16, 'idle', clock)
    }
    const signal = g.phase === 'result' ? this.signal(g) : null
    if (signal === 'salute')
      place(a, guard, 9.3, -0.96 * hand, signal, clamp((after - r.duration - 0.22) * 0.71))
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
        g.prefs.camera !== 'tv' &&
        !replay &&
        (r?.stumping ? after < 0.105 : after < 0.22 || !(r?.hit || r?.pad || r?.passedKeeper))
      )
      if (
        keeper &&
        (!r ||
          after <= 0 ||
          (r.fielderIndex === 0 && !r.throwTime && r.fieldPoint && (r.stumping || r.fieldTime < 0.6)))
      ) {
        keep(player, g, after)
        return
      }
      if (bowler && time < 0.4) {
        const spin = d.style === 'spin'
        const pace = spin ? 2.55 : 5.2
        if (g.phase === 'setup' || g.phase === 'intro') {
          place(player, 0.8, -8.95 + time * pace, PI, 'idle', clock)
          return
        }
        const progress = 0.72 + time / 0.81
        const step = clamp(time / 0.4)
        const shift = time < 0 ? time * pace : step * 2.35
        const runPhase = time * 2.36
        if (progress >= 1) {
          const brace = smooth((time - 0.227) / 0.173)
          place(
            player,
            0.8 + step * 0.55,
            -8.95 + shift,
            mix(PI, Math.atan2(x, z - 9), brace),
            'ready',
            clock + 0.3,
            { from: { action: 'run', t: runPhase }, blend: brace },
          )
        } else if (progress < 0) {
          const start = smooth((time + 1.42) / 0.2)
          place(player, 0.8, -8.95 + shift, PI, 'run', runPhase, {
            spin,
            from: start < 1 ? { action: 'idle', t: clock } : null,
            blend: start,
          })
        } else {
          const opts = { runPhase, spin }
          if (Math.abs(time) < 0.024) {
            // Convert the launch velocity into the moving bowler's space.
            const next = d.at(0.001)
            const k = time * 1000
            opts.tangent = new V(
              0.25 + step * 0.55 - k * (next.x - d.release.x),
              d.release.y + k * (next.y - d.release.y),
              -0.25 + shift - k * (next.z - d.release.z),
            )
          }
          place(player, 0.8 + step * 0.55, -8.95 + shift, PI, 'bowl', progress, opts)
        }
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
        const stretch = take
          ? len - 0.63 * player.root.scale.z
          : Math.min(len * 0.36, Math.max(0, (31 - len) * 0.5))
        let dist = take
          ? (stretch * (moving < 0.98 ? moving ** 2 / 1.96 : moving - 0.49)) /
            Math.max(
              0.00001,
              r.fieldTime - delay < 0.98 ? (r.fieldTime - delay) ** 2 / 1.96 : r.fieldTime - delay - 0.49,
            )
          : Math.min(stretch, 5.2 * moving)
        if (take && after >= r.fieldTime) dist = stretch
        x += (dist * dx) / len
        z += (dist * dz) / len
        // A short backing-up step does not need a full sprint and turn.
        const shuffle = keeper && !take && stretch < 1.2
        if (!shuffle && dist > 0 && dist < stretch) {
          yaw = Math.atan2(-dx, -dz)
          action = 'run'
          t = moving * 2.65
        }
        if (keeper && !shuffle && !take && dist === stretch && r.receiverIndex !== j) {
          const settle = smooth((moving - stretch / 5.2) / 0.26)
          if (settle < 1) {
            yaw = mix(Math.atan2(-dx, -dz), yaw, settle)
            opts = { from: { action: 'run', t: moving * 2.65 }, blend: settle }
          }
        }
        if (take && after > r.fieldTime - 0.24) {
          yaw = Math.atan2(-dx, -dz)
          action = 'catch'
          t = clamp((after - r.fieldTime + 0.24) / 0.4)
          opts = {
            height: take.y / player.root.scale.y - 0.45,
            throwHeight: (r.throwHeight ?? 1.74) / player.root.scale.y,
            fieldAction: r.fieldAction,
          }
          if (stretch > 0 && after < r.fieldTime - 0.11 && r.fieldTime > delay + 0.24) {
            opts.from = { action: 'run', t: moving * 2.65 }
            opts.blend = smooth((after - r.fieldTime + 0.24) / 0.13)
          }
          if (r.throwTime && after > r.fieldTime) {
            const a = smooth((after - r.fieldTime) / (r.throwTime - r.fieldTime))
            const angle = Math.atan2(take.x, take.z - 10 * r.throwEnd)
            const s = player.root.scale.x
            x = mix(x, take.x - s * (0.2 * Math.cos(angle) - 0.57 * Math.sin(angle)), a)
            z = mix(z, take.z + s * (0.2 * Math.sin(angle) + 0.57 * Math.cos(angle)), a)
          }
          if (r.throwTime && after > r.fieldTime + 0.04) {
            action = 'throw'
            yaw = Math.atan2(x, z - 10 * r.throwEnd)
            t =
              after > r.throwTime
                ? 0.61 + 0.39 * smooth((after - r.throwTime) / 0.39)
                : 0.61 * clamp((after - r.fieldTime - 0.04) / (r.throwTime - r.fieldTime - 0.04))
          }
        }
        if (r.receiverIndex === j && r.throwTime != null) {
          const over = r.collectPoint
          const distance = Math.hypot(field[j].x, field[j].z - over.z)
          const progress = clamp(
            (after - 0.15) / Math.min(Math.max(0.1, r.collectTime - 0.39), 0.26 + distance / 5.4),
          )
          const facing = Math.atan2(over.x - landing.x, over.z - landing.z)
          const reach = 0.63 * player.root.scale.z
          // Carry the ball across to the stumps in the same two hands
          // that receive the throw. Stay extended until the bails break.
          const glove = after > r.collectTime ? r.at(after) : over
          x = mix(field[j].x, glove.x + reach * Math.sin(facing), progress)
          z = mix(field[j].z, glove.z + reach * Math.cos(facing), progress)
          const runYaw = Math.atan2(field[j].x, field[j].z - over.z)
          const plant = smooth((progress - 0.77) / 0.23)
          yaw = runYaw + Math.atan2(Math.sin(facing - runYaw), Math.cos(facing - runYaw)) * plant
          action = 'catch'
          t = 0.6 * clamp((after - r.collectTime + 0.27) / 0.27)
          // The receiving foot stays planted as the gloves sweep across
          // to the wicket. Convert the transfer into the receiver's frame.
          const dx = (over.x - glove.x) / player.root.scale.x
          opts = {
            height: glove.y / player.root.scale.y - 0.45,
            plantX: dx * Math.cos(facing),
            plantZ: dx * Math.sin(facing),
          }
          if (plant === 0) {
            action = 'run'
            t = after * 2.6
          } else if (plant < 1) {
            opts.from = { action: 'run', t: after * 2.6 }
            opts.blend = plant
          }
        }
        if (bowler && action === 'run') {
          // Watch contact before breaking for a return or backing up.
          const start = r.receiverIndex === j ? 0.05 : delay
          const react = smooth((after - start) / 0.14)
          const ready = Math.atan2(field[j].x, field[j].z - 9)
          yaw = ready + Math.atan2(Math.sin(yaw - ready), Math.cos(yaw - ready)) * react
          if (react < 1) opts = { from: { action: 'ready', t: clock + 0.3 }, blend: react }
        }
        if (action === 'throw' && after > r.throwTime + 0.53) action = 'idle'
        const appeal = Math.max(keeper ? 0.21 : 0, r.duration + 0.09)
        if (r.wicket && after > appeal) {
          const elapsed = after - appeal
          opts = elapsed < 0.22 ? { from: { action, t, opts }, blend: smooth(elapsed / 0.22) } : {}
          action = 'celebrate'
          t = clamp(elapsed * 1.5)
        }
      }
      if (keeper && after < 0.21) {
        const set = keeperSet(player, g, 0)
        const blend = smooth((after - 0.035) / 0.175)
        x = mix(set.x, x, blend)
        z = mix(set.z, z, blend)
        yaw *= blend
        opts = { ...opts, from: set.pose, blend }
      }
      place(player, x, z, yaw, action, t, opts)
    })
  }
  signal(g) {
    const r = g.r
    if (g.milestone) return 'salute'
    if (r.wicket && r.wicket !== 'Bowled') return 'dismiss'
    if (r.extra) return { Bye: 'bye', Wide: 'wide', 'No ball': 'noBall', 'Leg bye': 'legBye' }[r.extra]
    return r.boundary?.toLowerCase()
  }
  view(g, u, pos) {
    const cam = this.camera
    cam.fov = cameraFor(
      g,
      u,
      pos,
      g.phase === 'result' && this.signal(g),
      this.camPos,
      this.look,
      this.striker.head,
      this.striker.batTip.parent,
    )
    cam.position.copy(this.camPos)
    cam.lookAt(this.look)
    cam.updateProjectionMatrix()
  }
  render(g, _dt, clock) {
    const review = g.technique && g.frozen
    if (review) this.lastReview = performance.now()
    if (this.stillTime !== null && (!review || g.time !== this.stillTime)) this.resize()
    if (g.replay) clock = g.time + 2
    const { d, r, time, batting, replay } = g
    const u = time - d.contactTime
    this.batPath(g, this.striker, u)
    this.players(g, u, clock)
    const helmet = batting && !replay && g.phase !== 'intro' && g.prefs.camera === 'helmet' && u < 0.105
    this.striker.head.visible = !helmet
    const sightline = replay && g.angle === 'end' && u < 0.6 && !g.check
    this.ump.root.visible = this.ump.shadow.visible = !sightline
    this.partner.root.visible = this.partner.shadow.visible = true
    this.striker.root.visible = this.striker.shadow.visible = true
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
    if ((g.phase === 'intro' && g.intro >= 2.28) || (g.technique && g.angle === 'behind'))
      for (const i of [0, 2]) this.field[i].root.visible = this.field[i].shadow.visible = false
    const { ball, ballShadow, ring, trail } = this
    const at = (t) => (r && t >= d.contactTime ? r.at(t - d.contactTime) : d.at(t))
    if (time < 0) this.field[1].hand.getWorldPosition(ball.position)
    else if (r?.fielderIndex === 0 && !r.throwTime && u > r.fieldTime)
      this.field[0].hand.getWorldPosition(ball.position)
    else if (r?.throwTime && u > r.fieldTime && u < r.throwTime)
      this.field[r.fielderIndex].hand.getWorldPosition(ball.position)
    else ball.position.copy(at(time))
    if (r?.wicket === 'Bowled' && u > r.duration) {
      const elapsed = Math.min(u - r.duration, 1.45)
      const edge = Math.sign(ball.position.x || d.line || 1)
      ball.position.x += edge * 1.45 * (1 - Math.exp(-2.18 * elapsed))
      ball.position.z += 1.86 * (1 - Math.exp(-1.94 * elapsed))
      ball.position.y = Math.max(0.037, ball.position.y + elapsed * (0.66 - 4.905 * elapsed))
    }
    const pos = ball.position
    this.view(g, u, pos)
    this.scatter(d, d.bounceTime <= d.contactTime ? time : -1)
    ball.visible =
      !(g.phase === 'result' && (this.signal(g) || r?.throwTime)) &&
      !(r?.fielderIndex > 0 && !r.throwTime && u > r.fieldTime + 0.03) &&
      !(r?.fielderIndex === 0 && !r.throwTime && r.wicket && u > r.duration + 0.09)
    const rev = d.style === 'spin' ? 2 * Math.PI * 23 : 2 * Math.PI * 12
    ball.setWear(d.wear)
    const bowlingHand = this.field[1].hand
    if (time < 0) bowlingHand.getWorldQuaternion(ball.quaternion)
    else {
      // No spin inside the fingers. Stop accumulating revolutions on a
      // take, then resume when the return throw actually leaves the hand.
      const held = r && r.fielderIndex >= 0 ? Math.max(0, Math.min(u, r.throwTime ?? u) - r.fieldTime) : 0
      const transfer = r?.collectTime == null ? 0 : Math.max(0, u - r.collectTime)
      const turns = (time - Math.max(0, u) * 0.44 - (held + transfer) * 0.56) * rev
      spinAxis.set(1, d.style === 'spin' ? d.direction * 0.82 : 0, 0).normalize()
      ball.quaternion.setFromAxisAngle(spinAxis, turns)
      ball.quaternion.multiply(bowlingHand.release[Number(d.style === 'spin')])
    }
    const magnification = Math.tan((this.camera.fov * PI) / 360)
    const minimum = g.replay ? 0.178 : 0.244
    const distance = pos.distanceTo(this.camera.position)
    ball.scale.setScalar(Math.max(1, distance * magnification * minimum))
    this.halo.material.opacity = g.technique ? 0 : g.replay ? 0.16 : time < 0 ? 0.12 : 0.47
    // Keep the flight guide at distance. At eye level its additive glow
    // can wash out the seam and the face of the bat at contact.
    const guide = helmet ? smooth((distance - 0.8) / 1.9) : 1
    this.halo.material.opacity *= guide
    trail.material.opacity = 0.32 + 0.68 * guide
    ballShadow.visible = ball.visible && pos.y < 7
    ballShadow.position.set(pos.x, 0.028, pos.z)
    const size = 0.16 + Math.min(pos.y, 3) * 0.08
    ballShadow.scale.set(size, size, 1)
    ring.visible =
      g.phase !== 'intro' &&
      !replay &&
      d.bounceTime <= d.contactTime &&
      time < d.bounceTime &&
      (!batting || g.prefs.guide === 'on')
    ring.position.set(d.bounce.x, 0.025, d.bounce.z)
    ring.scale.setScalar(1 + 0.08 * Math.sin(clock * 7))
    trail.visible = (!replay || g.angle === 'aerial') && time > 0 && ball.visible && (!r || u < r.duration)
    if (trail.visible) {
      const spacing = mix(0.0038, 0.007, smooth(u / 0.056))
      for (let i = 0; i < 14; i++) {
        const p = at(Math.max(0, time - i * spacing))
        this.verts.set([p.x, p.y, p.z], i * 3)
      }
      trail.geometry.attributes.position.needsUpdate = true
    }
    this.flight.visible = replay && ['aerial', 'end'].includes(g.angle)
    if (this.flight.visible) {
      const path = this.flight.geometry.attributes.position
      const duration = Math.min(time, d.contactTime + r.fieldTime)
      for (let j = 0; j < path.count; j++) {
        const p = at((duration * j) / (path.count - 1))
        path.setXYZ(j, p.x, p.y, p.z)
      }
      path.needsUpdate = true
    }
    const runChance = r?.attempts > 0 && r.throwTime != null && r.runMargin != null && r.runMargin < 0.45
    if (
      !this.broken &&
      r &&
      u + 1e-7 >= r.duration &&
      (r.wicket === 'Bowled' || r.wicket === 'Run out' || r.stumping || runChance)
    ) {
      this.ground.breakWicket(r.throwEnd || 1, r.at(r.duration).x, !!r.throwTime || !!r.stumping)
      this.broken = true
    }
    this.ground.update(clock, this.broken ? Math.max(0, u - r.duration) : undefined)
    // A player outside the view can still cast a visible shadow. Cull only
    // after allowing for a stretched dive and the longest projected shadow.
    this.camera.updateMatrixWorld()
    this.mat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.mat)
    for (const player of this.actors) {
      if (!player.root.visible) continue
      this.bounds.center.copy(player.root.position)
      this.bounds.center.y = 1
      if (!this.frustum.intersectsSphere(this.bounds)) {
        player.root.visible = player.shadow.visible = false
      }
    }
    this.fieldShadows(this.actors, this.day, this.renderer.shadowMap.enabled)
    this.renderer.render(this.scene, this.camera)
  }
}
