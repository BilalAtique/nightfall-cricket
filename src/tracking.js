import { btn, ib } from './art.js'

// Oblique pitch projection, plus a separate true-scale front view. Keep
// measured motion and the hypothetical path beyond impact visually distinct.
export function tracking({ d, r, side = false }) {
  const review = r.review
  const event = r.pad ? d.contactTime + r.padTime : r.hit ? d.contactTime : d.wicketTime
  const point = d.at(event)
  const project = ({ x, y, z }) =>
    side ? [352 + 29 * z, 223 - y * 85] : [340 + x * 71 + z * 17, 220 + z * 9.5 - y * 52]
  const pt = (x, y, z) => project({ x, y, z }).join(',')
  function trace(a, b, projection = false, shadow = false) {
    const points = Array.from({ length: 81 }, (_, i) => {
      const p = d.at(a + ((b - a) * i) / 80)
      return pt(p.x, shadow ? 0 : p.y, p.z)
    })
    return `<polyline points="${points.join(' ')}" pathLength="1" stroke="${shadow ? '#122c28' : projection ? '#ffb755' : '#d3ff62'}" stroke-width="${shadow ? 2 : 4}" stroke-linecap="round" stroke-linejoin="round" fill="none" class="${projection ? 'projected' : shadow ? 'shadowPath' : 'measured'}"/>`
  }
  const mark = (p, col, label, top) => {
    const [x, y] = project(p)
    return `<g transform="translate(${x} ${y})"><circle r="10" fill="${col}" opacity=".25"/><circle r="5" stroke="#04181d" stroke-width="1.6" fill="${col}"/><text y="${top ? -18 : 25}" text-anchor="middle">${label}</text></g>`
  }
  const stumps = [-10.06, 10.06]
    .map(
      (z) =>
        `<path d="${[-0.099, 0, 0.099].map((x) => 'M' + pt(x, 0, z) + 'L' + pt(x, 0.711, z)).join('')}M${pt(-0.119, 0.711, z)}L${pt(0.119, 0.711, z)}" stroke="#dcf6fc" fill="none" stroke-width="3"/>`,
    )
    .join('')
  const square = (width, length) =>
    [-1, 1].flatMap((k) => [-1, 1].map((j) => pt(k * j * width, 0, k * length))).join(' ')
  const line = (z) => `<path d="M${pt(-1.55, 0, z)}L${pt(1.55, 0, z)}" fill="none" stroke="#f7f5ed"/>`
  const strike = d.onTarget ? 'Hitting' : 'Missing'
  const stats = review
    ? [
        ['Pitching', review.pitching, review.pitching !== 'Outside leg'],
        ['Impact', review.impact, review.impact === 'In line' || review.out],
        ['Wickets', review.wickets, review.wickets === 'Hitting'],
      ]
    : [
        ['At release', Math.round(d.speed) + ' km/h'],
        ['At batter', Math.round(d.arrivalSpeed) + ' km/h'],
        ['Off pitch', Math.abs(d.turn).toFixed(1) + '°'],
      ]
  const color = d.onTarget ? '#fd7273' : '#c0fa3f'
  const range = Math.max(0.97, Math.abs(d.wicket.x) * 2.2, d.wicket.y + 0.14)
  const s = 105 / range
  const decision = review ? (review.out ? 'OUT' : 'NOT OUT') : strike
  return `<section class="sheet tracker enter">
    <header>${ib('close', 'back', 'Close tracking')}<h2>${review ? 'LBW check' : 'Ball tracking'}</h2>${btn('aspect', side ? 'Side on' : 'Perspective', 'swap')}</header>
    <div class="analysis"><div class="flightPath">
      <svg viewBox="0 0 700 374" class="flightViz">
        <defs><linearGradient id="worn" x2=".4" y2=".9"><stop stop-color="#9b916c"/><stop offset="1" stop-color="#675941"/></linearGradient></defs>
        <polygon points="${square(1.75, 11.58)}" fill="url(#worn)"/>
        <polygon points="${square(0.1143, 10.06)}" fill="#151a245c"/>
        ${[-10.06, -8.84, 8.84, 10.06].map(line).join('')}
        ${stumps}${trace(0, event, false, true)}${trace(0, event)}
        ${event < d.wicketTime ? trace(event, d.wicketTime, true) : ''}
        ${d.bounceTime > event ? '' : mark(d.bounce, '#c0fa3f', 'Pitch', false)}
        ${event < d.wicketTime ? mark(point, '#fff', r.pad ? 'Pad' : 'Bat', true) : ''}
        ${mark(d.wicket, '#ffc26b', '', false)}
      </svg>
      <div class="traceMeta"><b>${d.label}</b><span>${d.lengthLabel}</span><span>${Math.round(1000 * d.contactTime)} ms to bat</span></div>
    </div>
    <div class="projection"><label>${event < d.wicketTime ? 'Projected path' : 'At the stumps'}</label>
      <svg viewBox="-70 -12 140 127"><g transform="translate(0 102) scale(${s} ${-s})">
        <path d="M-2 0H2" stroke="#89a2a9" stroke-width=".008"/>
        <path d="M-.099 0V.711 M0 0V.711 M.099 0V.711 M-.114 .711H.114" stroke="#dfe6ee" stroke-width=".031"/>
        <circle cx="${-d.wicket.x}" cy="${d.wicket.y}" r=".036" fill="${color}" stroke="#07131a" stroke-width=".006"/>
      </g></svg>
      <h3 style="color:${review ? (review.out ? '#ff737e' : '#c0fa3f') : color}">${decision}</h3>
      <small>${review ? review.reason : 'Without bat contact'}</small></div></div>
    <div class="dataStrip">${stats.map(([name, value, hit]) => `<div><label>${name}</label><strong style="color:${hit == null ? '#fff' : hit ? '#ff828d' : '#c0fa3f'}">${value}</strong></div>`).join('')}</div>
  </section>`
}
