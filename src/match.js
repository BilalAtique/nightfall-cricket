import { stance } from './lineup.js'
import { bowlerFor } from './bowling.js'
export const teams = [
  [
    'Karachi',
    'Falcons',
    'KAR',
    '#1459d6',
    '#3af4dc',
    'Azad Raza Zain Hamid Danish Ali Shakir Saad Imran Mateen Sohail',
  ],
  [
    'Lahore',
    'Blaze',
    'LHR',
    '#c52d46',
    '#ffbf42',
    'Iqbal Mani Javed Ahsan Malik Rashid Asif Rehan Karim Haris Amir',
  ],
  [
    'Colombo',
    'Kings',
    'COL',
    '#6230ae',
    '#efc96c',
    'Silva Perera Mendis Dilan Angelo Jayan Suren Kaushal Danuka Manoj Nimal',
  ],
  [
    'Sydney',
    'Surge',
    'SYD',
    '#f6ae16',
    '#0b5d51',
    'Shaw Reid Marsh Keen Hunt Cook Hall Davis Miles Banks Moore',
  ],
  [
    'London',
    'Royals',
    'LDN',
    '#167787',
    '#9af7ff',
    'Lewis Allen Ward Turner Blake Evans Reed Grey Shaw Owen Hunt',
  ],
  [
    'Mumbai',
    'Tigers',
    'MUM',
    '#e35417',
    '#132855',
    'Roy Yadav Khan Verma Das Sharma Rana Nair Kumar Dev Reddy',
  ],
].map(([city, name, code, primary, secondary, players]) => ({
  city,
  name,
  code,
  primary,
  secondary,
  players: players.split(' '),
}))
export const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
export const plural = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's')
export const rate = (runs, balls) => (balls ? ((runs * 6) / balls).toFixed(2) : '0.00')
export const formats = { chase: 'Run chase', match: 'Match', cup: 'Cup', nets: 'Practice' }
export const defaults = {
  home: 0,
  away: 1,
  mode: 'chase',
  day: 'night',
  venue: 'crescent',
  pitch: 'balanced',
  overs: 2,
  difficulty: 'club',
  first: 'bat',
}
export const targetFor = (c) => ({ club: 8, pro: 10, elite: 12 })[c.difficulty] * c.overs + 1

