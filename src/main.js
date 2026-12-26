import { capture, highlights, loadClip, clipBar } from './highlights.js'
import { stance, venues } from './lineup.js'
import { cpuStyle, profile, bowlingParams, selectBowler, hasChoice } from './bowling.js'
import { resultCall } from './commentary.js'
import { tracking } from './tracking.js'
import { newCup, completeRound, nextRound } from './cup.js'
import './style.css'
import * as ui from './screens.js'
import { btn, logo, ib } from './art.js'
import { World } from './world.js'
import { defaults, teams, start, current, record, career, changeEnds, adjudicate } from './match.js'
import { makeDelivery, stepOut, attackSpin, resolveShot, chooseShot } from './sim.js'
import { controls, action, feedback, formation, tactics, dragFielder } from './controls.js'
import { battingStep } from './batting.js'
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
  commentary: 'on',
  runs: 'auto',
  intro: 'on',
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
  coin,
  reel,
  scoreTab,
  chart = 0,
  paused = false,
  tick = 0,
  clock = 0,
  lastFrame = 0,
  updating = false
sound.set(prefs.audio === 'on')
sound.setCommentary(prefs.commentary === 'on')
function show(name) {
  screen = name
  paused = false
  overlay = null
  const live = name === 'play' || name === 'clips'
  document.body.classList.toggle('live', live)
  modal.hidden = true
  play.hidden = !live
  menu.hidden = live
  stage.hidden = !live && name !== 'summary'
  sound.ambience(live)
  if (name === 'toss') menu.innerHTML = ui.toss(config, coin)
  if (name === 'home') menu.innerHTML = ui.home(saved, sound.enabled)
  if (name === 'setup') menu.innerHTML = ui.setup(config)
  if (name === 'summary') menu.innerHTML = ui.summary(m)
}
function dialog(name, tab) {
  paused = true
  modal.hidden = false
  overlay = name
  if (name === 'attack') {
    modal.innerHTML = ui.attack(m)
    return
  }
  if (name === 'track') {
    modal.innerHTML = tracking(g)
    return
  }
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
    modal.innerHTML = ui.scorecard(m, tab === 0 && m.first ? m.first : m.i, chart)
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
  if (
    overlay === 'attack' ||
    overlay === 'field' ||
    (overlay === 'settings' && screen === 'play' && g.phase === 'setup')
  )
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
  m.c = { ...defaults, ...m.c }
  show('loading')
  menu.innerHTML = `<div class="end">${logo}<h2>Taking the field</h2><p>${teams[m.c.home].city} vs ${teams[m.c.away].city}</p></div>`
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  try {
    if (!scene) {
      scene = new World(stage, m.c.day === 'day', m.c.venue, m.c.pitch)
      scene.renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault()
        pause()
      })
      scene.renderer.domElement.addEventListener('webglcontextrestored', () => location.reload())
    }
    scene.lighting(m.c.day === 'day', m.c.venue, m.c.pitch)
    scene.configure(prefs)
    if (m.state !== 'live') {
      scene.prepare(m)
      show('summary')
      return
    }
    g = null
    stage.hidden = false
    nextBall(!m.i.log.length && m.c.mode !== 'nets' && prefs.intro === 'on')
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
function nextBall(intro = false, repeat = null) {
  if (m.state !== 'live') {
    show('summary')
    return
  }
  const { batting, bowler, practice } = current(m)
  const hand = stance(m)
  const entry =
    !intro &&
    g?.phase === 'result' &&
    m.i.log.at(-1)?.dismissed != null &&
    !practice &&
    prefs.intro === 'on' &&
    m.i.striker === m.i.wickets + 1
  const seed = (m.seed + 91417 * m.i.log.length + (m.first ? 73913 : 0)) | 0
  const {
    direction = 1,
    style: oldStyle,
    line = 0,
    length = 4.2,
    plan = 'balanced',
    aim = 0,
  } = g || m.tactics || {}
  const { styles } = profile(m.c.home, bowler)
  const style = styles.includes(oldStyle) ? oldStyle : styles[0]
  g = {
    hand,
    direction,
    bowler,
    batting,
    seed,
    style,
    line,
    length,
    plan,
    aim,
    prefs,
    stroke: m.stroke || 'auto',
    phase: intro || entry ? 'intro' : 'setup',
    intro: entry ? 2.28 : 0,
    guardStart: clock,
    time: -1.42,
    field:
      !batting && plan === 'custom'
        ? (g || m.tactics).field
        : formation(batting ? 'auto' : plan, m.i.log, hand),
    shot: null,
    r: null,
    replay: false,
    release: false,
  }
  if (repeat) {
    // Every attempt still counts in the practice stats. Preserve the actual
    // flight (including seam deviation) and field, even across an over.
    g.seed = repeat.seed
    g.input = repeat.input
    g.field = repeat.field
    g.d = repeat.d
    g.stock = repeat.stock
  } else if (batting) {
    const opt = { seed, hand, difficulty: m.c.difficulty, pitch: m.c.pitch, age: m.i.balls, history: m.i.log }
    if (m.c.mode !== 'nets') Object.assign(opt, bowlingParams(m, bowler, cpuStyle(m, seed), seed))
    if (m.c.difficulty === 'club' && !m.i.log.length && !m.drill)
      Object.assign(opt, { style: 'pace', speed: 126, line: 0.09 * hand, length: 5.6 })
    if (m.c.mode === 'nets' && m.drill) opt.style = m.drill
    g.input = opt
    g.d = makeDelivery(opt)
    g.field[0] = { x: 0, z: g.d.keeperZ }
    g.d.noBall = !!m.i.log.length && Math.abs(seed % 83) === 8
  } else delivery()
  scene.prepare(m)
  scene.render(g, 0, clock)
  if (intro || entry) play.innerHTML = ui.opener(m, entry)
  else drawControls()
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
      btn('drill', (m.drill || 'Mixed') + ' balls', 'swap', 'drill') +
        btn('hand', g.hand === -1 ? 'Left hand' : 'Right hand', 'swap', 'drill stance'),
    )
  }
}
function delivery(error = 0) {
  const bias = Math.sin(g.seed * 42.37)
  const params = bowlingParams(m, g.bowler, g.style, g.seed, true, g.direction)
  g.input = {
    seed: g.seed,
    difficulty: m.c.difficulty,
    ...params,
    line: g.line + bias * error * 0.81,
    length: g.length + Math.cos(g.seed) * error * 2.2,
    speed: params.speed - error * 12,
  }
  g.d = attackSpin(m, makeDelivery(g.input))
  g.field[0] = { x: 0, z: g.d.keeperZ }
}
function release() {
  if (g.batting || g.release || g.phase !== 'active') return
  const error = clamp(Math.abs(g.time + 0.32) / 0.42)
  g.release = true
  delivery(error)
  g.d.noBall = g.time > -0.065 && g.time < 0
  const { need, left, limit, striker } = current(m)
  g.d.freeHit = !!m.i.freeHit
  g.shot = chooseShot({
    slot: m.i.striker,
    faced: striker.balls,
    left,
    limit,
    history: m.i.log,
    wickets: m.i.wickets,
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
  if (m.c.mode !== 'nets') {
    if (!m.i.log.length) sound.say('opening')
    else if (current(m).left === 1 && m.i.log.at(-1).legal) sound.say('last')
    else if (m.i.wickets === 2 && m.i.log.at(-1).wicket) sound.say('twoDown')
    else if (g.d.style === 'spin' && m.i.log.at(-1).style !== 'spin') sound.say('spinner')
  }
  m.tactics = {
    direction: g.direction,
    style: g.style,
    line: g.line,
    length: g.length,
    plan: g.plan,
    aim: g.aim,
    field: g.field,
  }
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
  cancelSwipe()
  if (!g.shot) g.shot = { timing: null, aim: 0, type: 'drive', loft: false }
  g.r = g.pending || simulate()
  g.running = !!(g.batting && g.r.callRuns && g.r.maxRuns && g.prefs.runs === 'manual')
  if (g.running) {
    g.calls = [[0, 0]]
    g.r = adjudicate(m, g.d, g.r.callRuns(0))
  }
  const r = g.r
  if (r.hit) {
    sound.knock(r.quality)
    impact()
    if (m.c.mode !== 'nets' && r.fieldTime > 1.6) {
      if (r.edge) sound.say('edge')
      else if (g.shot.loft && r.landedAt == null) sound.say(r.quality > 0.88 ? 'power' : 'air')
      else if (r.quality > 0.86 && Math.abs(g.seed) % 3 === 0) sound.say('stroke')
    }
  } else if (r.pad) {
    sound.effect('pad', 0.68, 0.93)
    impact()
  } else sound.tick(156, 82, 0.15, 0.12)
  $('controls').hidden = true
  $('action').hidden = false
  $('action').innerHTML = action(g)
  g.phase = 'flight'
  runningUI()
}
function runningUI() {
  if (g.replay || !g.running || g.phase !== 'flight') return
  const t = Math.max(0, g.time - g.d.contactTime)
  const { min, max } = g.r.runWindow(t)
  const need = Math.max(0, m.i.target - m.i.runs)
  const limit = need ? Math.min(max, Math.max(0, need - Number(g.d.noBall || g.r.extra === 'Wide'))) : max
  const n = g.r.attempts
  const key = min + ' ' + n + ' ' + limit
  if (g.runKey === key) return
  g.runKey = key
  play.querySelector('.calls').hidden = min === limit
  play.querySelector('[data-do="run"]').disabled = n >= limit
  play.querySelector('[data-do="stay"]').disabled = n <= min
  $('requested').textContent = n
}
function runCall(change) {
  if (g.phase !== 'flight' || g.replay || !g.running || paused) return
  const button = play.querySelector(change > 0 ? '[data-do="run"]' : '[data-do="stay"]')
  if (button.disabled) return
  const count = g.r.attempts + change,
    time = Math.max(0, g.time - g.d.contactTime)
  g.calls.push([count, time])
  g.r = adjudicate(m, g.d, g.r.callRuns(count, time))
  impact()
  runningUI()
}
function finish() {
  if (g.phase === 'result') return
  const r = g.r
  g.frozen = false
  if (g.replay) {
    g.technique = false
    g.check = false
    g.replay = false
    g.angle = null
    scene.reset()
  } else {
    // Keep the pair on camera through the replay. record() may change
    // ends or replace a dismissed player before the next ball starts.
    const { striker, partner } = current(m)
    g.pair = { striker, partner }
    const before = striker.runs
    if (g.batting) m.tactics.aim = g.aim
    const film = m.c.mode !== 'nets' ? capture(g, m.i) : null
    record(m, r)
    if (film && (r.wicket || r.boundary || film.close || m.state !== 'live')) m.i.log.at(-1).film = film
    g.milestone = Math.floor(before / 50) < Math.floor((before + r.batRuns) / 50) ? before + r.batRuns : 0
    if (!g.batting) {
      const { style, line, length, variation, direction, hand } = g.d
      m.previous = { style, line, length, variation, direction, hand }
    }
    if (m.state === 'final') {
      completeRound(m)
      stats = career(m, stats)
      save('stats', stats)
    }
    saveMatch()
    sound.say(resultCall(m, g))
    if (r.boundary || r.wicket) {
      sound.cheer(r.boundary === 'Four' ? 0.44 : 0.64)
      impact()
    }
  }
  g.phase = 'result'
  // A miss holds on the broken stumps longer than a hit. Skipping may
  // jump forward, but never replay the release of the top hand.
  g.time = Math.max(g.time, g.d.contactTime + r.duration + 0.25)
  $('action').hidden = true
  $('feedback').hidden = false
  $('feedback').innerHTML = feedback(g, m)
  play.querySelector('.hud').outerHTML = ui.score(m, true, g.pair)
  $('delivery').textContent = Math.round(g.d.speed) + ' km/h / ' + g.d.label
}
function replay(mode = 'full') {
  if (g.phase !== 'result') return
  const check = mode === 'crease'
  const technique = mode === 'bat'
  const review = check || technique
  const { d, r } = g
  scene.reset()
  g.replay = true
  g.phase = 'flight'
  g.check = check
  g.technique = technique
  g.path = technique
  g.time = check ? d.contactTime + r.duration : technique ? d.contactTime : 0
  g.angle = check ? 'crease' : 'side'
  g.rate = review ? 0.25 : 0
  g.frozen = false
  $('feedback').hidden = true
  $('action').hidden = false
  const min = check
    ? Math.max(d.contactTime + (r.throwTime ?? 0), g.time - 0.46)
    : technique
      ? g.time - 0.97
      : 0
  const running = r.runningRuns > 0 || r.wicket === 'Run out'
  const max =
    d.contactTime +
    (technique ? Math.min(0.52, running ? r.runStart : Infinity, r.duration + 0.23) : r.duration + 0.25)
  const panel = review
    ? '<div id="decision"><label>' +
      (technique ? 'Bat cam' : 'Crease camera') +
      '</label><strong></strong><small></small></div>'
    : ''
  const steps = review ? btn('step:-1', '', 'back', 'frameStep') + btn('step:1', '', 'next', 'frameStep') : ''
  $('action').innerHTML = `${panel}<div class="replayBar ${review ? 'reviewing' : ''}">
    ${ib('freeze', 'pause', 'Pause replay')}${steps}${technique ? '<button data-do="path" aria-pressed="true">Path</button>' : ''}${check ? '' : btn('angle', 'Side', 'swap')}${btn('rate', review ? '0.25×' : 'Auto', null, 'playRate')}
    <input id="scrub" aria-label="Replay position" type="range" min="${min}" max="${max}" step="any" value="${g.time}">
    ${btn('skip', 'Done', 'skip')}
  </div>`
  $('scrub').addEventListener('input', (e) => seek(Number(e.target.value)))
  if (review) {
    const buttons = play.querySelectorAll('.frameStep')
    buttons[0].setAttribute('aria-label', 'Previous frame')
    buttons[1].setAttribute('aria-label', 'Next frame')
    seek(g.time)
  }
}
function seek(time) {
  const scrub = $('scrub')
  g.time = clamp(time, Number(scrub.min), Number(scrub.max))
  scrub.value = g.time
  freeze(true)
  scene.reset()
  decision()
  scene.render(g, 0, clock)
}
function decision() {
  if (g.technique) {
    const diff = Math.round((g.time - g.d.contactTime) * 1000)
    $('decision').querySelector('strong').textContent = g.shot.type + ' / ' + g.r.timingLabel
    $('decision').querySelector('small').textContent = diff
      ? Math.abs(diff) + ' ms ' + (diff < 0 ? 'before' : 'after')
      : g.r.hit
        ? 'Bat contact'
        : 'Ball at crease'
    return
  }
  if (!g.check) return
  const diff = Math.round((g.time - g.d.contactTime - g.r.duration) * 1000)
  $('decision').querySelector('strong').textContent = diff < 0 ? 'Checking' : g.r.wicket ? 'Out' : 'Not out'
  $('decision').querySelector('small').textContent =
    diff === 0 ? 'Stumps struck' : Math.abs(diff) + ' ms ' + (diff < 0 ? 'before' : 'after')
}
function freeze(value) {
  g.frozen = value
  play.querySelector('[data-do="freeze"]').outerHTML = ib(
    'freeze',
    value ? 'play' : 'pause',
    value ? 'Play replay' : 'Pause replay',
  )
}
function openPlay() {
  if (g.phase !== 'intro') return
  g.phase = 'setup'
  g.guardStart = clock
  drawControls()
  scene.render(g, 0, clock)
}
function advance(dt) {
  const { d, r, phase, batting, replay } = g
  if (g.frozen) return
  if (phase === 'intro') {
    const old = g.intro
    g.intro += dt
    if (old < 2.28 && g.intro >= 2.28) play.innerHTML = ui.opener(m, true)
    if (old < 5.13 && g.intro >= 5.13) sound.effect('bounce', 0.27, 0.7)
    if (g.intro >= 5.48) openPlay()
    return
  }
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
  g.time += battingStep(g, u, dt, replay && g.rate ? g.rate : g.running && !replay && u > 0 ? 0.94 : speed)
  // Render the instant of impact even when two frames straddle it.
  if (u < 0 && g.time >= d.contactTime) g.time = d.contactTime
  runningUI()
  if (replay) {
    if (g.technique && (g.time >= Number($('scrub').max) || (u < 0 && g.time === d.contactTime))) {
      g.time = Math.min(g.time, Number($('scrub').max))
      freeze(true)
    }
    if (g.check && old < d.contactTime + r.duration && g.time >= d.contactTime + r.duration) {
      g.time = d.contactTime + r.duration
      freeze(true)
    }
    $('scrub').value = g.time
    decision()
  }
  if (!batting && !g.release && g.time >= 0) release()
  if (old < 0 && g.time >= 0 && !replay) {
    $('delivery').textContent =
      batting && prefs.guide === 'on'
        ? g.d.lengthLabel + ' / ' + g.d.suggestedType
        : Math.round(g.d.speed) + ' km/h / ' + g.d.label
    sound.foot(5, 0.25)
  }
  if (phase === 'active') {
    const p = (g.time + 1.42) / 1.42
    const step = Math.floor(p * 7)
    if (g.time < -0.22 && step !== g.step) {
      g.step = step
      sound.foot(step, 0.04 + p * 0.13)
    }
    meter()
    if (g.time >= g.d.contactTime) contact()
  }
  if (g.d.bounceTime <= g.d.contactTime && old < g.d.bounceTime && g.time >= g.d.bounceTime) {
    sound.effect('bounce', 0.56, g.d.pitch === 'dry' ? 0.8 : 1.04)
  }
  if (replay && u < 0 && g.time >= d.contactTime && r.hit) sound.knock(0.72)
  if (r) {
    if (r.landedAt && u < r.landedAt && g.time - d.contactTime >= r.landedAt)
      sound.effect('bounce', 0.32, 0.82)
    if (r.fielderIndex >= 0 && u < r.fieldTime && g.time - d.contactTime >= r.fieldTime)
      sound.effect('glove', 0.52, 0.97)
    if (r.throwBounce && u < r.throwBounce && g.time - d.contactTime >= r.throwBounce)
      sound.effect('bounce', 0.35, 0.9)
    if (
      !replay &&
      r.boundary &&
      r.fieldTime > 1.4 &&
      u < r.fieldTime - 0.92 &&
      g.time - d.contactTime >= r.fieldTime - 0.92
    )
      sound.cheer(0.26)
    if (
      u < r.duration &&
      g.time - d.contactTime >= r.duration &&
      (r.stumping || ['Bowled', 'Run out'].includes(r.wicket) || (r.runMargin != null && r.runMargin < 0.45))
    ) {
      sound.effect('wicket', 1.23)
    }
    if (u > r.duration + (r.hit ? 0.24 : 0.52)) finish()
  }
}
function clipAt(n) {
  if (n >= reel.clips.length) return endClips()
  reel.n = Math.max(0, n)
  const playhead = loadClip(m, reel.clips[reel.n])
  reel.state = playhead
  scene.prepare(playhead.lineup, playhead.bowler)
  scene.render(playhead, 0, 0)
  play.innerHTML = clipBar(m, reel.clips, reel.n, paused)
  lastFrame = performance.now()
}
function holdClips(value) {
  paused = value
  lastFrame = performance.now()
  play.innerHTML = clipBar(m, reel.clips, reel.n, value)
}
function endClips() {
  reel = null
  show('summary')
}
function playClips(now) {
  const s = reel.state,
    { d, r } = s
  const before = s.time - d.contactTime
  const slow =
    (before > -0.22 && before < 0.27) ||
    ((r.stumping || r.wicket === 'Run out') && Math.abs(before - r.duration) < 0.21)
  s.time += battingStep(s, before, clamp((now - lastFrame) / 1000, 0, 0.068), slow ? 0.35 : 1.27)
  lastFrame = now
  if (before < 0 && s.time >= d.contactTime) s.time = d.contactTime
  const u = s.time - d.contactTime
  if (before < 0 && u >= 0 && r.hit) sound.knock(0.75)
  if (before < r.fieldTime && u >= r.fieldTime && r.fielderIndex >= 0) sound.effect('glove', 0.38)
  if (before < r.duration && u >= r.duration) {
    if (['Bowled', 'Run out', 'Stumped'].includes(r.wicket)) sound.effect('wicket')
    if (r.wicket || r.boundary) sound.cheer(0.26)
  }
  if (u > r.duration + 0.75) return clipAt(reel.n + 1)
  scene.render(s, 0, s.time)
}
function frame(now) {
  requestAnimationFrame(frame)
  if (screen === 'clips' && !paused) return playClips(now)
  if (screen !== 'play' || paused || updating) return
  const real = (now - tick) / 1000
  tick = now
  if (g.phase === 'result' && g.time >= g.d.contactTime + g.r.duration + 2.3) return
  if (g.phase === 'setup' && now - lastFrame < 40) return
  const dt = Math.min((now - lastFrame) / 1000, 0.068)
  lastFrame = now
  if (g.frozen) return scene.refine(g, clock, now)
  if (g.phase === 'active' || g.phase === 'flight') scene.adapt(real)
  clock += dt
  if (g.phase === 'result') g.time += dt
  else advance(dt)
  scene.render(g, dt, clock)
}
function aimAt(angle) {
  g.aim = clamp(angle, -2.63, 2.63)
  $('arrow').setAttribute('transform', 'rotate(' + (g.aim * 180) / Math.PI + ' 100 112)')
  $('zone').textContent = aimNames[(Math.round((g.aim * g.hand * 9) / (2 * Math.PI)) + 9) % 9]
}
function point(e) {
  if (swipe && swipe.id === e.pointerId) return moveSwipe(e)
  if (overlay === 'field') return dragFielder(e, g)
  const el = e.target.closest('#aim,#length')
  if (!el || paused || g.shot || g.phase === 'flight' || g.phase === 'result') return
  const rect = el.getBoundingClientRect(),
    x = (e.clientX - rect.x) / rect.width,
    y = (e.clientY - rect.y) / rect.height
  if (el.id === 'aim') {
    aimAt(g.prefs.camera === 'tv' ? Math.atan2(0.5 - x, y - 0.44) : Math.atan2(x - 0.5, 0.56 - y))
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
    sound.setCommentary(prefs.commentary === 'on')
    if (k === 'graphics') scene?.configure(prefs)
    dialog('settings')
  } else {
    config[k] = k === 'overs' ? Number(v) : v
    show('setup')
  }
}
function pause() {
  if (screen === 'clips') return holdClips(true)
  cancelSwipe()
  if (screen === 'play' && !paused) dialog('pause')
}
function newMatch(c) {
  const game = start(c)
  if (c.mode === 'cup') game.cup = newCup(c)
  return launch(game)
}
function dispatch(cmd) {
  const [op, key, val] = cmd.split(':')
  if (updating) return
  if (op === 'clips' && screen === 'summary') {
    reel = { clips: highlights(m) }
    show('clips')
    return clipAt(0)
  }
  if (screen === 'clips') {
    if (op === 'clip') return clipAt(reel.n + Number(key))
    if (op === 'hold') return holdClips(!paused)
    if (op === 'endClips') return endClips()
    return
  }
  if (op === 'venue') {
    const grounds = Object.keys(venues)
    config.venue = grounds[(grounds.indexOf(config.venue) + 1) % grounds.length]
    return show('setup')
  }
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
    chart = (chart + 1) % 3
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
    if (config.first === 'toss' && config.mode !== 'chase') {
      coin = null
      return show('toss')
    }
    return newMatch(config)
  }
  if (op === 'call' && screen === 'toss' && !coin) {
    const face = Math.random() < 0.5 ? 'heads' : 'tails'
    coin = {
      face,
      won: face === key,
      first:
        config.pitch === 'dry'
          ? 'bowl'
          : config.pitch === 'green' || config.day === 'night'
            ? 'bat'
            : Math.random() < 0.5
              ? 'bat'
              : 'bowl',
    }
    return show('toss')
  }
  if (op === 'take' && screen === 'toss' && coin) {
    return newMatch({ ...config, first: coin.won ? key : coin.first })
  }
  if (op === 'aspect' && overlay === 'track') {
    g.side = !g.side
    modal.innerHTML = tracking(g)
    return
  }
  if (op === 'track' && g.phase === 'result') return dialog('track')
  if (op === 'run' || op === 'stay') return runCall(op === 'run' ? 1 : -1)
  if (op === 'attack' && g.phase === 'setup' && hasChoice(m)) return dialog('attack')
  if (op === 'choose' && overlay === 'attack' && selectBowler(m, Number(key))) {
    close()
    saveMatch()
    return nextBall()
  }
  if (op === 'direction' && g.phase === 'setup') {
    g.direction *= -1
    delivery()
    return drawControls()
  }
  if (op === 'rate' && g.replay) {
    const rates = g.technique ? [0, 0.25, 0.1, 0.5, 1, 2] : [0, 0.25, 0.5, 1, 2]
    g.rate = rates[(rates.indexOf(g.rate) + 1) % rates.length]
    play.querySelector('.playRate').textContent = g.rate ? g.rate + '×' : 'Auto'
    return
  }
  if (op === 'standings') return dialog('standings')
  if (op === 'round') return launch(nextRound(m))
  if (op === 'switch') {
    changeEnds(m)
    delete m.tactics
    return launch(m)
  }
  if (op === 'rematch') return launch(start(m.c))
  if (op === 'advance' && g.phase === 'setup' && g.batting && g.d.style === 'spin') {
    if (g.d.advance) g.d = g.stock
    else {
      g.stock = g.d
      g.d = stepOut(g.d)
    }
    return drawControls()
  }
  if (op === 'stroke') {
    const types = ['auto', 'drive', 'pull', 'cut', 'sweep']
    m.stroke = types[(types.indexOf(m.stroke || 'auto') + 1) % types.length]
    g.stroke = m.stroke
    return drawControls()
  }
  if (op === 'hand' && m.c.mode === 'nets' && g.phase === 'setup') {
    m.practiceHand = -g.hand
    return nextBall()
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
    g.field = formation(key, m.i.log, g.hand)
    g.field[0].z = g.d.keeperZ
    return dialog('field')
  }
  if (op === 'openPlay') return openPlay()
  if (op === 'ready') return begin()
  if (op === 'release') return release()
  if (op === 'skip' && g.phase === 'flight') return finish()
  if (op === 'freeze') {
    if (g.technique && g.frozen && g.time >= Number($('scrub').max)) seek(Number($('scrub').min))
    return freeze(!g.frozen)
  }
  if (op === 'path' && g.technique) {
    g.path = !g.path
    play.querySelector('[data-do="path"]').setAttribute('aria-pressed', g.path)
    return scene.render(g, 0, clock)
  }
  if (op === 'angle') {
    g.angle = g.technique
      ? { side: 'grip', grip: 'front', front: 'behind', behind: 'blade', blade: 'side' }[g.angle]
      : { side: 'end', end: 'aerial', aerial: 'crease', crease: 'side' }[g.angle]
    play.querySelector('[data-do="angle"]').outerHTML = btn(
      'angle',
      g.angle === 'end' ? 'End on' : g.angle,
      'swap',
    )
    return scene.render(g, 0, clock)
  }
  if (op === 'creaseCheck') return replay('crease')
  if (op === 'batCam') return replay('bat')
  if (op === 'repeat' && m.c.mode === 'nets' && g.phase === 'result') return nextBall(false, g)
  if (op === 'step' && (g.check || g.technique) && g.replay) {
    const hz = g.check ? 60 : g.rate === 0.1 ? 480 : 120
    const next = g.time + Number(key) / hz
    // A free scrub can leave the contact frame between two arrow steps.
    const impact = g.d.contactTime
    if (g.technique && Math.abs(g.time - impact) > 1e-7 && (g.time - impact) * (next - impact) <= 0)
      return seek(impact)
    return seek(next)
  }
  if (op === 'replay') return replay()
  if (op === 'next' && g.phase === 'result') return nextBall()
}
window.backGame = () => {
  if (updating) return true
  if (overlay) close()
  else if (screen === 'clips') endClips()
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
  if (screen === 'clips') scene.render(reel.state, 0, clock)
  if (scene && screen === 'play') scene.render(g, 0, clock)
  if (innerHeight > innerWidth) pause()
})
let swipe
function cancelSwipe() {
  if (!swipe) return
  swipe.line.remove()
  swipe.label.remove()
  swipe = null
}
function moveSwipe(e) {
  if (g.phase !== 'active' || g.shot || paused) return cancelSwipe()
  const dx = e.clientX - swipe.x,
    dy = e.clientY - swipe.y
  const len = Math.hypot(dx, dy)
  if (len < innerHeight * 0.055) {
    swipe.hit = null
    swipe.label.hidden = swipe.line.hidden = true
    return
  }
  swipe.hit = len >= innerHeight * 0.23 ? 'loft' : 'ground'
  swipe.label.hidden = swipe.line.hidden = false
  swipe.line.style.width = len + 'px'
  swipe.line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)'
  const sign = prefs.camera === 'tv' ? -1 : 1
  aimAt(Math.atan2(dx * sign, -dy * sign))
  swipe.label.textContent = swipe.hit + ' / ' + $('zone').textContent
}
document.addEventListener('pointercancel', (e) => {
  if (e.pointerId === swipe?.id) cancelSwipe()
})
document.addEventListener('pointerup', (e) => {
  if (!swipe || swipe.id !== e.pointerId) return
  moveSwipe(e)
  if (swipe?.hit) swing(swipe.hit)
  cancelSwipe()
})
document.addEventListener('pointerdown', (e) => {
  sound.init()
  if (overlay === 'field') return dragFielder(e, g)
  if (
    screen === 'play' &&
    !paused &&
    g.phase === 'active' &&
    g.batting &&
    !swipe &&
    !g.shot &&
    !e.target.closest('button,#aim,#swing,.hud')
  ) {
    const line = document.createElement('div')
    const label = document.createElement('div')
    label.className = 'swipeLabel'
    line.className = 'swipe'
    line.hidden = label.hidden = true
    line.style.left = e.clientX + 'px'
    line.style.top = e.clientY + 'px'
    play.append(line, label)
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, line, label }
    play.setPointerCapture(e.pointerId)
    return
  }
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
    if (g.phase === 'intro') openPlay()
    else if (g.phase === 'setup') begin()
    else if (g.phase === 'result') nextBall()
    else if (g.phase === 'flight') finish()
    else if (g.batting) swing('ground')
    else release()
  }
  if (k === 'l') swing('loft')
  if (k === 'b') swing('defend')
  if (k === 'y') runCall(1)
  if (k === 'n') runCall(-1)
  if (k === 'r') replay()
  if (
    g.batting &&
    ['active', 'setup'].includes(g.phase) &&
    ['arrowleft', 'arrowright', 'arrowup'].includes(k)
  )
    aimAt(k === 'arrowup' ? 0 : g.aim + (k === 'arrowleft' ? -0.25 : 0.25))
})
show('home')
requestAnimationFrame(frame)
