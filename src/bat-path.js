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
    player.pose(action, t, opts)
    const toe = player.batTip.getWorldPosition(new Vector3())
    player.batBase.getWorldPosition(base)
    return [toe.clone().lerp(base, 0.72), toe.clone().lerp(base, 0.018), toe]
  }

  return (g, player, u) => {
    const delay = g.technique ? swingDelay(g) : 0
    const elapsed = u - delay
    ribbon.visible = !!g.technique && g.path && elapsed > begin && elapsed < end
    if (!ribbon.visible) return
    if (g.shot !== previous) {
      previous = g.shot
      blade.length = 0
    }
    const index = (elapsed - begin) * hz
    const at = (n) => (blade[n] ??= sample(g, player, delay + begin + n / hz))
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
}
