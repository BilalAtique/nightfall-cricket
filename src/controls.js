import { profile, styleNames, hasChoice } from './bowling.js'
import { current } from './match.js'
import { btn, icon } from './art.js'
import { score } from './screens.js'
import { defaultField } from './sim.js'

export function formation(kind, logs, hand = 1) {
  const field = defaultField()
  const recent = logs.filter((x) => x.hit).slice(-3)
  if (kind === 'deep' || (kind === 'auto' && recent.filter((x) => Math.abs(x.angle) < 0.27).length > 1)) {
    field[9] = { x: 7, z: -58 }
    field[2] = { x: -33, z: 50 }
    field[5] = { x: 44, z: -41 }
  } else if (kind === 'attack') {
    field[9] = { x: 6, z: 2 }
    field[8] = { x: -6, z: 2 }
    field[10] = { x: -6, z: 8 }
  } else if (kind === 'auto' && recent.length > 1) {
    const angle = recent.at(-1).angle * hand
    if (Math.abs(angle) > 0.3)
      field[angle > 0 ? 10 : 8] = { x: 55 * Math.sin(angle), z: 7 - 55 * Math.cos(angle) }
  }
  if (hand === -1) for (const p of field.slice(2)) p.x *= -1
  return field
}
const map = (
  g,
) => `<div class="radar ${g.prefs.camera === 'tv' ? 'reverse' : ''}" id="aim" aria-label="Shot direction"><svg viewBox="0 0 200 200">
  <circle cx="100" cy="100" r="96" stroke="#ffffffb3" stroke-width="1.3" fill="#091b2db0"/>
  <path d="M4 100h192M100 4v192" stroke="#ffffff36" stroke-dasharray="3 4"/>
  <circle cx="100" cy="100" r="44" fill="#091d2e66" stroke="#ffffff5c"/>
  <rect x="96.5" y="86" width="7" height="28" fill="#c0b394"/>
  <g id="arrow" transform="rotate(${(g.aim * 180) / Math.PI} 100 112)">
    <path d="M100 112 81 19Q100 12 119 19Z" fill="#baff3533"/><path d="M100 112V21" stroke="#c0fa3f" stroke-width="3.5"/>
    <path d="M90 29l10-18 10 18-10-5Z" fill="#c0fa3f"/>
  </g>
  ${g.field.map((p, j) => `<circle cx="${100 + p.x * 1.35}" cy="${100 + p.z * 1.35}" r="${j < 2 ? 3.3 : 4.8}" fill="white" stroke="#071325" stroke-width="1"/>`).join('')}
  <circle cx="100" cy="112" r="6" fill="#c0fa3f"/></svg><label id="zone">Aim</label></div>`
