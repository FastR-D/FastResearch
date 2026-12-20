// Chinese full-screen product stories and application route acceptance.
// EDGE_PATH=/path/to/chromium PROMO_CHECK_URL=http://127.0.0.1:8787/ npm run test:promo
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { readFileSync } from 'node:fs'
const copy = JSON.parse(readFileSync(new URL('../web/src/i18n.json', import.meta.url), 'utf8'))

const executablePath = [process.env.EDGE_PATH, '/usr/bin/google-chrome',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(candidate => candidate && existsSync(candidate))
if (!executablePath) throw new Error('Set EDGE_PATH to an installed Chromium browser')
const origin = new URL(process.env.PROMO_CHECK_URL ?? 'http://127.0.0.1:5173/')
origin.pathname = origin.pathname.replace(/intro\/?$/, '')
const workspaceUrl = new URL('workspace', origin)
const output = path.resolve(process.env.PROMO_CHECK_OUTPUT ?? 'test-results/promo')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ executablePath, headless: true })
const guestContext = async options => {
  const context = await browser.newContext(options)
  await context.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname
    if (!pathname.startsWith('/api/')) return route.continue()
    if (pathname === '/api/content/me') return route.fulfill({ status: 401, json: { error: '请先登录' } })
    if (pathname === '/api/auth/fastcas/available') return route.fulfill({ json: { enabled: true, login_enabled: true } })
    return route.fulfill({ json: { apps: [], members: [] } })
  })
  return context
}
const apps = ['news', 'read', 'write', 'ppt', 'lab', 'task', 'insight', 'figure', 'harness', 'agenthost', 'cas', 'ui']
const results = []
const errors = []
const noOverflow = async page => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.story-scroll').scrollWidth <= innerWidth), true)
async function chapter(page, index) {
  await page.locator('.story-pager a').nth(index).click()
  await page.waitForFunction(index => document.querySelector(`.story-pager a:nth-child(${index + 1})`)?.getAttribute('aria-current') === 'step' && document.querySelector('.story-page').dataset.moving === 'false', index)
}

