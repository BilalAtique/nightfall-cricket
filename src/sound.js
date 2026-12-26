import calls from '../assets/calls.mp3'
import field from '../assets/field.mp3'
import { callIndex } from './commentary.js'
import bat from '../assets/bat.wav'
import crowd from '../assets/stands.mp3'
import roar from '../assets/roar.mp3'

let ctx, master, hum, pending, voice, reaction, limiter
const counters = {}
let last = -1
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
    limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -7
    limiter.ratio.value = 10
    limiter.knee.value = 5
    limiter.attack.value = 0.003
    limiter.release.value = 0.14
    master.connect(limiter).connect(ctx.destination)
    this.set(this.enabled)
    pending = Promise.all(
      Object.entries({ bat, crowd, roar, field, calls }).map(async ([key, url]) => {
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
  commentary: true,
  setCommentary(on) {
    this.commentary = on
    if (!on) voice?.stop()
  },
  say(key) {
    if (!key || !this.enabled || !this.commentary || !samples.calls || voice) return
    const id = callIndex(key, counters)
    if (id == null || last === id) return
    last = id
    const trim = { 20: 1.21, 21: 0.48, 22: 0.37, 23: 0.99, 24: 1.25, 25: 1.23, 33: 0.46, 34: 0.1 }[id] ?? 0.06
    const s = this.sample('calls', 1.15, 1, false, id * 3 + trim, 2.87 - trim)
    voice = s
    s.onended = () => {
      if (voice === s) voice = null
    }
  },
  foot(n, gain) {
    this.sample(
      'field',
      gain,
      0.95 + Math.random() * 0.1,
      false,
      [0.208, 0.62, 1.05, 1.51, 1.95][n % 5],
      0.31,
    )
  },
  effect(k, gain = 1, rate = 1) {
    const [from, length] = { wicket: [4, 0.85], glove: [6, 0.52], bounce: [7.93, 0.37], pad: [10, 0.5] }[k]
    this.sample('field', gain, rate, false, from, length)
  },
  cheer(level) {
    reaction?.stop()
    reaction = this.sample('roar', level, 0.93 + Math.random() * 0.12, false, 0, level < 0.4 ? 3 : 5.9)
  },
  ambience(on) {
    this.stadium = on
    if (on && !hum) hum = this.sample('crowd', 0.19, 1, true)
    if (!on) {
      voice?.stop()
      reaction?.stop()
      last = -1
    }
    if (!on && hum) {
      hum.stop()
      hum = null
    }
  },
  sample(id, volume = 1, rate = 1, loop = false, offset = 0, duration) {
    if (!ctx || !samples[id]) return
    const s = ctx.createBufferSource(),
      g = ctx.createGain()
    s.buffer = samples[id]
    s.playbackRate.value = rate
    s.loop = loop
    g.gain.value = volume
    s.connect(g)
    g.connect(master)
    if (duration) {
      const end = ctx.currentTime + duration / rate
      g.gain.setValueAtTime(volume, end - Math.min(0.4, (duration / rate) * 0.25))
      g.gain.linearRampToValueAtTime(0, end)
      s.start(0, offset, duration)
    } else s.start()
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
