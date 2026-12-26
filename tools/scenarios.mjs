// Late-over fixtures use the actual save format and stock offline build.
// Time-critical inputs use only the rendered guide and on-screen controls.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { start, record } from '../src/match.js'

const dir = '.work/scenarios'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 888, height: 400 }, hasTouch: true })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200))
})
const control = (key) => page.locator('[data-do="' + key + '"]:visible').first()
const tap = (key) => control(key).tap()
const snap = async (name) => {
  await page.waitForTimeout(300)
  await page.screenshot({ path: dir + '/' + name + '.png' })
}
async function restore(seed) {
  const m = start({ mode: 'match', overs: 5, pitch: 'dry', venue: 'harbour' })
  m.seed = seed
  for (let i = 0; i < 6; i++) record(m, { runs: 0 })
  await page.evaluate((game) => {
    localStorage.setItem('nf1-save', JSON.stringify(game))
    localStorage.setItem('nf1-options', JSON.stringify({ graphics: 'low', runs: 'manual', camera: 'close' }))
  }, m)
  await page.reload()
  await tap('resume')
  await control('advance').waitFor()
}
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nf1-save')))
async function shot(early) {
  await tap('ready')
  return page.evaluate(
    (early) =>
      new Promise((done) => {
        let played = false
        const press = (selector) =>
          document.querySelector(selector).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
        function poll() {
          const marker = document.querySelector('#marker')
          if (!played && parseFloat(marker?.style.left) >= (early ? 30 : 74)) {
            press('[data-hit=ground]')
            played = true
            if (early) return done()
          }
          if (document.querySelector('.calls:not([hidden])')) {
            document.querySelector('[data-do=run]').click()
            document.querySelector('[data-do=stay]').click()
            const cancelled = document.getElementById('requested').textContent
            document.querySelector('[data-do=run]').click()
            return done([cancelled, document.getElementById('requested').textContent])
          }
          if (document.querySelector('#feedback:not([hidden])')) return done('Unexpected result')
          requestAnimationFrame(poll)
        }
        poll()
      }),
    early,
  )
}
try {
  await page.goto('file://' + resolve('dist/index.html'))
  await restore(2)
  await tap('advance')
  await snap('advance')
  await shot(true)
  await control('creaseCheck').waitFor()
  const ball = (await saved()).i.log.at(-1)
  assert.equal(ball.wicket, 'Stumped')
  assert.equal(ball.hand, -1)
  assert.equal(ball.advance, true)
  await tap('creaseCheck')
  assert.equal(
    await page
      .locator('#decision strong')
      .innerText()
      .then((s) => s.toLowerCase()),
    'out',
  )
  await snap('gloves')
  await tap('step:-1')
  assert.match(await page.locator('#decision strong').innerText(), /checking/i)
  await tap('step:1')
  assert.match(await page.locator('#decision small').innerText(), /stumps struck/i)
  await tap('skip')
  assert.equal((await saved()).i.wickets, 1)
  await tap('next')
  await tap('openPlay')
  await control('ready').waitFor()
  await tap('pause')
  await tap('home')
  await restore(24)
  assert.deepEqual(await shot(false), ['0', '1'])
  await snap('running')
  await control('next').waitFor()
  assert.equal((await saved()).i.runs, 1)
  assert.equal((await saved()).i.striker, 0)
  await tap('track')
  await tap('aspect')
  await snap('side-on')
  await tap('close')
  await tap('pause')
  await tap('home')
  await tap('nets')
  await tap('hand')
  await tap('drill')
  await tap('drill')
  await tap('drill')
  await tap('advance')
  await snap('net')
  await shot(true)
  await control('repeat').waitFor()
  const previous = await page.locator('#delivery').innerText()
  await tap('repeat')
  assert.equal(await control('advance').getAttribute('aria-pressed'), 'true')
  await shot(true)
  await control('repeat').waitFor()
  assert.equal(await page.locator('#delivery').innerText(), previous)
  assert.equal((await saved()).i.runs, 1)
  await tap('pause')
  await tap('home')
  await tap('setup')
  await tap('set:mode:match')
  await tap('set:first:toss')
  await tap('venue')
  await tap('venue')
  await tap('start')
  await tap('confirm')
  await tap('call:tails')
  await snap('toss')
  await tap((await control('take:bat').isVisible()) ? 'take:bat' : 'take')
  await control('openPlay').waitFor()
  await snap('harbour')
  await tap('openPlay')
  await control('ready').waitFor()
  assert.equal((await saved()).c.venue, 'harbour')
  assert.deepEqual(errors, [])
  console.log(
    'Left-handed stumping, frame stepping, manual runs, tracking, practice, toss and Harbour End passed',
  )
} catch (e) {
  await snap('error')
  console.error(errors)
  throw e
} finally {
  await browser.close()
}
