import { worm, stand } from './analysis.js'
import { highlights } from './highlights.js'
import { venues, stance } from './lineup.js'
import { profile, options, usage, canBowl } from './bowling.js'
import { roundName } from './cup.js'
import { icon, ib, btn, logo, crest } from './art.js'
import { current, teams, targetFor, formats, overs, rate, verdict } from './match.js'

export function home(saved, sound) {
  return `<div class="home enter">
    <div class="top"><div class="brand">${logo}</div><div class="actions">${ib('sound', sound ? 'volume' : 'mute', 'Sound')}${ib('settings', 'settings', 'Settings')}</div></div>
    <div class="title">
      <h1>NIGHTFALL</h1><div class="subtitle"><span>CRICKET</span><i></i><i></i><i></i></div>
    </div>
    <div class="homeActions">
      ${btn(saved ? 'resume' : 'setup', saved ? (saved.cup ? 'Continue cup' : 'Continue match') : 'Play cricket', 'play', 'primary start')}
      ${saved ? btn('setup', 'New match', 'swap', 'newgame') : ''}
    </div>
    <nav>${btn('nets', 'Practice', 'bat')}${btn('records', 'Records', 'trophy')}${btn('help', 'How to play', 'help')}</nav>
  </div>`
}
const group = (label, key, value, items) =>
  `<div class="option"><label>${label}</label><div class="group">${Object.entries(items)
    .map(
      ([id, text]) =>
        `<button data-do="set:${key}:${id}" aria-pressed="${String(value) === id}">${text}</button>`,
    )
    .join('')}</div></div>`
const header = (name, back = 'home') => `<header>${ib(back, 'back', 'Back')}<h2>${name}</h2></header>`
const levels = { club: 'Club', pro: 'Pro', elite: 'Elite' }
export const surface = (c) =>
  ({
    green: 'Live grass rewards seam and carries through.',
    balanced: 'Even bounce and good pace for stroke play.',
    dry: 'Less pace off the surface and more grip for spin.',
  })[c.pitch] || ''
