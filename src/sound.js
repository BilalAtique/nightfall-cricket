import bat from '../assets/bat.wav'
import crowd from '../assets/stands.mp3'
import roar from '../assets/roar.mp3'

let ctx, master, hum, pending
const samples = {}
export const sound = {
  enabled: true,
  stadium: false,
  init() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume()
      return pending
    }
    ctx = new AudioContext({ latencyHint: 'interactive' })
    master = ctx.createGain()
    master.connect(ctx.destination)
    this.set(this.enabled)
    pending = Promise.all(
      Object.entries({ bat, crowd, roar }).map(async ([key, url]) => {
        const data = await (await fetch(url)).arrayBuffer()
        samples[key] = await ctx.decodeAudioData(data)
      }),
    )
      .then(() => this.ambience(this.stadium))
      .catch(() => {})
    return pending
  },
  set(on) {
    this.enabled = on
    if (master) master.gain.setTargetAtTime(on ? 0.84 : 0, ctx.currentTime, 0.012)
  },
  ambience(on) {
    this.stadium = on
    if (on && !hum) hum = this.sample('crowd', 0.19, 1, true)
    if (!on && hum) {
      hum.stop()
      hum = null
    }
  },
  sample(id, volume = 1, rate = 1, loop = false) {
    if (!ctx || !samples[id]) return
    const s = ctx.createBufferSource(),
      g = ctx.createGain()
    s.buffer = samples[id]
    s.playbackRate.value = rate
    s.loop = loop
    g.gain.value = volume
    s.connect(g)
    g.connect(master)
    s.start()
    return s
  },
  knock(velocity) {
    this.sample('bat', 0.65 + velocity * 0.46, 1.06 - 0.21 * velocity)
    this.tick(325, 110, 0.08, 0.23)
  },
  tick(f = 760, to = 420, time = 0.055, v = 0.075) {
    if (!ctx || !this.enabled) return
    const a = ctx.currentTime,
      osc = ctx.createOscillator(),
      g = ctx.createGain()
    osc.frequency.value = f
    osc.frequency.exponentialRampToValueAtTime(to, a + time)
    g.gain.value = v
    g.gain.exponentialRampToValueAtTime(0.0001, a + time)
    osc.connect(g)
    g.connect(master)
    osc.start()
    osc.stop(a + time)
  },
  pause() {
    ctx?.suspend()
  },
}
