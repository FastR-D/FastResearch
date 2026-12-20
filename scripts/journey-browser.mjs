// Exercise actual transitions, large deltas, long momentum tails, touch and keyboard.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
const origin = process.env.PROMO_CHECK_URL ?? 'http://127.0.0.1:18789/'
const output = path.resolve(process.env.PROMO_CHECK_OUTPUT ?? 'test-results/journey')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH ?? '/usr/bin/google-chrome', headless: true })
const results = []
const errors = []
const settled = (page, index) => page.waitForFunction(index => {
  const story = document.querySelector('.story-page')
  const root = document.querySelector('.story-scroll')
  return story.dataset.activeScreen === String(index) && story.dataset.moving === 'false' && Math.abs(root.scrollTop - root.clientHeight * index) < 1
}, index)
try {
  for (const route of ['', 'intro/read']) for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width === 390 })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(new URL(route, origin).href, { waitUntil: 'networkidle' })
    await settled(page, 0)
    assert.equal(await page.locator('.node-scene').count(), 0)

    if (route === '') {
      // The overview has no drawn route and no wheel hijacking: the module
      // transition follows the native scroll position continuously.
      assert.equal(await page.locator('.journey-track').count(), 0)
      const root = page.locator('.story-scroll')
      const count = await page.locator('.story-screen').count()
      await root.hover({ position: { x: width / 2, y: 300 } })
      await page.mouse.wheel(0, 180)
      await page.waitForFunction(() => Number(document.querySelector('#chapter-0').style.opacity) < 1 && Number(document.querySelector('#chapter-1').style.opacity) > 0)
      const scrub = await page.evaluate(() => ({
        active: document.querySelector('.story-page').dataset.activeScreen,
        first: Number(document.querySelector('#chapter-0').style.opacity),
        second: Number(document.querySelector('#chapter-1').style.opacity),
        rise: document.querySelector('#chapter-1').getBoundingClientRect().top - document.querySelector('#chapter-1').parentElement.getBoundingClientRect().top,
        leave: document.querySelector('#chapter-0').getBoundingClientRect().top - document.querySelector('#chapter-0').parentElement.getBoundingClientRect().top,
      }))
      assert.equal(scrub.active, '0')
      assert.ok(scrub.first > 0 && scrub.first < 1, 'outgoing module fades partially')
      assert.ok(scrub.second > 0 && scrub.second < 1, 'incoming module fades in partially')
      assert.ok(scrub.rise > 100, 'incoming module rises from below the viewport')
      assert.ok(scrub.leave < 0, 'outgoing module drifts upward')
      await page.screenshot({ path: path.join(output, `home-${width}-mid-transition.png`) })
      // Crossing the midpoint makes the next module the active one, and scrolling back restores the previous one.
      await root.evaluate(el => { el.scrollTop = el.clientHeight * 1.25 })
      await page.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '1')
      await root.evaluate(el => { el.scrollTop = el.clientHeight * 0.25 })
      await page.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '0')
      // A large native wheel delta scrolls directly to the next module.
      await root.evaluate(el => { el.scrollTop = 0 })
      await page.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '0')
      await root.hover({ position: { x: width / 2, y: 300 } })
      await page.mouse.wheel(0, await root.evaluate(el => el.clientHeight))
      await settled(page, 1)
      // Native keyboard scrolling works because the root no longer traps keys.
      await root.focus()
      await page.keyboard.press('End')
      await page.waitForFunction(count => document.querySelector('.story-page').dataset.activeScreen === String(count - 1), count)
      await page.keyboard.press('Home')
      await page.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '0')
      // The pager still animates to the selected chapter and settles exactly.
      await page.locator('.story-pager > a').nth(3).click()
      await page.waitForFunction(() => document.querySelector('.story-page').dataset.moving === 'true')
      await settled(page, 3)
      const zoom = await root.evaluate(el => {
        const event = new WheelEvent('wheel', { deltaY: 400, ctrlKey: true, bubbles: true, cancelable: true })
        el.dispatchEvent(event)
        return event.defaultPrevented
      })
      assert.equal(zoom, false)
      if (width === 390) {
        await root.evaluate(el => { el.scrollTop = 0 })
        await page.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '0')
        const cdp = await context.newCDPSession(page)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 760 }] })
        for (const y of [640, 520, 400, 280, 160]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await page.waitForFunction(() => Number(document.querySelector('.story-page').dataset.activeScreen) >= 1)
      }
      results.push({ route: '/', width, mode: 'continuous scroll scrub', wheel: 'native continuous', pager: 'animated settle', keyboard: 'native Home/End', touch: width === 390 })
      await context.close()
      console.log(`ok / ${width}px: scroll-driven rise and fade, pager, native keyboard/touch`)
      continue
    }

    const shape = await page.locator('.journey-track').evaluate(el => {
      const length = el.getTotalLength()
      const points = Array.from({ length: 200 }, (_, i) => el.getPointAtLength(length * i / 199))
      const reversals = points.slice(1, -1).filter((p, i) => Math.sign(p.y - points[i].y) !== Math.sign(points[i + 2].y - p.y)).length
      const box = el.getBBox()
      return { reversals, left: box.x, right: box.x + box.width }
    })
    assert.ok(shape.reversals >= 6, 'The continuous route rises and falls repeatedly')
    assert.ok(shape.left < 0 && shape.right > 1600, 'The route extends beyond both screen edges')
    await page.locator('.story-scroll').hover({ position: { x: width / 2, y: 300 } })
    await page.mouse.wheel(0, 3000)
    await page.waitForFunction(() => document.querySelector('.story-page').dataset.moving === 'true')
    // A continuous momentum tail lasts beyond the screen animation; it must not queue pages.
    await page.evaluate(async () => {
      const root = document.querySelector('.story-scroll')
      for (let i = 0; i < 26; i++) {
        root.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 - i * 3, bubbles: true, cancelable: true }))
        await new Promise(resolve => setTimeout(resolve, 65))
      }
    })
    await settled(page, 1)
    await page.screenshot({ path: path.join(output, `${route ? 'read' : 'home'}-${width}-screen-2.png`) })
    await page.waitForTimeout(260)
    await page.mouse.wheel(0, 3000)
    await page.waitForFunction(() => document.querySelector('.story-page').dataset.moving === 'true')
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(output, `${route ? 'read' : 'home'}-${width}-in-motion.png`) })
    await settled(page, 2)
    await page.waitForTimeout(260)
    await page.mouse.wheel(0, -3000)
    await settled(page, 1)
    await page.locator('.story-scroll').focus()
    await page.keyboard.press('PageDown')
    await settled(page, 2)
    await page.keyboard.press('Home')
    await settled(page, 0)
    const count = await page.locator('.story-screen').count()
    await page.keyboard.press('End')
    await settled(page, count - 1)
    await page.waitForTimeout(260)
    await page.mouse.wheel(0, 3000)
    await settled(page, count - 1)
    const zoom = await page.locator('.story-scroll').evaluate(root => {
      const event = new WheelEvent('wheel', { deltaY: 400, ctrlKey: true, bubbles: true, cancelable: true })
      root.dispatchEvent(event)
      return event.defaultPrevented
    })
    assert.equal(zoom, false)
    if (width === 390) {
      await page.keyboard.press('Home')
      await settled(page, 0)
      const cdp = await context.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 600 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: 490 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: 300 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await settled(page, 1)
    }
    results.push({ route: route || '/', width, wheel: 'large delta moves one screen', momentum: 'no queued pages', reverse: 'one screen', keyboard: 'PageDown/Home/End', touch: width === 390, shape })
    await context.close()
    console.log(`ok ${route || '/'} ${width}px: one-screen motion, momentum, reverse, keyboard, boundaries`)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await writeFile(path.join(output, 'results.json'), JSON.stringify({ results, errors }, null, 2))
}
console.log(`Passed ${results.length} animated gesture scenarios. Evidence: ${output}`)