export function setup(c) {
  const team = (side, label) => {
    const id = c[side],
      t = teams[id]
    return `<div class="team"><label>${label}</label><div class="pick">${ib('cycle:' + side + ':-1', 'back', 'Previous ' + label)}${crest(id, t)}${ib('cycle:' + side + ':1', 'next', 'Next ' + label)}</div><small>${t.city}</small><h3>${t.name}</h3></div>`
  }
  const chase = c.mode === 'chase'
  return `<section class="sheet setup">${header('Match setup')}
    <div class="split">
    <section class="versus"><div class="teams">${team('home', 'Your team')}<em>vs</em>${team('away', c.mode === 'cup' ? 'First rival' : 'Opponent')}</div>
    <div class="venue">${btn('venue', venues[c.venue], 'swap')} <b>/</b> ${btn('lighting', c.day === 'day' ? 'Day match' : 'Night match', 'swap')}</div>
    <div class="surfaces">${group('Pitch', 'pitch', c.pitch, { balanced: 'Balanced', green: 'Green', dry: 'Dry' })}
    <small>${surface(c)}</small></div></section>
    <aside>${group('Format', 'mode', c.mode, { chase: 'Chase', match: 'Match', cup: 'Cup' })}
      ${group(chase ? 'Overs' : 'Overs per side', 'overs', c.overs, { 1: 1, 2: 2, 5: 5, 10: 10, 20: 20 })}
      ${group('Difficulty', 'difficulty', c.difficulty, levels)}
      ${chase ? `<div class="brief">${icon('target')} Score ${targetFor(c)} runs in ${c.overs * 6} balls</div>` : group('Start with', 'first', c.first, { bat: 'Batting', bowl: 'Bowling', toss: 'Toss' })}
      ${btn('start', c.mode === 'cup' ? 'Start cup' : 'Start match', 'play', 'primary')}
    </aside></div></section>`
}
export function settings(p) {
  return `<h2>Settings</h2><div class="settingsGrid">${group('Sound', 'audio', p.audio, { on: 'On', off: 'Off' })}${group('Commentary', 'commentary', p.commentary, { on: 'On', off: 'Off' })}${group('Graphics', 'graphics', p.graphics, { auto: 'Auto', low: 'Smooth', high: 'Detail' })}
    ${group('Timing guide', 'guide', p.guide, { on: 'On', off: 'Off' })}${group('Batting camera', 'camera', p.camera, { close: 'Crease', wide: 'High', tv: 'Broadcast', helmet: 'Helmet' })}
    ${group('Running', 'runs', p.runs, { auto: 'Auto', manual: 'Call runs' })}
    ${group('Match intro', 'intro', p.intro, { on: 'On', off: 'Off' })}${group('Haptics', 'haptic', p.haptic, { on: 'On', off: 'Off' })}</div>${btn('close', 'Done', null, 'primary')}`
}
export function help() {
  return `<h2>How to play</h2>
    <article>${icon('target')}<div><h4>Pick your gap</h4>Drag on the field map to aim between the white fielders. Aim stays set. Drive full balls straight. Aim square for short balls. Tap Auto Shot to choose your stroke.</div></article>
    <article>${icon('bat')}<div><h4>Time your swing</h4>Tap Ready. When the marker reaches green, tap Ground for control or Loft for power. Block protects your wicket. You can also swipe on the field, lifting your finger in green. A longer swipe lofts it. Against spin, Step out gives drives more power but risks a stumping.</div></article>
    <article>${icon('ball')}<div><h4>Bowl to a plan</h4>Pick a delivery and move the target on the pitch map. Tap Bowl, then Release in the green zone. Tap the field button to reposition your fielders.</div></article>
    <p>Tap the bowler before an over to change the attack. Pick Call runs in Settings to send your batters or cancel an unstarted run. Tap the score for the innings and wagon wheel. After each ball, tap Tracking to inspect the flight.</p>
    ${btn('close', 'Got it', null, 'primary')}`
}
export function records(r = {}) {
  const data = [
    ['Played', r.played],
    ['Won', r.won],
    ['Cups', r.cups],
    ['Runs', r.runs],
    ['Top score', r.high],
    ['Strike rate', r.balls ? ((r.runs * 100) / r.balls).toFixed(1) : 0],
    ['Sixes', r.sixes],
    ['Longest six', (r.longest || 0) + ' m'],
    ['Wickets', r.wickets],
  ]
  return `<h2>Records</h2><div class="stats">${data.map(([k, v]) => `<div><label>${k}</label><b>${typeof v === 'number' ? v.toLocaleString('en-US') : v || 0}</b></div>`).join('')}</div><p>Completed matches and run chases on this device.</p>${btn('close', 'Done', null, 'primary')}`
}
export function score(m, completed = false) {
  const { i, c } = m,
    {
      left,
      need,
      battingTeam: t,
      practice,
      batting,
      bowler,
      fieldTeam: f,
      striker: s,
      partner: p,
    } = current(m)
  const last = completed ? i.log.at(-1) : null
  const marks = i.log
    .filter((x) => Math.floor(x.ball / 6) === Math.floor((last?.ball ?? i.balls) / 6))
    .slice(-7)
  const head = practice ? 'Practice' : i.target ? `${need} off ${left}` : `Run rate ${rate(i.runs, i.balls)}`
  return `<div class="hud"><button class="score" data-do="card" aria-label="Scorecard"><div class="line">
  <b style="--team:${t.primary}">${t.code}</b><strong>${i.runs}/${i.wickets}</strong>
  <span>${overs(i.balls)}${practice ? '' : ' (' + c.overs + ')'}</span><em>${head}</em></div>
  <div class="line sub"><span>${s.name}* <b>${s.runs} (${s.balls})</b></span>${practice ? '' : `<span>${p.name} <b>${p.runs} (${p.balls})</b></span>`}
  <div class="marks">${marks.map((x) => `<i class="${x.wicket ? 'red' : x.boundary ? 'lime' : ''}">${x.wicket ? 'W' : x.extra === 'No ball' ? 'Nb' : x.extra === 'Wide' ? 'Wd' : x.extra === 'Bye' ? 'B' : x.extra ? 'Lb' : x.runs || '•'}</i>`).join('')}</div></div></button>
  <div class="bowler"><b>${batting ? 'Bowler' : 'Bowling'} &nbsp; ${f.players[last?.bowler ?? bowler]}</b><small id="delivery">${stance(m) === -1 && !completed ? 'LHB · ' : ''}${i.freeHit ? 'Free hit' : m.cup ? roundName(m.cup.history.length - Number(!!m.roundDone)) : practice ? 'Training' : formats[c.mode]} / ${c.difficulty}</small></div>
  ${ib('pause', 'pause', 'Pause')}</div>`
}
export function wheel(i) {
  const shots = i.log
    .filter((x) => x.hit && x.rope)
    .map((x) => {
      const len = Math.min(100, x.rope * 1.32)
      return `<path d="M100 111l${Math.sin(x.angle) * len} ${-Math.cos(x.angle) * len}" stroke="${x.wicket ? '#fc6377' : x.boundary === 'Six' ? '#bcff31' : x.boundary ? '#37dfef' : '#91aacc'}" stroke-width="1.7" />`
    })
  return `<svg class="wheel" viewBox="0 0 200 200"><circle cx="100" cy="100" r="98" fill="#113740" stroke="#649692"/><circle cx="100" cy="100" r="43" fill="#17464a" stroke="#679792" stroke-dasharray="4 4"/><rect x="96" y="86" width="8" height="28" fill="#b39e73"/>${shots.join('')}</svg>`
}
export function scorecard(m, i, chart = 0) {
  const pitch = chart === 1
  const partnership = stand(i)
  const progress = chart === 2
  const players = i.players.filter((p, n) => p.balls || p.out || n === i.striker || n === i.partner)
  const tabs = m.first ? [m.first, m.i] : [m.i]
  return `<section class="sheet card">${header('Scorecard', 'close')}
    <div class="board"><div class="numbers">
    <div class="tabs">${tabs.map((k, j) => btn('tab:' + j, teams[k.team].code + ' &nbsp; ' + k.runs + '/' + k.wickets, null, i === k ? 'selected' : '')).join('')}<span>${overs(i.balls)} overs</span></div>
    <table><thead><tr><th>Batter</th><th></th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>
    ${players.map((p) => `<tr><td>${p.name}${p === i.players[i.striker] && !p.out ? '*' : ''}</td><td>${p.detail || p.out || 'Not out'}</td><td>${p.runs}</td><td>${p.balls}</td><td>${p.fours}</td><td>${p.sixes}</td><td>${p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : '–'}</td></tr>`).join('')}</tbody></table>
    <p>Extras &nbsp; ${i.extras} &nbsp; / &nbsp; Run rate &nbsp; ${rate(i.runs, i.balls)}${i.wickets < 10 && m.c.mode !== 'nets' ? ' &nbsp; / &nbsp; Partnership &nbsp; ' + partnership.runs + ' (' + partnership.balls + ')' : ''}</p>
    ${bowlingTable(m, i)}
    ${falls(i)}
    </div><div class="wagon">${btn('chart', progress ? 'Run graph' : pitch ? 'Pitch map' : 'Wagon wheel', 'swap')}${progress ? worm(m, i) : `${pitch ? pitchMap(i) : wheel(i)}<div class="legend"><span>${pitch ? 'Other' : 'Runs'}</span><span>Four</span><span>Six</span><span>Out</span></div>`}</div></div></section>`
}
export function summary(m) {
  const { i, c } = m,
    interval = m.state === 'interval'
  const { title, message } = interval
    ? {
        title: 'Innings break',
        message:
          teams[i.team === c.home ? c.away : c.home].name +
          ' need ' +
          (i.runs + 1) +
          ' from ' +
          c.overs * 6 +
          ' balls',
      }
    : verdict(m)
  return `<section class="end enter">${logo}<h1>${m.cup?.result || title}</h1><h4>${message}</h4>
    <div class="innings">${[m.first, i]
      .filter(Boolean)
      .map(
        (k) =>
          `<div>${crest(k.team, teams[k.team])}<b>${teams[k.team].code}</b><strong>${k.runs}/${k.wickets}</strong><span>(${overs(k.balls)})</span></div>`,
      )
      .join('')}${c.mode === 'chase' ? `<div>Target &nbsp; <strong>${i.target}</strong></div>` : ''}</div>
    <div class="actions finishing">${btn('card', 'Scorecard', 'card')}${highlights(m).length ? btn('clips', 'Highlights', 'replay') : ''}${btn('home', 'Home', 'home')}${interval ? btn('switch', 'Next innings', 'play', 'primary') : m.cup ? btn('standings', 'Standings', 'trophy', 'primary') : btn('rematch', 'Rematch', 'play', 'primary')}</div></section>`
}

