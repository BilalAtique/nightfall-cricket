const paths = {
  next: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  close: 'M5 5l14 14M5 19L19 5',
  play: 'M7 4v16l12-8Z',
  pause: 'M8 5v14M16 5v14',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  settings:
    'M10 2h4l.7 2.8 2 .9 2.6-1.2 2.2 3.7-2.2 2 .1 3.6 2.1 2-2.2 3.7-2.6-1.2-2 .9L14 22h-4l-.7-2.8-2-.9-2.6 1.2-2.2-3.7 2.2-2v-3.6l-2.2-2 2.2-3.7 2.6 1.2 2-.9ZM15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
  stats: 'M4 20V10h4v10zm6 0V4h4v16zm6 0V8h4v12z',
  bat: 'M3 15 14 4l5 5-11 11-4 1-2-2zM16.5 6.5l5-5M6 13l5 5M22 18a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
  help: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.1',
  replay: 'M3 11a9 9 0 1 1 2 7M3 4v7h7m1-3v8l5-4z',
  skip: 'M4 5v14l11-7zM19 5v14',
  card: 'M3 4h18v16H3zM3 9h18M3 14h18M14 9v11',
  home: 'M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9',
  swap: 'M3 7h17l-4-4M21 17H4l4 4',
  ball: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 5q2 12 14 14M8 3q2 11 13 13',
  target: 'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  trophy: 'M6 3h12v5q0 8-6 8T6 8zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 4v5m-5 0h10',
}
export const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="${k === 'pause' ? 4 : 1.9}" stroke-linecap="round" stroke-linejoin="round" fill="${k === 'play' ? 'currentColor' : 'none'}"><path d="${paths[k]}"/></svg>`
export const btn = (id, label, k, cls = '') =>
  `<button class="${cls}" data-do="${id}">${k ? icon(k) : ''}${label}</button>`
export const ib = (id, k, label) =>
  `<button class="icon" aria-label="${label}" data-do="${id}">${icon(k)}</button>`
export const logo = `<svg class="logo" viewBox="0 0 94 52" fill="currentColor"><path d="M0 11h44l-7 8H9zm12 11h23l-3 8H20zm11 11h10l3 8h-6z"/><circle cx="59" cy="26" r="22"/><path d="M43 9q3 28 32 34M49 6q3 26 30 32" fill="none" stroke="#081624" stroke-width="3"/></svg>`
const motifs = [
  'M9 24l25 5 15 21 6-11 9-3 24-17-8 18-18 9-15 25-4-18-27-14 24 5-25-12zm42 10 6-8 15-1-8 7z',
  'M46 77Q12 61 38 31l2 15Q54 28 49 15 79 34 65 51l11-10Q78 70 56 76q11-13-3-30 0 12-9 16z',
  'M20 29l18 12 12-20 12 20 18-12-13 29H33zm14 34h32v7H34z',
  'M57 13 23 54l23-3-5 29 36-44-22 3z',
  'M49 74l-3-16-19 6 8-13-18-9 20-4-1-15 14 11 14-11-1 15 20 4-18 9 8 13-19-6-3 16z',
  'M18 23l25 9 7 7 7-7 25-9-8 31-24 22-24-22zm10 14 8 13 10 2-5-8zm44 0-13 7-5 8 10-2zM43 59l7 8 7-8z',
]
export function crest(id, team) {
  return `<svg class="crest" viewBox="0 0 100 100"><path d="M6 19 50 4l44 15-10 46-34 29-34-29Z" fill="${team.primary}" stroke="${team.secondary}" stroke-width="3"/><path d="M50 7v84l32-28 9-42Z" opacity=".18"/><path d="${motifs[id]}" fill="white" fill-rule="evenodd"/></svg>`
}
