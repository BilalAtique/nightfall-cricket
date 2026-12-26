import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide, Vector3 } from 'three'
import { battingPose, swingDelay } from './batting.js'

// Cache the real blade as frames come into view. Rebuild the ribbon
// when seeking so scrubbing backwards traces the same arc as playing.
export function createBatPath(scene) {
  const hz = 240
  const frames = 31
  const arc = new BufferGeometry()
  const color = []
  const indices = []
  for (let i = 0; i < frames; i++) {
    const f = i / (frames - 1)
    color.push(0.02, 0.88, 0.7, 0.025 * f, 0.04, 0.92, 0.78, 0.26 * f, 0.71, 1, 0.08, 0.86 * f)
    if (i)
      for (let j = 0; j < 2; j++) {
        const n = i * 3 + j
        indices.push(n - 3, n, n + 1, n - 3, n + 1, n - 2)
      }
  }
  const pos = new Float32BufferAttribute(new Float32Array(frames * 9), 3)
  arc.setAttribute('position', pos)
  arc.setAttribute('color', new Float32BufferAttribute(color, 4))
  arc.setIndex(indices)
  const ribbon = new Mesh(
    arc,
    new MeshBasicMaterial({ side: DoubleSide, transparent: true, depthWrite: false, vertexColors: true }),
  )
  // Both sides of the thin ribbon use the same unlit vertex colours.
  // Draw it once in stroke order rather than sorting front and back.
  ribbon.material.forceSinglePass = true
  ribbon.frustumCulled = false
  ribbon.visible = false
  scene.add(ribbon)
  const blade = []
  const begin = -0.3,
    end = 0.36
  let previous
  const base = new Vector3()
  const v = new Vector3()
  function sample(g, player, time) {
    const { action, t, opts, z } = battingPose(g, time, player.root.scale, 0)
    player.root.position.set(-0.32 * (g.d.hand ?? 1), 0, z)
    player.root.rotation.y = 0
    // Only the blade transform is sampled, never the elbow skin.
    player.pose(action, t, opts, false)
    const toe = player.batTip.getWorldPosition(new Vector3())
    player.batBase.getWorldPosition(base)
    return [toe.clone().lerp(base, 0.72), toe.clone().lerp(base, 0.018), toe]
  }

  let warm = false
  function draw(g, player, u) {
    const delay = g.technique ? swingDelay(g) : 0
    const elapsed = u - delay
    const show = !!g.technique && g.path && elapsed > begin && elapsed < end
    // Bind the trail's buffers and shader on the loading frame without
    // drawing any triangles. A frozen replay should open in one frame.
    ribbon.visible = show || warm
    if (warm || show) arc.setDrawRange(0, show ? indices.length : 0)
    warm = false
    if (!show) return
    if (g.shot !== previous) {
      previous = g.shot
      blade.length = 0
    }
    // A late hit can compress the entire downswing into a millisecond.
    // Give that arc the same samples as a normal pickup. Keep contact on
    // a cache boundary and return to real time as the ball leaves.
    const span = (frames - 1) / hz
    const duration = g.r?.hit ? Math.min(span, Math.max(0.001, 0.145 - (g.shot?.timing ?? 0))) : span
    const extra = span - duration
    const phase = elapsed < -duration ? elapsed - extra : elapsed < 0 ? (elapsed * span) / duration : elapsed
    const origin = begin - span
    const index = (phase - origin) * hz
    const at = (n) => {
      if (blade[n]) return blade[n]
      const tick = origin + n / hz
      const time = tick < -span ? tick + extra : tick < 0 ? (tick * duration) / span : tick
      return (blade[n] = sample(g, player, delay + Math.max(begin, time)))
    }
    for (let i = 0; i < frames; i++) {
      const frame = Math.max(0, index - (frames - 1 - i))
      const n = Math.floor(frame)
      // The leading edge must match the visible bat even between samples.
      // A linear interpolation can cut the corner at a fast change of angle.
      const exact = i === frames - 1 && frame !== n
      const a = exact ? sample(g, player, u) : at(n)
      const b = exact || frame === n ? a : at(n + 1)
      for (let j = 0; j < 3; j++) {
        v.lerpVectors(a[j], b[j], frame - n)
        pos.setXYZ(i * 3 + j, v.x, v.y, v.z)
      }
    }
    pos.needsUpdate = true
    ribbon.material.opacity = Math.min(1, (end - elapsed) * 10)
  }
  draw.prepare = () => {
    warm = true
  }
  return draw
}