export function standings(m) {
  const { table, history, result } = m.cup
  const scores = history.at(-1) || []
  const rounds = history.length
  return `<section class="sheet card">${header('Nightfall Cup', 'close')}
    <div class="board"><div class="numbers">
    <label>League standings</label>
    <table class="league"><thead><tr><th>Club</th><th></th><th>P</th><th>W</th><th>L</th><th>NRR</th><th>Pts</th></tr></thead><tbody>
    ${table.map((row, n) => `<tr class="${row.team === m.c.home ? 'lime' : ''}"><td>${n + 1} &nbsp; ${teams[row.team].city}</td><td>${row.team === m.c.home ? 'You' : ''}</td><td>${row.won + row.lost + row.drawn}</td><td>${row.won}</td><td>${row.lost}</td><td>${row.nrr.toFixed(2)}</td><td>${row.points}</td></tr>`).join('')}</tbody></table>
    <p>Two points for a win, one for a tie. Net run rate separates teams level on points. The top two play the final.</p></div>
    <div class="rounds"><label>${rounds ? roundName(rounds - 1) + ' results' : 'Opening match'}</label>
    ${scores.map((pair) => `<div class="fixture">${pair.map((k) => `<span>${teams[k.team].code} &nbsp; <b>${k.runs}/${k.wickets}</b></span>`).join('')}</div>`).join('')}
    <h3>${result || roundName(rounds)}</h3>
    ${result ? '' : `<p>${teams[m.c.home].name} vs ${teams[rounds < 5 ? m.cup.rounds[rounds][0][1] : table.slice(0, 2).find((k) => k.team !== m.c.home).team].name}</p>`}
    ${m.roundDone && !result ? btn('round', 'Play next', 'play', 'primary') : btn('close', 'Back', 'back', 'primary')}</div></div></section>`
}

