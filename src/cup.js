import { bowlingParams, cpuStyle, bowlerFor } from './bowling.js'
// A six-team single round robin. The first two on points and net run rate
// meet again in the final. Tied finals go to a one-over decider.
import { start, current, record, changeEnds, teams, verdict, adjudicate } from './match.js'
import { attackSpin, makeDelivery, resolveShot, chooseShot } from './sim.js'

export function newCup(c) {
  const ids = [c.home, c.away, ...teams.map((_, i) => i).filter((i) => i !== c.home && i !== c.away)]
  const rounds = []
  for (let j = 0; j < 5; j++) {
    rounds.push([
      [ids[0], ids[1]],
      [ids[2], ids[5]],
      [ids[3], ids[4]],
    ])
    ids.splice(1, 0, ids.pop())
  }
  return {
    rounds,
    history: [],
    overs: c.overs,
    table: teams.map((_, team) => ({
      team,
      won: 0,
      lost: 0,
      drawn: 0,
      points: 0,
      scored: 0,
      conceded: 0,
      faced: 0,
      bowled: 0,
      nrr: 0,
    })),
  }
}
function snapshot(m) {
  const brief = ({ team, runs, wickets, balls }) => ({ team, runs, wickets, balls })
  return [brief(m.first), brief(m.i)]
}
function cpuGame(config, home, away, seed) {
  const game = start({ ...config, mode: 'match', home, away, first: 'bat' })
  while (game.state !== 'final') {
    if (game.state === 'interval') changeEnds(game)
    const { need, left, limit, striker } = current(game)
    const delivery = attackSpin(
      game,
      makeDelivery({
        ...bowlingParams(game, bowlerFor(game), cpuStyle(game, seed), seed),
        seed: seed++,
        difficulty: config.difficulty,
        history: game.i.log,
      }),
    )
    delivery.freeHit = !!game.i.freeHit
    delivery.noBall = !!game.i.log.length && Math.abs(delivery.seed % 83) === 8
    const choice = chooseShot({
      delivery,
      slot: game.i.striker,
      faced: striker.balls,
      left,
      limit,
      history: game.i.log,
      wickets: game.i.wickets,
      previous: game.previous,
      requiredRate: need ? (need * 6) / left : null,
    })
    record(game, adjudicate(game, delivery, resolveShot({ delivery, ...choice })))
    game.previous = delivery
  }
  return snapshot(game)
}
function points(cup, fixture) {
  for (const [one, two] of [fixture, [fixture[1], fixture[0]]]) {
    const team = cup.table.find((t) => t.team === one.team)
    if (one.runs > two.runs) team.won++
    else if (one.runs === two.runs) team.drawn++
    else team.lost++
    team.scored += one.runs
    team.faced += one.wickets === 10 ? cup.overs * 6 : one.balls
    team.conceded += two.runs
    team.bowled += two.wickets === 10 ? cup.overs * 6 : two.balls
    team.points = team.won * 2 + team.drawn
    team.nrr = 6 * (team.scored / Math.max(1, team.faced) - team.conceded / Math.max(1, team.bowled))
  }
}
export function completeRound(m) {
  if (!m.cup || m.state !== 'final' || m.roundDone) return
  const { cup, c } = m
  m.roundDone = true
  if (cup.history.length < 5) {
    const [, a, b] = cup.rounds[cup.history.length]
    const scores = [snapshot(m), cpuGame(c, ...a, m.seed ^ 91379), cpuGame(c, ...b, m.seed ^ 5211)]
    for (const game of scores) points(cup, game)
    cup.table.sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won || a.team - b.team)
    cup.history.push(scores)
    if (cup.history.length === 5 && !cup.table.slice(0, 2).some((t) => t.team === c.home)) {
      cup.result = 'Eliminated'
    }
  } else {
    const result = verdict(m)
    cup.history.push([snapshot(m)])
    if (!result.tie) cup.result = result.win ? 'Cup champions' : 'Runners-up'
  }
}
export function nextRound(m) {
  const { cup, c } = m
  if (!m.roundDone || cup.result) return
  const match = cup.history.length
  const away = match < 5 ? cup.rounds[match][0][1] : cup.table.slice(0, 2).find((t) => t.team !== c.home).team
  const newGame = start({
    ...c,
    away,
    overs: match > 5 ? 1 : cup.overs,
    first: c.first === 'bat' ? 'bowl' : 'bat',
    decider: match > 5,
  })
  newGame.cup = cup
  return newGame
}
export const roundName = (i) => (i < 5 ? 'Round ' + (i + 1) : i === 5 ? 'Final' : 'Super over')