try {
  // Old saved English preferences must have no effect on this Chinese-only UI.
  for (const width of [320, 390, 768, 1024, 1440]) {
    const context = await guestContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    await context.addInitScript(() => localStorage.setItem('fastresearch-locale', 'en-US'))
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      // The existing workspace uses a 401 response to detect a signed-out visitor.
      const guestSessionProbe = message.location().url === new URL('api/content/me', origin).href
        && message.text() === 'Failed to load resource: the server responded with a status of 401 (Unauthorized)'
      if (message.type() === 'error' && !guestSessionProbe) errors.push(message.text())
    })
    await page.goto(origin.href, { waitUntil: 'networkidle' })
    assert.equal(new URL(page.url()).pathname, origin.pathname)
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.equal(await page.locator('h1').count(), 1)
    assert.equal(await page.locator('.story-screen').count(), 6)
    assert.equal(await page.locator('.promo-lang').count(), 0)
    assert.ok((await page.locator('h1').innerText()).includes(copy['promo.chapters.start.title.1']))
    await noOverflow(page)
    const geometry = await page.locator('.story-nav').evaluate(el => ({ width: el.clientWidth, viewport: innerWidth }))
    assert.equal(geometry.width, width)
    assert.ok(await page.locator('.story-nav').evaluate(el => el.clientHeight <= 56 && getComputedStyle(el).borderRadius === '0px' && getComputedStyle(el).boxShadow === 'none'))
    for (let index = 0; index < 6; index++) {
      await chapter(page, index)
      await noOverflow(page)
      if (width >= 1024) assert.equal(await page.locator(`#chapter-${index}`).evaluate(el => Math.abs(el.clientHeight - document.querySelector('.story-scroll').clientHeight) <= 1), true, `Desktop chapter ${index} is a viewport`)
      const image = page.locator(`#chapter-${index} img`)
      if (await image.count()) await image.evaluate(img => img.decode())
    }
    assert.equal(await page.locator('.story-nav-links').count(), 0)
    assert.equal(await page.locator('.story-menu-chapters').count(), 0)
    const resourceLink = page.locator('.story-nav-resource')
    assert.equal(await resourceLink.count(), 1)
    assert.equal(await resourceLink.getAttribute('aria-label'), copy['promo.navigation.resources'])
    assert.equal(await resourceLink.evaluate(el => el.textContent.trim()), copy['promo.navigation.resources'])
    assert.equal(new URL(await resourceLink.getAttribute('href'), origin).pathname, new URL('ai-resources', origin).pathname)
    assert.equal(await page.locator('.story-directory').count(), 0)
    assert.equal(await page.locator('.story-visual').count(), 5)
    for (const [index, asset] of [[1, 'module-news-static.webp'], [2, 'module-read-static.webp'], [3, 'module-write-static.webp']]) {
      const preview = page.locator(`#chapter-${index} .story-visual img`)
      assert.equal(await preview.count(), 1)
      assert.ok((await preview.getAttribute('src')).includes(asset))
    }
    assert.equal(await page.locator('#chapter-4 .story-steps li').count(), 4)
    const moreTools = page.locator('#chapter-5 .story-actions a')
    assert.equal(await moreTools.count(), 1)
    assert.equal((await moreTools.innerText()).trim(), copy['promo.moreTools'])
    assert.equal(new URL(await moreTools.getAttribute('href'), origin).pathname, workspaceUrl.pathname)
    const menu = page.getByRole('button', { name: '打开产品菜单' })
    await menu.click()
    await page.locator('#story-menu').waitFor({ state: 'visible' })
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#story-menu').isVisible(), false)
    assert.equal(await menu.evaluate(el => document.activeElement === el), true)
    await chapter(page, 0)
    if ([390, 1440].includes(width)) {
      await page.screenshot({ path: path.join(output, `home-${width}.png`) })
      await chapter(page, 2)
      await page.screenshot({ path: path.join(output, `read-chapter-${width}.png`) })
      await chapter(page, 5)
      await page.screenshot({ path: path.join(output, `more-tools-${width}.png`) })
    }
    // An unrelated stale cookie must not redirect the public product homepage.
    await context.addCookies([{ name: 'fr_session', value: 'non-sensitive-fixture', url: origin.origin }])
    await page.goto(origin.href, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('.story-page').isVisible(), true)
    await context.clearCookies()
    await page.goto(new URL('workspace', origin).href, { waitUntil: 'networkidle' })
    assert.equal(await page.locator('#workspace-content').isVisible(), true)
    assert.equal(await page.locator('footer').count(), 0)
    assert.equal(await page.getByRole('button', { name: '切换语言' }).count(), 0)
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    results.push({ page: 'home/workspace', width, language: 'Chinese', chapters: 6, overflow: false, menu: 'Escape/focus', wheel: 'scroll-driven module transition', footer: 'removed' })
    await context.close()
    console.log(`ok home + workspace / ${width}px`)
  }

  // Scrolling drives the overview's rise-and-fade module replacement continuously.
  const motion = await guestContext({ viewport: { width: 1440, height: 900 } })
  const motionPage = await motion.newPage()
  motionPage.on('pageerror', error => errors.push(error.message))
  await motionPage.goto(origin.href, { waitUntil: 'networkidle' })
  await motionPage.locator('.story-scroll').hover({ position: { x: 720, y: 500 } })
  await motionPage.mouse.wheel(0, 180)
  await motionPage.waitForFunction(() => Number(document.querySelector('#chapter-0').style.opacity) < 1 && Number(document.querySelector('#chapter-1').style.opacity) > 0)
  const scrub = await motionPage.evaluate(() => ({
    active: document.querySelector('.story-page').dataset.activeScreen,
    first: Number(document.querySelector('#chapter-0').style.opacity),
    second: Number(document.querySelector('#chapter-1').style.opacity),
    offset: document.querySelector('#chapter-1').style.transform,
    scrollTop: document.querySelector('.story-scroll').scrollTop,
  }))
  assert.equal(scrub.active, '0')
  assert.ok(scrub.scrollTop > 0 && scrub.first > 0 && scrub.first < 1)
  assert.ok(scrub.second > 0 && scrub.second < 1)
  assert.match(scrub.offset, /translate3d\(0px, [1-9][\d.]*%, 0px\)/)
  await motionPage.mouse.wheel(0, 700)
  await motionPage.waitForFunction(() => document.querySelector('.story-page').dataset.activeScreen === '1')
  await motion.close()
  results.push({ page: 'home', width: 1440, interaction: 'continuous scroll-driven rise and fade' })

  for (const width of [390, 1440]) for (const id of apps) {
    const context = await guestContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(new URL(`intro/${id}`, origin).href, { waitUntil: 'networkidle' })
    if (id === 'agenthost') assert.equal(await page.locator('#chapter-0 .story-actions a').getAttribute('href'), `${workspaceUrl.pathname}?tool=agenthost`)
    const chapterCount = id === 'ppt' ? 5 : 4
    assert.equal(await page.locator('.story-screen').count(), chapterCount)
    assert.equal(await page.locator('h1').count(), 1)
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    for (let index = 0; index < chapterCount; index++) { await chapter(page, index); await noOverflow(page) }
    if (['read', 'ppt', 'figure', 'harness', 'agenthost'].includes(id)) {
      await chapter(page, 0)
      await page.screenshot({ path: path.join(output, `${id}-${width}.png`) })
    }
    if (id === 'harness') {
      assert.equal(await page.locator('#chapter-0 .story-button').getAttribute('href'), 'https://github.com/FastR-D/FastHarness/releases')
      const menu = page.getByRole('button', { name: '打开产品菜单' })
      await menu.click()
      const popup = page.locator('#story-menu')
      assert.equal(await popup.getByRole('link', { name: /FastHarness/ }).getAttribute('aria-current'), 'page')
      await page.screenshot({ path: path.join(output, `harness-nav-${width}.png`) })
      if (width < 901) {
        await popup.getByRole('link', { name: copy['promo.navigation.features'] }).click()
        assert.equal(await popup.isVisible(), false)
        await page.waitForFunction(() => document.activeElement?.id === 'chapter-title-1')
      } else {
        await page.keyboard.press('Escape')
        await page.locator('.story-nav-links').getByRole('link', { name: copy['promo.navigation.features'] }).click()
        assert.equal(await page.locator('.story-nav-links a[aria-current=location]').innerText(), copy['promo.navigation.features'])
      }
      assert.equal(await page.getByRole('heading', { name: copy['products.harness.diagram.title'] }).isVisible(), true)
      await page.screenshot({ path: path.join(output, `harness-features-${width}.png`) })
    }
    await page.reload({ waitUntil: 'networkidle' })
    assert.equal(await page.locator('.story-page').isVisible(), true)
    results.push({ page: `/intro/${id}`, width, chapters: chapterCount, overflow: false })
    await context.close()
    console.log(`ok /intro/${id} / ${width}px`)
  }

  const routeContext = await guestContext()
  const page = await routeContext.newPage()
  await page.goto(new URL('intro', origin).href, { waitUntil: 'networkidle' })
  assert.equal(new URL(page.url()).pathname, origin.pathname)
  await page.goto(new URL('fastppt/', origin).href, { waitUntil: 'networkidle' })
  assert.equal(new URL(page.url()).pathname, new URL('intro/ppt', origin).pathname)
  await page.goto(new URL('intro/fastharness#chapter-1', origin).href, { waitUntil: 'networkidle' })
  assert.equal(new URL(page.url()).pathname, new URL('intro/harness', origin).pathname)
  assert.equal(await page.locator('.story-page').getAttribute('data-active-screen'), '1')
  await page.goto(new URL('?fastcas=failed', origin).href, { waitUntil: 'networkidle' })
  assert.equal(new URL(page.url()).pathname, workspaceUrl.pathname)
  for (const tool of ['fast-read', 'fast-write', 'fast-ppt', 'fast-figure', 'fast-lab', 'agenthost']) {
    await page.goto(`${workspaceUrl}?tool=${tool}`, { waitUntil: 'networkidle' })
    assert.equal(await page.getByRole('navigation', { name: '科研工具', exact: true }).locator('[aria-current=page]').innerText().then(text => text.includes({ 'fast-read': 'FastRead', 'fast-write': 'FastWrite', 'fast-ppt': 'FastPPT', 'fast-figure': 'FastFigure', 'fast-lab': 'FastLab', 'agenthost': 'AgentHost' }[tool])), true)
  }
  await page.goto(`${workspaceUrl}?view=insight`, { waitUntil: 'networkidle' })
  assert.equal(await page.getByRole('region', { name: 'FASTINSIGHT · 学术文献速递', exact: true }).isVisible(), true)
  await page.goto(origin.href, { waitUntil: 'networkidle' })
  await page.locator('.story-nav-resource').click()
  await page.waitForURL(url => url.pathname === new URL('ai-resources', origin).pathname)
  await page.getByRole('heading', { level: 1, name: copy['resources.title'] }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  assert.equal(await page.title(), copy['resources.documentTitle'])
  const resourcesText = await page.locator('main').innerText()
  for (const expected of [copy['resources.purchase.title'], copy['resources.purchase.description'], copy['resources.relay.title'], copy['resources.relay.hewei.name'], copy['resources.relay.hewei.point1'], copy['resources.relay.hewei.disclosure'], copy['resources.relay.hewei.point2'], copy['resources.relay.coderelay.name'], copy['resources.relay.coderelay.pros'], copy['resources.relay.coderelay.cons'], copy['resources.relay.dieqiyun.name'], copy['resources.relay.dieqiyun.pros'], copy['resources.relay.dieqiyun.cons']]) assert.ok(resourcesText.includes(expected), `resource page shows ${expected}`)
  assert.equal(await page.getByRole('link', { name: 'priceai.cc' }).getAttribute('href'), 'http://priceai.cc')
  assert.equal(await page.getByRole('link', { name: 'openprice.cc' }).getAttribute('href'), 'http://openprice.cc')
  assert.equal(await page.getByRole('link', { name: copy['resources.relay.dieqiyun.domain'] }).getAttribute('href'), 'http://www.dieqiyun.top')
  assert.equal(await page.getByRole('link', { name: copy['resources.back'] }).getAttribute('href'), origin.pathname)
  await page.goto(new URL('intro/unknown', origin).href, { waitUntil: 'networkidle' })
  assert.equal(await page.locator('.route-not-found').isVisible(), true)
  await page.close()

  const reduced = await guestContext({ reducedMotion: 'reduce', colorScheme: 'dark' })
  const reducedPage = await reduced.newPage()
  await reducedPage.goto(origin.href, { waitUntil: 'networkidle' })
  assert.equal(await reducedPage.locator('.story-page').getAttribute('data-fastui-theme'), 'light')
  assert.notEqual(await reducedPage.evaluate(() => localStorage.getItem('fastresearch-theme')), 'light')
  await reducedPage.locator('.story-pager a').nth(1).click()
  assert.equal(await reducedPage.locator('.story-page').getAttribute('data-moving'), 'false')
  await chapter(reducedPage, 3)
  await reduced.close()

  const offline = await guestContext()
  const offlinePage = await offline.newPage()
  await offlinePage.route('**/promo/*.webp*', route => route.abort())
  await offlinePage.goto(new URL('intro/read', origin).href, { waitUntil: 'networkidle' })
  await chapter(offlinePage, 1)
  await offlinePage.locator('.story-media.is-error').waitFor()
  assert.match(await offlinePage.locator('.story-image-fallback').innerText(), /图片暂时无法加载/)
  assert.equal(await offlinePage.locator('#chapter-1 .story-button').isVisible(), true)
  await offline.close()
  assert.deepEqual(errors, [])
  console.log('ok routes, legacy links, tool deep links, AI resource page, Chinese-only UI, reduced motion, scoped theme, image fallback')
} finally {
  await browser.close()
  writeFileSync(path.join(output, 'results.json'), JSON.stringify({ results, errors }, null, 2))
}
console.log(`Passed ${results.length} page/viewport combinations. Evidence: ${output}`)