function inning(team, target = 0) {
  return {
    team,
    target,
    runs: 0,
    balls: 0,
    wickets: 0,
    striker: 0,
    partner: 1,
    extras: 0,
    log: [],
    players: teams[team].players.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: '' })),
  }
}
export function start(config) {
  const c = { ...defaults, ...config }
  const bat = ['match', 'cup'].includes(c.mode) && c.first === 'bowl' ? c.away : c.home
  return {
    c,
    i: inning(bat, c.mode === 'chase' ? targetFor(c) : 0),
    first: null,
    state: 'live',
    seed: Math.floor(Math.random() * 2147483647),
  }
}
export function current(m) {
  const { i, c } = m,
    field = i.team === c.home ? c.away : c.home
  return {
    batting: i.team === c.home,
    battingTeam: teams[i.team],
    fieldTeam: teams[field],
    limit: c.overs * 6,
    left: c.overs * 6 - i.balls,
    need: Math.max(0, i.target - i.runs),
    bowler: bowlerFor(m),
    practice: c.mode === 'nets',
    striker: i.players[i.striker],
    partner: i.players[i.partner],
  }
}
export function record(m, r) {
  if (m.state !== 'live') return
  const { i, c } = m,
    { striker, practice, bowler, limit } = current(m)
  const swap = () => {
    ;[i.striker, i.partner] = [i.partner, i.striker]
  }
  const bat = r.batRuns ?? (r.extra ? 0 : r.runs)
  const running = r.runningRuns ?? bat
  i.freeHit = r.extra === 'No ball' || (!!i.freeHit && r.legal === false)
  i.log.push({
    hand: stance(m),
    advance: !!r.advance,
    pitch: r.pitch,
    fullToss: r.fullToss,
    speed: r.deliverySpeed,
    label: r.deliveryLabel,
    length: r.deliveryLength,
    line: r.deliveryLine,
    style: r.deliveryStyle,
    fielder: r.fielderIndex,
    legal: r.legal !== false,
    id: i.striker,
    bowler,
    ball: i.balls,
    runs: r.runs,
    bat,
    extra: r.extra,
    wicket: r.wicket,
    angle: r.aim ?? 0,
    distance: r.distance ?? 0,
    rope: r.ropeDistance ?? r.distance ?? 0,
    hit: r.hit,
    boundary: r.boundary,
  })
  i.runs += r.runs
  i.extras += r.runs - bat
  striker.runs += bat
  if (bat === 4 && r.boundary) striker.fours++
  if (bat === 6 && r.boundary) striker.sixes++
  if (r.legal !== false) {
    i.balls++
    striker.balls++
  }
  if (r.wicket) {
    i.wickets++
    if (!practice) {
      const runner = r.wicket === 'Run out' && r.throwEnd === -1
      const end = runner ? 'partner' : 'striker'
      if (r.wicket === 'Run out' && running % 2 === 0) swap()
      const dismissed = i.players[i[end]]
      dismissed.out = r.wicket
      const field = teams[i.team === c.home ? c.away : c.home]
      const fielder = r.fielderIndex === 1 ? bowler : r.fielderIndex === bowler ? 1 : r.fielderIndex
      const name = field.players[bowler]
      if (r.wicket === 'Caught' && fielder >= 0)
        dismissed.detail = fielder === bowler ? 'c & b ' + name : 'c ' + field.players[fielder] + ' b ' + name
      if (r.wicket === 'Stumped') dismissed.detail = 'st ' + field.players[0] + ' b ' + name
      if (r.wicket === 'LBW') dismissed.detail = 'lbw b ' + name
      if (r.wicket === 'Bowled') dismissed.detail = 'b ' + name
      if (r.wicket === 'Run out' && fielder >= 0)
        dismissed.detail = 'Run out (' + field.players[fielder] + ')'
      i.log.at(-1).dismissed = i[end]
      if (i.wickets < 10) i[end] = i.wickets + 1
    }
  } else if (running % 2 && !practice) swap()
  if (practice) return
  if (i.balls >= limit || i.wickets >= (c.decider ? 2 : 10) || (i.target && i.runs >= i.target)) {
    m.state = ['match', 'cup'].includes(c.mode) && !m.first ? 'interval' : 'final'
  } else if (r.legal !== false && i.balls % 6 === 0) swap()
}
export function changeEnds(m) {
  if (m.state !== 'interval') return
  delete m.previous
  m.first = m.i
  m.i = inning(m.i.team === m.c.home ? m.c.away : m.c.home, m.first.runs + 1)
  m.state = 'live'
}
export function verdict(m) {
  const { i } = m
  if (i.runs === i.target - 1) return { title: 'Match tied', message: 'Scores level', win: false, tie: true }
  const chased = i.runs >= i.target,
    win = chased === (i.team === m.c.home)
  const winner = teams[win ? m.c.home : m.c.away]
  const margin = chased
    ? plural((m.c.decider ? 2 : 10) - i.wickets, 'wicket')
    : plural(i.target - i.runs - 1, 'run')
  return { title: win ? 'Victory' : 'Defeat', message: winner.name + ' won by ' + margin, win }
}
export function career(m, old = {}) {
  const bat = [m.i, m.first].find((i) => i?.team === m.c.home)
  const bowl = [m.i, m.first].find((i) => i && i.team !== m.c.home)
  const result = verdict(m)
  return {
    cups: (old.cups || 0) + Number(m.cup?.result === 'Cup champions'),
    played: (old.played || 0) + 1,
    won: (old.won || 0) + Number(result.win),
    ties: (old.ties || 0) + Number(!!result.tie),
    high: Math.max(old.high || 0, bat.runs),
    runs: (old.runs || 0) + bat.runs - bat.extras,
    balls: (old.balls || 0) + bat.balls,
    sixes: (old.sixes || 0) + bat.players.reduce((n, p) => n + p.sixes, 0),
    wickets: (old.wickets || 0) + (bowl?.wickets || 0),
    longest: Math.max(
      old.longest || 0,
      ...bat.log.filter((x) => x.boundary === 'Six').map((x) => Math.round(x.distance)),
    ),
  }
}

export function adjudicate(m, d, r) {
  r.advance = d.advance
  r.pitch = d.bounce
  r.fullToss = (r.hit || r.pad) && d.bounceTime > d.contactTime + (r.padTime || 0)
  r.deliverySpeed = Math.round(d.speed)
  r.deliveryLabel = d.label
  r.deliveryLength = d.length
  r.deliveryLine = d.line
  r.deliveryStyle = d.style
  if (d.noBall) {
    r.extra = 'No ball'
    r.legal = false
    r.runs++
    if (!r.wicket) r.outcome = 'No ball'
  }
  // Play stops once the target is reached, unless the stroke is a boundary.
  const { need } = current(m)
  if (need === 1 && d.noBall) {
    Object.assign(r, {
      runs: 1,
      batRuns: 0,
      runningRuns: 0,
      wicket: null,
      boundary: null,
      outcome: 'No ball',
    })
  } else if (need && r.runs >= need && !r.boundary) {
    const spare = r.runs - need
    r.runs = need
    r.batRuns = Math.max(0, r.batRuns - spare)
    r.runningRuns = Math.max(0, (r.runningRuns ?? 0) - spare)
    r.wicket = null
    r.outcome = r.extra || plural(need, 'run')
  }
  return r
}
