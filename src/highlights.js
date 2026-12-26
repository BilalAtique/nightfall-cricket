import { makeDelivery, resolveShot, SIM_VERSION, stepOut } from './sim.js'
import { adjudicate, teams } from './match.js'
import { ib, btn, logo } from './art.js'

// Save delivery inputs, never frames or a second copy of the match log.
// This lets the same trajectory be regenerated after an Android restart.
export function capture(g, innings) {
  const { d, shot, field, calls, input } = g
  const params = { ...input }
  delete params.history
  return {
    simVersion: SIM_VERSION,
    params,
    partner: innings.partner,
    shot,
    calls,
    field: field.map(({ x, z }) => [x, z]),
    freeHit: !!d.freeHit,
    noBall: !!d.noBall,
    advance: !!d.advance,
    close: g.r.stumping != null || Math.abs(g.r.runMargin ?? Infinity) < 0.45,
  }
}

export function highlights(m) {
  const clips = []
  for (const i of [m.first, m.i].filter(Boolean)) {
    let runs = 0,
      wickets = 0
    i.log.forEach((b, index) => {
      runs += b.runs
      wickets += Number(!!b.wicket)
      if (!b.film || !(b.boundary || b.wicket || b.film.close || index === i.log.length - 1)) return
      clips.push({ i, index, runs, wickets })
    })
  }
  return clips
}

export function loadClip(m, clip) {
  const { i, index } = clip
  const b = i.log[index]
  const { params, partner, shot, field: points, freeHit, noBall, advance, calls } = b.film
  const field = points.map(([x, z]) => ({ x, z }))
  const raw = makeDelivery({ ...params, history: i.team === m.c.home ? i.log.slice(0, index) : undefined })
  const d = advance ? stepOut(raw) : raw
  Object.assign(d, { freeHit, noBall })
  let r = resolveShot({ ...shot, delivery: d, fielders: field, simVersion: b.film.simVersion ?? 1 })
  for (const [count, time] of calls || []) r = r.callRuns(count, time)
  const lineup = {
    ...m,
    first: m.first === i ? null : m.first,
    i: { ...i, log: i.log.slice(0, index), runs: clip.runs - b.runs, balls: b.ball, striker: b.id, partner },
  }
  // Apply the same target and no-ball rules to the final run call as
  // live play. Otherwise the runners can turn back after a winning single.
  adjudicate(lineup, d, r)
  r.wicket = b.wicket
  const angle = r.stumping ? 'side' : b.wicket === 'Bowled' ? 'crease' : index % 2 ? 'side' : 'end'
  return {
    lineup,
    bowler: b.bowler,
    d,
    r,
    shot,
    field,
    phase: 'flight',
    batting: false,
    replay: true,
    angle,
    prefs: { guide: 'off', camera: 'tv' },
    time: 0,
  }
}

export function clipBar(m, clips, n, paused = false) {
  const { i, index, runs, wickets } = clips[n],
    b = i.log[index]
  const bat = teams[i.team],
    field = teams[i.team === m.c.home ? m.c.away : m.c.home]
  const over = Math.floor(b.ball / 6) + '.' + ((b.ball % 6) + 1)
  const result =
    b.wicket || b.boundary || b.extra || (b.runs ? b.runs + (b.runs === 1 ? ' run' : ' runs') : 'Dot ball')
  return `<div class="networkTag">${logo}<span>REPLAY</span></div>
  <div class="clipScore"><strong style="background:${bat.primary}">${bat.code} &nbsp; ${runs}/${wickets}</strong>
    <b>${over} &nbsp; ${field.players[b.bowler]} to ${bat.players[b.id]}</b><em>${result}</em></div>
  <div class="clipNav">${ib('clip:-1', 'back', 'Previous highlight')}${ib('hold', paused ? 'play' : 'pause', paused ? 'Play highlights' : 'Pause highlights')}
    <b>${n + 1} &nbsp;/&nbsp; ${clips.length}</b>${ib('clip:1', 'next', 'Next highlight')}${btn('endClips', 'Done', 'close')}</div>`
}
