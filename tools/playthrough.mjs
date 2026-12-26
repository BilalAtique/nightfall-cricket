import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const dir = '.work/playthrough'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 920, height: 435 }, hasTouch: true })
const errors = []
page.setDefaultTimeout(25000)
page.on('pageerror', (e) => errors.push(e))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200))
})
const button = (key) => page.locator('[data-do="' + key + '"]:visible').first()
const tap = async (key) => button(key).tap()
const snap = async (name) => {
  await page.waitForTimeout(360)
  await page.screenshot({ path: dir + '/' + name + '.png' })
}
const storage = async (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('nf1-' + k)), key)
async function innings(batting) {
  for (let n = 0; n < 18; n++) {
    if ((await button('switch').isVisible()) || (await button('standings').isVisible())) return
    await button('ready').waitFor()
    if (!n) await snap(batting ? 'striker' : 'bowler')
    const facing = () => page.locator('.score .sub span').first().innerText()
    const striker = (await facing()).split('*')[0]
    await tap('ready')
    if (batting && !n) await page.keyboard.press('ArrowRight')
    // Use only the moving marker and visible controls to time each input.
    await page.evaluate(
      (bat) =>
        new Promise((done) => {
          function frame() {
            const mark = document.querySelector('#marker')
            if (!mark || !mark.getClientRects().length) return done()
            if (parseFloat(mark.style.left) >= 72) {
              const btn = document.querySelector(bat ? '[data-hit=loft]' : '[data-do=release]')
              btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
              return done()
            }
            requestAnimationFrame(frame)
          }
          frame()
        }),
      batting,
    )
    await button('skip').waitFor()
    await tap('skip').catch(async (e) => {
      if (!(await button('next').isVisible())) throw e
    })
    await button('next').waitFor()
    const score = await page.locator('.score strong').innerText()
    console.log(batting ? 'bat' : 'bowl', n + 1, score, await page.locator('.resultName').innerText())
    if (batting && !n) {
      await snap('umpire')
      await tap('batCam')
      assert.equal((await facing()).split('*')[0], striker)
      const position = () => page.locator('#decision small').innerText()
      const atBat = await position()
      assert.match(atBat, /bat contact|ball at crease/i)
      await snap('contact')
      await tap('step:-1')
      assert.match(await position(), /8 ms before/i)
      await tap('angle')
      await snap('grip')
      assert.match(await button('angle').innerText(), /grip/i)
      const slider = page.locator('#scrub')
      const prior = await slider.inputValue()
      const scrub = (time) =>
        slider.evaluate((el, t) => {
          el.value = t
          el.dispatchEvent(new Event('input'))
        }, time)
      await scrub(await slider.getAttribute('min'))
      assert.match(await position(), /970 ms before/i)
      await snap('guard')
      // A scrub between frames must still land exactly on contact.
      await tap('rate')
      assert.equal(await button('rate').innerText(), '0.1×')
      await scrub(Number(prior) + 1 / 120 - 0.001)
      await tap('step:1')
      assert.equal(await position(), atBat)
      await tap('step:1')
      assert.match(await position(), /2 ms after/i)
      await tap('step:-1')
      assert.equal(await position(), atBat)
      await tap('step:-1')
      assert.match(await position(), /2 ms before/i)
      await tap('angle')
      await snap('front')
      await tap('step:1')
      assert.equal(await position(), atBat)
      await tap('angle')
      await tap('path')
      assert.equal(await button('path').getAttribute('aria-pressed'), 'false')
      await snap('behind')
      await tap('angle')
      await snap('blade')
      assert.match(await button('angle').innerText(), /blade/i)
      await tap('angle')
      await tap('step:-1')
      await tap('freeze')
      await page.waitForFunction(
        () => document.querySelector('[data-do="freeze"]')?.getAttribute('aria-label') === 'Play replay',
      )
      assert.equal(await position(), atBat)
      await tap('skip')
      assert.equal(await page.locator('.score strong').innerText(), score)
      await tap('replay')
      await tap('freeze')
      await page.locator('#scrub').evaluate((el) => {
        el.value = 0.54
        el.dispatchEvent(new Event('input'))
      })
      await snap('side')
      await tap('angle')
      await snap('end')
      await tap('angle')
      await snap('aerial')
      await tap('angle')
      await tap('rate')
      await snap('crease')
      await tap('skip')
      assert.equal(await page.locator('.score strong').innerText(), score)
      await tap('pause')
      await tap('home')
      await page.reload()
      await tap('resume')
      await button('ready').waitFor()
      assert.equal(await page.locator('.score strong').innerText(), score)
      assert.equal((await storage('save')).tactics.aim, 0.25)
      assert.equal(
        await page.locator('#arrow').getAttribute('transform'),
        'rotate(' + 45 / Math.PI + ' 100 112)',
      )
    } else {
      await tap('next')
    }
  }
  throw Error('Innings did not finish')
}
try {
  await page.goto('file://' + resolve('dist/index.html'))
  await tap('settings')
  await tap('set:graphics:low')
  await tap('close')
  await tap('setup')
  await tap('set:mode:cup')
  await tap('set:overs:1')
  await tap('lighting')
  await snap('setup')
  await tap('start')
  await innings(true)
  await snap('interval')
  const checkpoint = await storage('save')
  await tap('clips')
  await tap('hold')
  await snap('firstHighlights')
  await tap('clip:-1')
  await tap('hold')
  await tap('endClips')
  assert.deepEqual(await storage('save'), checkpoint)
  await tap('switch')
  await tap('field')
  await tap('plan:deep')
  const f = await page.locator('[data-pos="3"]').boundingBox()
  await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2)
  await page.mouse.down()
  await page.mouse.move(f.x + 48, f.y + 58, { steps: 6 })
  await page.mouse.up()
  await snap('field')
  await tap('close')
  assert.match(await button('field').innerText(), /custom/i)
  await tap('attack')
  await tap('choose:8')
  await tap('style:spin')
  await innings(false)
  await snap('summary')
  await tap('clips')
  await tap('hold')
  await tap('clip:1')
  await snap('bothHighlights')
  await tap('endClips')
  await tap('card')
  await tap('tab:0')
  await snap('battingCard')
  await tap('tab:1')
  await snap('bowlingCard')
  await tap('chart')
  await snap('pitchMap')
  await tap('chart')
  await snap('graph')
  await tap('close')
  await tap('standings')
  await snap('standings')
  const game = await storage('save')
  assert.equal(game.cup.history.length, 1)
  assert.equal(
    game.cup.table.reduce((n, t) => n + t.points, 0),
    6,
  )
  assert.equal((await storage('stats')).played, 1)
  await tap('round')
  await button('ready').waitFor()
  assert.equal((await storage('save')).i.balls, 0)
  await tap('pause')
  await tap('home')
  await tap('nets')
  await tap('drill')
  await tap('stroke')
  await snap('nets')
  assert.equal((await button('stroke').innerText()).toLowerCase(), 'drive')
  assert.equal((await storage('save')).cup.history.length, 1)
  assert.deepEqual(errors, [])
  console.log('Two innings, replay, reload, custom field, cup progression and practice passed')
} catch (e) {
  console.error(errors)
  await snap('error')
  throw e
} finally {
  await browser.close()
}
