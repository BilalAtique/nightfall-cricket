import { newCup, completeRound, nextRound } from './cup.js'
import './style.css'
import * as ui from './screens.js'
import { btn, logo, ib } from './art.js'
import { World } from './world.js'
import { defaults, teams, start, current, record, career, changeEnds, adjudicate } from './match.js'
import { makeDelivery, resolveShot, chooseShot } from './sim.js'
import { controls, action, feedback, formation, tactics, dragFielder } from './controls.js'
import { sound } from './sound.js'

const $ = (id) => document.getElementById(id)
const menu = $('menu'),
  play = $('play'),
  modal = $('modal'),
  stage = $('world')
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
const aimNames = [
  'Straight',
  'Mid-off',
  'Cover',
  'Point',
  'Third man',
  'Fine leg',
  'Square leg',
  'Midwicket',
  'Mid-on',
]
const load = (key, def) => {
  try {
    return JSON.parse(localStorage.getItem('nf1-' + key)) ?? def
  } catch {
    return def
  }
}
const save = (key, val) => {
  try {
    localStorage.setItem('nf1-' + key, JSON.stringify(val))
  } catch {
    console.warn('Local saves unavailable')
  }
}
const prefs = {
  audio: 'on',
  graphics: 'auto',
  camera: 'close',
  guide: 'on',
  haptic: 'on',
  ...load('options', {}),
}
let config = { ...defaults, ...load('config', {}) },
  saved = load('save', null),
  stats = load('stats', {})
let scene,
  m,
  g,
  screen,
  overlay,
  scoreTab,
  showPitch,
  paused = false,
  tick = 0,
  clock = 0,
  lastFrame = 0,
  updating = false