const meter = `<div id="meter" hidden><div class="track"><div></div><b id="marker"></b></div><span id="call">Time your shot</span></div>`
export function controls(g, m) {
  const { bowler, fieldTeam } = current(m)
  const { styles, role, spin } = profile(m.c.home, bowler)
  const change = hasChoice(m)
  const movement = ['swing', 'seam'].includes(g.style)
  const plan = movement ? btn('direction', g.direction === 1 ? 'Away' : 'Into pads', 'swap', 'direction') : ''
  return (
    score(m) +
    `<div id="controls">${
      g.batting
        ? map(g) +
          `
   ${btn('stroke', g.stroke === 'auto' ? 'Auto shot' : g.stroke, 'swap', 'stroke')}
   ${g.d?.style === 'spin' ? '<button class="advance stroke" data-do="advance" aria-pressed="' + Boolean(g.d.advance) + '">' + icon('swap') + (g.d.advance ? 'Advancing' : 'Step out') + '</button>' : ''}
   <div id="swing"><button data-hit="defend">Block</button><button data-hit="loft">${icon('bat')}Loft</button><button data-hit="ground">${icon('bat')}Ground</button></div>
   <div class="prompt" id="start"><span>${g.d?.advance ? 'Meet it early · Watch for the stumping' : g.prefs.guide === 'on' ? 'Tap Ground or Loft in the green zone' : 'Watch the ball and time your shot'}</span>${btn('ready', 'Ready', 'play', 'primary')}</div>`
        : `<div class="styles">
   ${plan}${styles.map((s) => btn('style:' + s, s === 'spin' && spin ? (bowler === 8 ? 'Leg break' : 'Off break') : styleNames[s], null, g.style === s ? 'active' : '')).join('')}</div>
   <div class="attackControl">${change ? btn('attack', fieldTeam.players[bowler] + ' · ' + role, 'swap') : '<span>' + role + '</span>'}</div>
   <div id="length"><span>Yorker</span><span>Full</span><span>Good</span><span>Short</span><i id="spot" style="top:${(8.5 - g.length) * 10}%;left:${50 - g.line * 50}%"></i></div>
   <div class="prompt" id="start"><span>Drag the target, then release in green</span>${btn('ready', 'Bowl', 'ball', 'primary')}</div>
   <div class="bowlBtns">${btn('field', g.plan + ' field', 'target')}${btn('release', 'Release', 'ball', 'primary')}</div>`
    }
   ${meter}</div>
   <div id="action" hidden></div>
   <div id="feedback" hidden></div>`
  )
}
export function action(g) {
  const { r, d } = g
  return `<div class="tracking"><label>${r.hit ? (r.edge ? 'Edge' : g.shot.type) : d.lengthLabel}</label><strong>${Math.round(r.hit ? r.speed : d.speed)}</strong> km/h</div>${g.running ? '<div class="calls"><button data-do="stay">Wait</button><b id="requested">0</b><button data-do="run">Run +</button></div>' : ''}${btn('skip', 'Skip', 'skip', 'skip')}`
}
export function feedback(g, m) {
  const { r, d } = g
  const big = r.wicket ? 'Wicket' : r.boundary || r.outcome
  const label = r.wicket || r.extra || r.timingLabel
  const stat =
    r.boundary === 'Six' ? Math.round(r.distance) + ' m' : Math.round(r.hit ? r.speed : d.speed) + ' km/h'
  const notes = [
    r.runMargin != null && Math.abs(r.runMargin) < 0.45
      ? Math.round(Math.abs(r.runMargin) * 1000) + ' ms ' + (r.runMargin < 0 ? 'short' : 'safe')
      : r.wicket && g.batting
        ? r.timingLabel
        : '',
    r.extra === 'Wide' && r.runs > 1 ? r.runs + ' total' : '',
    r.extra === 'No ball' ? r.runs + ' total' : '',
    g.milestone ? g.milestone + ' runs' : '',
    g.batting && r.hit && !r.wicket ? g.shot.type : '',
  ].filter(Boolean)
  return `<div class="result enter"><div class="resultName ${r.wicket ? 'red' : ''}">${big}</div><div class="reason">${label} <i>/</i> ${stat}</div>${notes.length ? `<div class="extra">${notes.join(' / ')}</div>` : ''}</div>
   <div class="post enter">${btn('replay', 'Replay', 'replay')}${g.shot?.timing != null ? btn('batCam', 'Bat cam', 'bat') : ''}${r.stumping || (r.runMargin != null && Math.abs(r.runMargin) < 0.45) ? btn('creaseCheck', r.stumping ? 'Stump check' : 'Run check', 'target') : ''}${btn('track', r.review ? 'LBW check' : 'Tracking', 'target')}${m.c.mode === 'nets' ? btn('repeat', 'Repeat', 'swap') : ''}${btn('next', m.state === 'live' ? 'Next ball' : m.state === 'interval' ? 'Innings break' : 'Result', 'next', 'primary')}</div>`
}

export function tactics(g) {
  return `<div class="sheet tactic"><section><h2>Set your field</h2>
    <p>Drag the nine white fielders to close the gaps. The keeper and bowler stay in place.</p>
    <div class="group">${['balanced', 'attack', 'deep'].map((k) => `<button data-do="plan:${k}" aria-pressed="${g.plan === k}">${k}</button>`).join('')}</div>
    ${btn('close', 'Back to pitch', 'next', 'primary')}</section>
    <svg id="field" viewBox="-74 -74 148 148">
      <circle r="68" fill="#153e40" stroke="#81bcac" stroke-width=".5"/>
      <circle r="30" stroke-width=".4" fill="#275444" stroke="#74b499" stroke-dasharray="1 1"/>
      <path d="M0-68V68M-68 0h136" stroke="#ffffff32" stroke-width=".32"/>
      <rect x="-2" y="-10" width="4" height="20" fill="#ab966a"/>
      <circle cx="0" cy="9" r="1.8" fill="#baff35"/>
      ${g.field.map((p, j) => `<g data-pos="${j}" transform="translate(${p.x} ${p.z})"><circle r="7.4" fill="transparent"/><circle r="${j > 1 ? 3.35 : 1.8}" stroke="#081626" stroke-width=".52" fill="${j > 1 ? 'white' : '#51dae2'}"/></g>`).join('')}
    </svg></div>`
}
export function dragFielder(e, g) {
  const dot = e.target.closest('[data-pos]')
  if (!dot || Number(dot.dataset.pos) < 2) return
  if (e.type === 'pointerdown') dot.setPointerCapture(e.pointerId)
  if (!dot.hasPointerCapture(e.pointerId)) return
  const rect = dot.ownerSVGElement.getBoundingClientRect()
  const x = (148 * (e.clientX - rect.left)) / rect.width - 74,
    z = (148 * (e.clientY - rect.top)) / rect.height - 74
  const i = Number(dot.dataset.pos)
  if (
    Math.hypot(x, z) > 66 ||
    (Math.abs(x) < 2.6 && Math.abs(z) < 13) ||
    g.field.some((p, j) => j !== i && Math.hypot(p.x - x, p.z - z) < 4.6)
  )
    return
  g.field[i] = { x, z }
  g.plan = 'custom'
  dot.setAttribute('transform', 'translate(' + x + ' ' + z + ')')
  document
    .querySelectorAll('.tactic [aria-pressed]')
    .forEach((el) => el.setAttribute('aria-pressed', 'false'))
}