function pitchMap(i) {
  const dots = i.log
    .filter((b) => b.pitch && !b.fullToss)
    .map((b) => {
      const x = 100 + b.pitch.x * 24,
        y = 29 + b.pitch.z * 18
      const c = b.wicket ? '#fc6377' : b.boundary === 'Six' ? '#bcff31' : b.boundary ? '#37dfef' : '#91aacc'
      return `<circle cx="${x}" cy="${y}" r="3" fill="${c}" stroke="#081928" stroke-width=".7"/>`
    })
  return `<svg class="wheel" viewBox="0 0 200 200">
    <rect x="57" width="86" height="200" fill="#694f3b"/>
    <rect x="80" width="40" height="200" fill="#79614d"/>
    <path d="M50 191h100M92 198h16M95 194v5m5-5v5m5-5v5" stroke="white" stroke-width="1.5"/>
    <path d="M57 72h86M57 126h86M57 157h86" stroke="#ffffff82" stroke-dasharray="2 2"/>
    <g fill="#d1dfeb" font-size="9"><text x="16" y="39">Short</text><text x="16" y="103">Good</text><text x="16" y="144">Full</text><text x="16" y="177">Yorker</text></g>
    ${dots.join('')}</svg>`
}
function bowlingTable(m, i) {
  const team = teams[i.team === m.c.home ? m.c.away : m.c.home]
  const rows = []
  for (const n of new Set(i.log.map((b) => b.bowler))) {
    const balls = i.log.filter((b) => b.bowler === n)
    const legal = balls.filter((b) => b.legal !== false).length
    const runs = balls.reduce(
      (total, b) =>
        total + (['Bye', 'Leg bye'].includes(b.extra) ? 0 : b.extra === 'No ball' ? 1 + b.bat : b.runs),
      0,
    )
    const wickets = balls.filter((b) => b.wicket && b.wicket !== 'Run out').length
    const dots = balls.filter((b) => b.runs === 0).length
    rows.push(
      `<tr><td>${team.players[n]}</td><td>${overs(legal)}</td><td>${wickets}</td><td>${runs}</td><td>${dots}</td><td>${rate(runs, legal)}</td></tr>`,
    )
  }
  return rows.length
    ? `<table><thead><tr><th>Bowler</th><th>Overs</th><th>W</th><th>R</th><th>Dots</th><th>Econ</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
    : ''
}

export function attack(m) {
  const { fieldTeam: f, bowler } = current(m)
  return `<div class="dialog attack enter"><h2>Bowling change</h2>
    <p>Choose a bowler for over ${1 + Math.floor(m.i.balls / 6)}. Each bowler can bowl up to ${Math.ceil(m.c.overs / 5)} ${m.c.overs > 5 ? 'overs' : 'over'}.</p>
    <div>${options
      .map((k) => {
        const p = profile(m.c.home, k)
        const allowed = canBowl(m, k)
        const last = m.i.log.at(-1)?.bowler === k
        return `<button data-do="choose:${k}" aria-pressed="${bowler === k}" ${allowed ? '' : 'disabled'}><b>${f.players[k]}</b><span>${p.role}</span><small>${p.speed} km/h</small><span>${allowed ? overs(usage(m, k)) + ' ov' : last ? 'Last over' : usage(m, k) === Math.ceil(m.c.overs / 5) * 6 ? 'At limit' : 'Reserved'}</span></button>`
      })
      .join('')}</div>${btn('close', 'Done', null, 'primary')}</div>`
}
export function toss(c, result) {
  const coin = result?.face
  return `<section class="end toss"><label>${venues[c.venue]} &nbsp; / &nbsp; ${c.pitch} pitch</label>
  <div class="coin ${coin ? 'tossed' : ''}">${coin ? coin[0].toUpperCase() : logo}</div>
  <h2>${!coin ? 'Call the toss' : coin + ' · ' + teams[result.won ? c.home : c.away].city + ' win'}</h2>
  <p>${!coin || result.won ? surface(c) : teams[c.away].city + ' choose to ' + (result.first === 'bowl' ? 'bat' : 'bowl') + ' first.'}</p>
  <div class="actions">${!coin ? btn('call:heads', 'Heads', null, 'primary') + btn('call:tails', 'Tails', null, 'primary') : result.won ? btn('take:bat', 'Bat', 'bat', 'primary') + btn('take:bowl', 'Bowl', 'ball', 'primary') : btn('take', 'Take the field', 'play', 'primary')}</div></section>`
}
function falls(i) {
  let score = 0
  const entries = []
  for (const b of i.log) {
    score += b.runs
    if (b.wicket)
      entries.push(
        `${score}–${entries.length + 1} (${i.players[b.dismissed ?? b.id].name}, ${overs(b.ball + Number(b.legal))})`,
      )
  }
  return entries.length ? '<p>Fall of wickets &nbsp; ' + entries.join(' · ') + '</p>' : ''
}

export function opener(m, player = false) {
  const { c } = m,
    { battingTeam: t, fieldTeam: f, need, left, striker } = current(m)
  return `<div class="networkTag">${logo}<span>LIVE</span></div>
    <div class="matchIntro enter">${crest(m.i.team, t)}
      <div><label>${player ? t.city + ' / ' + (stance(m) === -1 ? 'Left' : 'Right') + '-hand bat' : venues[c.venue] + ' / ' + (m.cup ? roundName(m.cup.history.length) : formats[c.mode])}</label>
      <h2>${player ? striker.name : t.city + ' v ' + f.city}</h2>
      <p>${player ? (need ? need + ' needed from ' + left + ' balls' : m.i.log.length ? 'No. ' + (m.i.striker + 1) + ' · ' + m.i.runs + '/' + m.i.wickets : 'Batting first · ' + c.overs + (c.overs === 1 ? ' over' : ' overs')) : (c.day === 'day' ? 'Day' : 'Night') + ' match · ' + c.pitch + ' pitch'}</p></div></div>
    ${btn('openPlay', 'Skip', 'skip', 'skip')}`
}
