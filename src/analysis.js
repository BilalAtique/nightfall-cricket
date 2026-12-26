import { teams } from './match.js'

// Wides and no-balls add vertical steps at the last completed legal ball.
// Wicket markers use the cumulative total after the scoring decision.
export function progression(i) {
  let runs = 0,
    balls = 0
  return [
    { runs, balls },
    ...i.log.map((b) => {
      runs += b.runs
      balls += Number(b.legal !== false)
      return { balls, runs, wicket: b.wicket }
    }),
  ]
}

export function worm(m, selected) {
  const innings = [m.first, m.i].filter(Boolean)
  const range = Math.max(1, m.c.overs * 6, ...innings.map((i) => i.balls))
  const maximum = Math.max(1, ...innings.map((i) => i.runs), m.first ? 0 : selected.target)
  const step = Math.max(1, Math.ceil(maximum / (maximum > 32 ? 20 : 4))) * (maximum > 32 ? 5 : 1)
  const x = (n) => 32 + (221 * n) / range
  const y = (n) => 171 - (144 * n) / (step * 4)
  const grid = Array.from({ length: 5 }, (_, j) => {
    const h = y(j * step)
    return `<path d="M32 ${h}H253" stroke="#38526b" stroke-width=".8"/><text x="25" y="${h + 4}" text-anchor="end">${j * step}</text>`
  }).join('')
  const ticks = [0, ...[1, 2, 3, 4].map((j) => Math.ceil((range * j) / 24) * 6)].filter(
    (n, k, a) => a.indexOf(n) === k && n <= range,
  )
  const axis = ticks.map((n) => `<text x="${x(n)}" text-anchor="middle" y="186">${n / 6}</text>`).join('')
  const colors = ['#47e9ed', '#bcff31']
  const plots = innings.map((i, k) => {
    const p = progression(i)
    const line = p.map((a) => x(a.balls) + ',' + y(a.runs)).join(' ')
    const outs = p
      .filter((a) => a.wicket)
      .map((a) => `<circle cx="${x(a.balls)}" cy="${y(a.runs)}" r="3" fill="#ff7385" stroke="#0b2230"/>`)
      .join('')
    return `<polyline points="${line}" stroke="${colors[k]}" fill="none" stroke-linejoin="round" stroke-width="${selected === i ? 2.8 : 1.7}" />${outs}`
  })
  const target =
    !m.first && selected.target
      ? `<path d="M32 ${y(selected.target)}h221" stroke="#bcff31" stroke-dasharray="4 3"/>`
      : ''
  const keys = innings.map(
    (i, k) => `<span style="color:${colors[k]}">${teams[i.team].code} ${i.runs}</span>`,
  )
  if (target) keys.push(`<span style="color:#bcff31">Target ${selected.target}</span>`)
  return `<svg viewBox="0 0 272 206" class="wheel" font-size="11.5" fill="#bbccdf">
    <text x="31" y="14">Runs</text>${grid}${axis}${target}${plots.join('')}<text x="142" y="204" text-anchor="middle">Overs</text>
  </svg><div class="legend">${keys.join('')}<span style="color:#ff7385">Wicket</span></div>`
}

export function stand(i) {
  let last = i.log.length - 1
  while (last >= 0 && !i.log[last].wicket) last--
  const current = i.log.slice(last + 1)
  return {
    runs: current.reduce((n, b) => n + b.runs, 0),
    balls: current.filter((b) => b.legal !== false).length,
  }
}
