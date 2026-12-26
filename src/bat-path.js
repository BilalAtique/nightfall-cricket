import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide, Vector3 } from 'three'
import { battingPose } from './batting.js'

// Sample the real blade once per stroke. Build the ribbon from this table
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
  return (g, player, u) => {
    ribbon.visible = !!g.technique && g.path && u > begin && u < end
    if (!ribbon.visible) return
    if (g.shot !== previous) {
      previous = g.shot
      const guard = -0.32 * (g.d.hand ?? 1)
      const base = new Vector3()
      for (let i = 0; i <= Math.ceil((end - begin) * hz); i++) {
        const { action, t, opts, z } = battingPose(g, begin + i / hz, player.root.scale, 0)
        player.root.position.set(guard, 0, z)
        player.root.rotation.y = 0
        player.pose(action, t, opts)
        const toe = player.batTip.getWorldPosition(new Vector3())
        player.batBase.getWorldPosition(base)
        blade[i] = [toe.clone().lerp(base, 0.72), toe.clone().lerp(base, 0.018), toe]
      }
    }
    const index = (u - begin) * hz
    const v = new Vector3()
    for (let i = 0; i < frames; i++) {
      const sample = Math.max(0, index - (frames - 1 - i))
      const n = Math.floor(sample)
      for (let j = 0; j < 3; j++) {
        v.lerpVectors(blade[n][j], blade[n + 1][j], sample - n)
        pos.setXYZ(i * 3 + j, v.x, v.y, v.z)
      }
    }
    pos.needsUpdate = true
    ribbon.material.opacity = Math.min(1, (end - u) * 10)
  }
}
