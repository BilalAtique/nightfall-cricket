import { CylinderGeometry, LatheGeometry, Mesh, Group, MeshStandardMaterial, Vector2, Vector3 } from 'three'
import { stumpMap } from './groundArt.js'

// Each flying piece is a rigid pair of endpoints. A fixed-step Verlet solve
// with ground friction runs once, so a replay can seek to any frame directly.
const hz = 180
const totalFrames = 450
const vertical = new Vector3(0, 1, 0)
const horizontal = new Vector3(1, 0, 0)
function motion(length, radius, axis, first, last) {
  const a = axis.clone().multiplyScalar(-length / 2)
  const b = axis.clone().multiplyScalar(length / 2)
  const mid = axis === vertical ? 0.3555 : 0.719
  a.y += mid
  b.y += mid
  const u = new Vector3(...first).multiplyScalar(1 / hz)
  const v = new Vector3(...last).multiplyScalar(1 / hz)
  const prevA = new Vector3(),
    prevB = new Vector3(),
    correction = new Vector3()
  const frames = new Float32Array((totalFrames + 1) * 6)
  function collide(p, speed) {
    if (p.y > radius) return
    p.y = radius
    speed.y = Math.max(0, -speed.y * 0.39)
    speed.x *= 0.84
    speed.z *= 0.84
  }
  for (let i = 0; i <= totalFrames; i++) {
    a.toArray(frames, i * 6)
    b.toArray(frames, i * 6 + 3)
    prevA.copy(a)
    prevB.copy(b)
    u.y -= 9.81 / (hz * hz)
    v.y -= 9.81 / (hz * hz)
    a.add(u)
    b.add(v)
    correction.subVectors(b, a)
    correction.multiplyScalar(0.5 * (1 - length / correction.length()))
    a.add(correction)
    b.sub(correction)
    u.subVectors(a, prevA)
    v.subVectors(b, prevB)
    collide(a, u)
    collide(b, v)
  }
  return (mesh, t, end, offset) => {
    const sample = Math.min(totalFrames, t * hz),
      frame = Math.floor(sample)
    const j = frame * 6,
      k = Math.min(frame + 1, totalFrames) * 6
    a.fromArray(frames, j).lerp(prevA.fromArray(frames, k), sample - frame)
    b.fromArray(frames, j + 3).lerp(prevB.fromArray(frames, k + 3), sample - frame)
    a.z *= end
    b.z *= end
    mesh.position.lerpVectors(a, b, 0.5)
    mesh.position.x += offset
    const direction = correction.subVectors(b, a).normalize()
    mesh.quaternion.setFromUnitVectors(axis, direction)
    // The caps extend past the two simulated points. Constrain the entire
    // cylinder, including its rim when it reaches the surface at an angle.
    const half = axis === vertical ? 0.3555 : 0.055
    const clearance = half * Math.abs(direction.y) + radius * Math.sqrt(Math.max(0, 1 - direction.y ** 2))
    mesh.position.y = Math.max(mesh.position.y, clearance)
  }
}

const flyStump = motion(0.673, 0.019, vertical, [0.06, 1.26, 0.5], [0.85, 1.47, 7.5])
const flyBails = [
  motion(0.089, 0.013, horizontal, [-1.35, 4.55, 1], [-1.51, 1.84, 2.83]),
  motion(0.089, 0.013, horizontal, [1.26, 2.24, 3.55], [1.48, 4.85, 1.61]),
]