sound.set(prefs.audio === 'on')
function show(name) {
  screen = name
  paused = false
  overlay = null
  document.body.classList.toggle('live', name === 'play')
  modal.hidden = true
  play.hidden = name !== 'play'
  menu.hidden = name === 'play'
  stage.hidden = !['play', 'summary'].includes(name)
  sound.ambience(name === 'play')
  if (name === 'home') menu.innerHTML = ui.home(saved, sound.enabled)
  if (name === 'setup') menu.innerHTML = ui.setup(config)
  if (name === 'summary') menu.innerHTML = ui.summary(m)
}
function dialog(name, tab) {
  paused = true
  modal.hidden = false
  overlay = name
  if (name === 'field') {
    modal.innerHTML = tactics(g)
    return
  }
  if (name === 'standings') {
    modal.innerHTML = ui.standings(m)
    return
  }
  if (name === 'card') {
    scoreTab = tab
    modal.innerHTML = ui.scorecard(m, tab === 0 && m.first ? m.first : m.i, showPitch)
    return
  }
  const views = {
    settings: () => ui.settings(prefs),
    help: ui.help,
    records: () => ui.records(stats),
    pause: () =>
      `<h2>Paused</h2>${btn('resumePlay', 'Resume', 'play', 'primary')}${btn('card', 'Scorecard', 'card')}${m.cup ? btn('standings', 'Standings', 'trophy') : ''}${btn('settings', 'Settings', 'settings')}${btn('help', 'How to play', 'help')}${btn('home', m.c.mode === 'nets' ? 'End practice' : 'Save & exit', 'home')}`,
    replace: () =>
      `<h2>Start over?</h2><p>A new match will replace your saved innings. Your records will stay on this device.</p>${btn('confirm', 'Start new match', 'play', 'primary')}${btn('close', 'Cancel')}`,
    error: () =>
      `<h2>Graphics unavailable</h2><p>This game needs WebGL 2. Update Android System WebView and check that GPU acceleration is enabled.</p>${btn('home', 'Home')}`,
  }
  modal.innerHTML = `<div class="dialog ${['help', 'records'].includes(name) ? '' : 'compact'} enter">${views[name]()}</div>`
}
function close() {
  if (overlay === 'error') {
    show('home')
    return
  }
  if (overlay === 'field' || (overlay === 'settings' && screen === 'play' && g.phase === 'setup'))
    drawControls()
  if (screen === 'play' && overlay === 'settings' && g.phase === 'active' && g.batting)
    $('meter').hidden = prefs.guide === 'off'
  if (screen === 'play' && overlay === 'settings') scene.render(g, 0, clock)
  if (screen === 'play' && ['help', 'settings', 'standings'].includes(overlay)) {
    dialog('pause')
    return
  }
  modal.hidden = true
  overlay = null
  paused = false
  lastFrame = performance.now()
  if (screen === 'home') show('home')
}
function saveMatch() {
  if (m.c.mode === 'nets') return
  saved = m.state === 'final' && (!m.cup || m.cup.result) ? null : structuredCloneSafe(m)
  save('save', saved)
}
const structuredCloneSafe = (obj) => JSON.parse(JSON.stringify(obj))
async function launch(game) {
  if (updating) return
  updating = true
  m = game
  show('loading')
  menu.innerHTML = `<div class="end">${logo}<h2>Taking the field</h2><p>${teams[m.c.home].city} vs ${teams[m.c.away].city}</p></div>`
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  try {
    if (!scene) {
      scene = new World(stage, m.c.day === 'day')
      scene.renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault()
        pause()
      })
      scene.renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())
    }
    scene.lighting(m.c.day === 'day')
    scene.configure(prefs)
    if (m.state !== 'live') {
      scene.prepare(m)
      show('summary')
      return
    }
    g = null
    stage.hidden = false
    nextBall()
    // Let Android composite a complete pitch before revealing the controls.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    show('play')
    saveMatch()
  } catch (e) {
    console.error(e)
    dialog('error')
  } finally {
    updating = false
  }
}
function nextBall() {
  if (m.state !== 'live') {
    show('summary')
    return
  }
  const { batting } = current(m)
  const seed = (m.seed + 91417 * m.i.log.length + (m.first ? 73913 : 0)) | 0
  const { style = 'pace', line = 0, length = 4.2, plan = 'balanced', aim = 0 } = g || m.tactics || {}
  g = {
    batting,
    seed,
    style,
    line,
    length,
    plan,
    aim,
    prefs,
    stroke: m.stroke || 'auto',
    phase: 'setup',
    time: -1.42,
    field:
      !batting && plan === 'custom' ? (g || m.tactics).field : formation(batting ? 'auto' : plan, m.i.log),
    shot: null,
    r: null,
    replay: false,
    release: false,
  }
  if (batting) {
    const opt = { seed, difficulty: m.c.difficulty }
    if (m.c.difficulty === 'club' && !m.i.log.length && !m.drill)
      Object.assign(opt, { style: 'pace', speed: 126, line: 0.09, length: 5.6 })
    if (m.c.mode === 'nets' && m.drill) opt.style = m.drill
    g.d = makeDelivery(opt)
    g.d.noBall = !!m.i.log.length && Math.abs(seed % 83) === 8
  } else delivery()
  scene.prepare(m)
  scene.render(g, 0, clock)
  drawControls()
  tick = lastFrame = performance.now()
}
function drawControls() {
  play.innerHTML = controls(g, m)
  if (g.batting) {
    aimAt(g.aim)
    $('swing').inert = true
  }
  if (m.c.mode === 'nets') {
    $('controls').insertAdjacentHTML(
      'beforeend',
      btn('drill', (m.drill || 'Mixed') + ' balls', 'swap', 'drill'),
    )
  }
}
function delivery(error = 0) {
  const bias = Math.sin(g.seed * 42.37)
  g.d = makeDelivery({
    seed: g.seed,
    difficulty: m.c.difficulty,
    style: g.style,
    line: g.line + bias * error * 0.81,
    length: g.length + Math.cos(g.seed) * error * 2.2,
    speed: { pace: 148, swing: 134, seam: 137, slower: 113, spin: 85 }[g.style] - error * 15,
  })
}
function release() {
  if (g.batting || g.release || g.phase !== 'active') return
  const error = clamp(Math.abs(g.time + 0.32) / 0.42)
  g.release = true
  delivery(error)
  g.d.noBall = g.time > -0.065 && g.time < 0
  const { need, left } = current(m)
  g.shot = chooseShot({
    delivery: g.d,
    previous: m.previous,
    requiredRate: need ? (6 * need) / left : null,
    fielders: g.field,
  })
  g.pending = simulate()
  $('call').textContent = g.d.noBall
    ? 'No ball'
    : error < 0.15
      ? 'Perfect release'
      : error < 0.38
        ? 'Good release'
        : 'Loose release'
  $('call').classList.toggle('green', error < 0.15)
  play.querySelector('.bowlBtns').hidden = true
  impact()
}
function begin() {
  if (g.phase !== 'setup') return
  m.tactics = { style: g.style, line: g.line, length: g.length, plan: g.plan, aim: g.aim, field: g.field }
  g.phase = 'active'
  $('controls').classList.add('running')
  if (g.batting) $('swing').inert = false
  $('meter').hidden = g.batting && prefs.guide === 'off'
  $('call').textContent = g.batting ? 'Time your shot' : 'Release in green'
  lastFrame = performance.now()
}
function impact() {
  if (prefs.haptic === 'on') window.Nightfall?.impact()
}
function swing(hit) {
  if (paused || !g?.batting || g.shot || g.phase !== 'active' || g.replay) return
  if (g.time < -0.22) return
  const timing = g.time - (g.d.contactTime - 0.145)
  const type = hit === 'defend' ? 'defend' : g.stroke === 'auto' ? g.d.suggestedType : g.stroke
  g.shot = { timing, type, loft: hit === 'loft', aim: g.aim }
  g.pending = simulate()
  play.querySelector('[data-hit="' + hit + '"]').classList.add('pressed')
  $('call').textContent = hit === 'defend' ? 'Block' : type
}
function meter() {
  if (g.shot || g.replay) return
  const bat = g.batting,
    target = bat ? g.d.contactTime - 0.145 : -0.32
  const width = bat ? { club: 0.14, pro: 0.105, elite: 0.078 }[m.c.difficulty] : 0.31
  const diff = g.time - target
  const x = clamp(0.75 + (0.22 * diff) / width)
  $('marker').style.left = 100 * x + '%'
  const green = x >= 0.67 && x <= 0.83
  $('call').classList.toggle('green', green)
  const word = green
    ? bat
      ? 'Swing!'
      : 'Release!'
    : diff > 0
      ? 'Late'
      : bat
        ? 'Time your shot'
        : 'Release in green'
  if ($('call').textContent !== word) $('call').textContent = word
}
// Resolve the stroke once at input so the animation knows whether to meet
// the ball. Keep the result private until the ball reaches the bat.
function simulate() {
  g.d.freeHit = !!m.i.freeHit
  return adjudicate(m, g.d, resolveShot({ ...g.shot, delivery: g.d, fielders: g.field }))
}
function contact() {
  if (!g.shot) g.shot = { timing: null, aim: 0, type: 'drive', loft: false }
  g.r = g.pending || simulate()
  const r = g.r
  if (r.hit) {
    sound.knock(r.quality)
    impact()
  } else if (r.pad) {
    sound.sample('bat', 0.42, 0.42)
    impact()
  } else sound.tick(156, 82, 0.15, 0.12)
  $('controls').hidden = true
  $('action').hidden = false
  $('action').innerHTML = action(g)
  g.phase = 'flight'
}
function finish() {
  if (g.phase === 'result') return
  const r = g.r
  g.frozen = false
  if (g.replay) {
    g.replay = false
    g.angle = null
    scene.reset()
  } else {
    const before = current(m).striker.runs
    record(m, r)
    g.milestone = Math.floor(before / 50) < Math.floor((before + r.batRuns) / 50) ? before + r.batRuns : 0
    if (!g.batting) {
      const { style, line, length } = g.d
      m.previous = { style, line, length }
    }
    if (m.state === 'final') {
      completeRound(m)
      stats = career(m, stats)
      save('stats', stats)
    }
    saveMatch()
    if (r.boundary || r.wicket) {
      sound.sample('roar', r.boundary === 'Four' ? 0.52 : 0.85, 1.04 - Math.random() * 0.09)
      impact()
    }
  }
  g.phase = 'result'
  g.time = g.d.contactTime + r.duration + 0.25
  $('action').hidden = true
  $('feedback').hidden = false
  $('feedback').innerHTML = feedback(g, m)
  play.querySelector('.hud').outerHTML = ui.score(m, true)
  $('delivery').textContent = Math.round(g.d.speed) + ' km/h / ' + g.d.label
}
function replay() {
  if (g.phase !== 'result') return
  scene.reset()
  g.replay = true
  g.phase = 'flight'
  g.time = 0
  g.angle = 'side'
  g.frozen = false
  $('feedback').hidden = true
  $('action').hidden = false
  $('action').innerHTML = `<div class="replayBar">
    ${ib('freeze', 'pause', 'Pause replay')}${btn('angle', 'Side', 'swap')}
    <input id="scrub" aria-label="Replay position" type="range" min="0" max="${g.d.contactTime + g.r.duration + 0.25}" step=".001" value="0">
    ${btn('skip', 'Done', 'skip')}
  </div>`
  $('scrub').addEventListener('input', (e) => {
    g.time = Number(e.target.value)
    freeze(true)
    scene.reset()
    scene.render(g, 0, clock)
  })
}
function freeze(value) {
  g.frozen = value
  play.querySelector('[data-do="freeze"]').outerHTML = ib(
    'freeze',
    value ? 'play' : 'pause',
    value ? 'Play replay' : 'Pause replay',
  )
}
function advance(dt) {
  const { d, r, phase, batting, replay } = g
  if (g.frozen) return
  if (phase === 'setup' || phase === 'result') return
  const old = g.time
  const u = old - d.contactTime
  const speed = replay
    ? u < 0.22
      ? 0.255
      : 1.06
    : u >= 0
      ? u < 0.29
        ? 0.69
        : r?.throwTime && u > 1
          ? 1.64
          : 1.12
      : old < 0
        ? batting
          ? 1
          : 0.83
        : batting
          ? { club: 0.4, pro: 0.6, elite: 0.84 }[m.c.difficulty]
          : 0.81
  g.time += dt * speed
  if (replay) $('scrub').value = g.time
  if (!batting && !g.release && g.time >= 0) release()
  if (old < 0 && g.time >= 0 && !replay) {
    $('delivery').textContent =
      batting && prefs.guide === 'on'
        ? g.d.lengthLabel + ' / ' + g.d.suggestedType
        : Math.round(g.d.speed) + ' km/h / ' + g.d.label
    sound.tick(175, 69, 0.096, 0.105)
  }
  if (phase === 'active') {
    const p = (g.time + 1.42) / 1.42
    const step = Math.floor(p * 7)
    if (g.time < -0.22 && step !== g.step) {
      g.step = step
      sound.tick(step % 2 ? 110 : 145, 57, 0.09, 0.023 + p * 0.054)
      sound.sample('bat', 0.024 + p * 0.034, 0.38 + Math.random() * 0.07)
    }
    meter()
    if (g.time >= g.d.contactTime) contact()
  }
  if (old < g.d.bounceTime && g.time >= g.d.bounceTime) {
    sound.sample('bat', 0.21, 0.51)
  }
  if (replay && u < 0 && g.time >= d.contactTime && r.hit) sound.knock(0.72)
  if (r) {
    if (r.landedAt && u < r.landedAt && g.time - d.contactTime >= r.landedAt) sound.sample('bat', 0.15, 0.49)
    if (r.fielderIndex >= 0 && u < r.fieldTime && g.time - d.contactTime >= r.fieldTime)
      sound.sample('bat', 0.23, 0.67)
    if (u < r.duration && g.time - d.contactTime >= r.duration && ['Bowled', 'Run out'].includes(r.wicket)) {
      sound.sample('bat', 0.7, 1.24)
      sound.tick(1740, 230, 0.16, 0.15)
    }
    if (u > r.duration + (r.hit ? 0.24 : 0.52)) finish()
  }
}
function frame(now) {
  requestAnimationFrame(frame)
  if (screen !== 'play' || paused || updating) return
  const real = (now - tick) / 1000
  tick = now
  if (g.phase === 'result' && g.time >= g.d.contactTime + g.r.duration + 2.3) return
  if (g.phase === 'setup' && now - lastFrame < 40) return
  const dt = Math.min((now - lastFrame) / 1000, 0.068)
  lastFrame = now
  if (g.phase === 'active' || g.phase === 'flight') scene.adapt(real)
  if (g.frozen) return
  clock += dt
  advance(dt)
  if (g.phase === 'result') g.time += dt
  scene.render(g, dt, clock)
}
function aimAt(angle) {
  g.aim = clamp(angle, -2.63, 2.63)
  $('arrow').setAttribute('transform', 'rotate(' + (g.aim * 180) / Math.PI + ' 100 112)')
  $('zone').textContent = aimNames[(Math.round((g.aim * 9) / (2 * Math.PI)) + 9) % 9]
}
function point(e) {
  if (overlay === 'field') return dragFielder(e, g)
  const el = e.target.closest('#aim,#length')
  if (!el || paused || g.shot || g.phase === 'flight' || g.phase === 'result') return
  const rect = el.getBoundingClientRect(),
    x = (e.clientX - rect.x) / rect.width,
    y = (e.clientY - rect.y) / rect.height
  if (el.id === 'aim') {
    aimAt(Math.atan2(x - 0.5, 0.56 - y))
  } else if (g.phase === 'setup') {
    g.line = (0.5 - clamp(x, 0.065, 0.94)) * 2
    g.length = 8.5 - 10 * clamp(y, 0.045, 0.96)
    $('spot').style.cssText = 'left:' + (50 - g.line * 50) + '%;top:' + (8.5 - g.length) * 10 + '%'
    delivery()
  }
}
function setOption(k, v) {
  if (overlay === 'settings') {
    prefs[k] = v
    save('options', prefs)
    sound.set(prefs.audio === 'on')
    if (k === 'graphics') scene?.configure(prefs)
    dialog('settings')
  } else {
    config[k] = k === 'overs' ? Number(v) : v
    show('setup')
  }
}
function pause() {
  if (screen === 'play' && !paused) dialog('pause')
}
function dispatch(cmd) {
  const [op, key, val] = cmd.split(':')
  if (updating) return
  if (op === 'lighting') {
    config.day = config.day === 'night' ? 'day' : 'night'
    return show('setup')
  }
  if (op === 'set') return setOption(key, val)
  if (op === 'cycle') {
    const other = config[key === 'away' ? 'home' : 'away']
    do {
      config[key] = (config[key] + Number(val) + teams.length) % teams.length
    } while (config[key] === other)
    show('setup')
    return
  }
  if (['records', 'help', 'settings', 'card'].includes(op)) return dialog(op)
  if (op === 'chart') {
    showPitch = !showPitch
    return dialog('card', scoreTab)
  }
  if (op === 'tab') return dialog('card', Number(key))
  if (op === 'close' || op === 'resumePlay') return close()
  if (op === 'sound') {
    prefs.audio = sound.enabled ? 'off' : 'on'
    sound.set(!sound.enabled)
    save('options', prefs)
    return show('home')
  }
  if (op === 'pause') return pause()
  if (op === 'setup' || op === 'home') return show(op)
  if (op === 'resume') return launch(structuredCloneSafe(saved))
  if (op === 'nets') return launch(start({ ...config, mode: 'nets' }))
  if (op === 'start' && saved) return dialog('replace')
  if (op === 'confirm' || op === 'start') {
    save('config', config)
    const game = start(config)
    if (config.mode === 'cup') game.cup = newCup(config)
    return launch(game)
  }
  if (op === 'standings') return dialog('standings')
  if (op === 'round') return launch(nextRound(m))
  if (op === 'switch') {
    changeEnds(m)
    delete m.tactics
    return launch(m)
  }
  if (op === 'rematch') return launch(start(m.c))
  if (op === 'stroke') {
    const types = ['auto', 'drive', 'pull', 'cut', 'sweep']
    m.stroke = types[(types.indexOf(m.stroke || 'auto') + 1) % types.length]
    g.stroke = m.stroke
    return drawControls()
  }
  if (op === 'drill') {
    const list = [null, 'pace', 'swing', 'spin', 'seam', 'slower']
    m.drill = list[(list.indexOf(m.drill || null) + 1) % list.length]
    return nextBall()
  }
  if (op === 'style') {
    g.style = key
    delivery()
    return drawControls()
  }
  if (op === 'field') return dialog('field')
  if (op === 'plan') {
    g.plan = key
    g.field = formation(key, m.i.log)
    return dialog('field')
  }
  if (op === 'ready') return begin()
  if (op === 'release') return release()
  if (op === 'skip' && g.phase === 'flight') return finish()
  if (op === 'freeze') return freeze(!g.frozen)
  if (op === 'angle') {
    g.angle = { side: 'end', end: 'aerial', aerial: 'side' }[g.angle]
    play.querySelector('[data-do="angle"]').outerHTML = btn(
      'angle',
      g.angle === 'end' ? 'End on' : g.angle,
      'swap',
    )
    return scene.render(g, 0, clock)
  }
  if (op === 'replay') return replay()
  if (op === 'next' && g.phase === 'result') return nextBall()
}
window.backGame = () => {
  if (updating) return true
  if (overlay) close()
  else if (screen === 'play') pause()
  else if (screen !== 'home') show('home')
  else return false
  return true
}
window.pauseGame = () => {
  pause()
  sound.pause()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) window.pauseGame()
})
window.addEventListener('resize', () => {
  scene?.resize()
  if (scene && screen === 'play') scene.render(g, 0, clock)
  if (innerHeight > innerWidth) pause()
})
document.addEventListener('pointerdown', (e) => {
  sound.init()
  if (overlay === 'field') return dragFielder(e, g)
  const control = e.target.closest('#aim,#length')
  if (control) {
    control.setPointerCapture(e.pointerId)
    point(e)
  }
  const hit = e.target.closest('[data-hit]')?.dataset.hit
  if (hit) swing(hit)
  if (e.target.closest('[data-do="release"]')) release()
})
document.addEventListener('pointermove', (e) => {
  if (e.buttons) point(e)
})
document.addEventListener('click', (e) => {
  const cmd = e.target.closest('[data-do]')?.dataset.do
  if (cmd) {
    sound.tick()
    dispatch(cmd)
  }
})
document.addEventListener('keydown', (e) => {
  if (e.repeat || (e.target.id === 'scrub' && e.key !== 'Escape')) return
  const k = e.key.toLowerCase()
  if (k === 'escape') return window.backGame()
  if (screen !== 'play' || paused) return
  sound.init()
  if (k === ' ') {
    e.preventDefault()
    if (g.phase === 'setup') begin()
    else if (g.phase === 'result') nextBall()
    else if (g.phase === 'flight') finish()
    else if (g.batting) swing('ground')
    else release()
  }
  if (k === 'l') swing('loft')
  if (k === 'b') swing('defend')
  if (k === 'r') replay()
  if (g.batting && ['arrowleft', 'arrowright', 'arrowup'].includes(k))
    aimAt(k === 'arrowup' ? 0 : g.aim + (k === 'arrowleft' ? -0.25 : 0.25))
})
show('home')
requestAnimationFrame(frame)