function wicket(group, end, post, badge, bail) {
  const wood = new MeshStandardMaterial({ map: badge, roughness: 0.44 })
  wood.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      // The light strip is recessed in the head of each post.
      float lamp = smoothstep(0.875,0.93,vMapUv.y);
      totalEmissiveRadiance *= lamp;
      diffuseColor.gb *= 1.0 - min(totalEmissiveRadiance.r, 1.0);
    `,
    )
  }
  const lights = new MeshStandardMaterial({ color: 0xffefc7, roughness: 0.3 })
  const parts = new Group()
  parts.position.z = end * 10.06
  parts.name = end === 1 ? 'Striker’s wicket' : 'Non-striker’s wicket'
  group.add(parts)
  const add = (geometry, material) => {
    const obj = new Mesh(geometry, material)
    obj.castShadow = true
    parts.add(obj)
    return obj
  }
  const stumps = [-1, 0, 1].map(() => add(post, wood))
  const bails = [-1, 1].map(() => add(bail, lights))
  const clear = () => {
    wood.emissive.setHex(0)
    lights.emissive.setHex(0)
    lights.color.setHex(0xffefc7)
    stumps.forEach((obj, i) => {
      obj.position.set((i - 1) * 0.09525, 0.3555, 0)
      obj.rotation.set(0, 0, 0)
    })
    bails.forEach((obj, i) => {
      obj.rotation.set(0, 0, 0)
      obj.position.set((i - 0.5) * 0.09525, 0.719, 0)
    })
  }
  clear()
  const tumble = (elapsed, index, keepPosts) => {
    if (elapsed < 0) return clear()
    const t = Math.min(elapsed, 3)
    const flash = Math.max(0, 1 - t * 0.6) * (Math.cos(t * 36) > -0.15 ? 1 : 0.4)
    wood.emissive.setRGB(flash, 0.013 * flash, 0.005 * flash)
    lights.emissive.setRGB(flash * 2, 0.027 * flash, 0.01 * flash)
    lights.color.setRGB(1, 0.86 * (1 - flash), 0.57 * (1 - flash))
    if (!keepPosts) flyStump(stumps[index], t, end, (index - 1) * 0.09525)
    for (const i of [0, 1]) {
      flyBails[i](bails[i], t, end, (i - 0.5) * 0.09525)
    }
    for (const [i, pole] of stumps.entries()) {
      if (!keepPosts && i === index) continue
      const swing = Math.sin(t * 29) * Math.exp(-t * 7)
      const tilt = keepPosts ? 0.03 * swing : (i ? 0.1 : 0.18) * (swing + Math.min(1, t * 6))
      pole.rotation.x = end * tilt
      pole.position.y = Math.cos(tilt) * 0.3555
      pole.position.z = Math.sin(tilt) * end * 0.3555
    }
  }
  return { clear, tumble }
}

export function wickets(group) {
  const post = new CylinderGeometry(0.019, 0.019, 0.711, 20).rotateY(Math.PI / 2)
  const { normal, uv } = post.attributes
  for (let i = 0; i < normal.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.9) uv.setXY(i, 0.5, normal.getY(i) > 0 ? 0.99 : 0.01)
  }
  const badge = stumpMap()
  const bail = new LatheGeometry(
    [
      [0, -0.055],
      [0.005, -0.055],
      [0.005, -0.029],
      [0.011, -0.027],
      [0.013, -0.024],
      [0.013, 0.024],
      [0.011, 0.027],
      [0.005, 0.029],
      [0.005, 0.055],
      [0, 0.055],
    ].map(([x, y]) => new Vector2(x, y)),
    16,
  ).rotateZ(Math.PI / 2)
  const ends = [1, -1].map((end) => wicket(group, end, post, badge, bail))
  let broken = null,
    clock = 0,
    impactTime = 0,
    index = 1,
    keepPosts = false
  return {
    update(time, elapsed) {
      clock = time
      if (broken) broken.tumble(elapsed ?? clock - impactTime, index, keepPosts)
    },
    breakWicket(end = 1, x = 0, bailsOnly = false) {
      index = x < -0.047625 ? 0 : x > 0.047625 ? 2 : 1
      keepPosts = bailsOnly
      const target = ends[end === -1 ? 1 : 0]
      if (broken === target) return
      broken?.clear()
      broken = target
      impactTime = clock
      broken.tumble(0, index, keepPosts)
    },
    resetWickets() {
      broken = null
      ends.forEach((w) => w.clear())
    },
  }
}
