// Audit every chapter's actual geometry, click targets and scrim compositing.
// EDGE_PATH=/usr/bin/microsoft-edge PROMO_CHECK_URL=http://127.0.0.1:5173/ node scripts/promo-layout-check.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const origin = process.env.PROMO_CHECK_URL ?? 'http://127.0.0.1:5173/'
const output = path.resolve(process.env.PROMO_CHECK_OUTPUT ?? 'test-results/promo-layout')
const routes = ['', 'news', 'read', 'write', 'ppt', 'lab', 'task', 'insight', 'figure', 'agenthost', 'cas', 'ui']
const viewports = [[320, 568], [320, 640], [390, 844], [640, 740], [641, 740], [768, 768], [900, 700], [844, 390], [1440, 900]]
const errors = [], failures = []
let checked = 0, compositingChecks = 0, nextViewport = 0
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH ?? '/usr/bin/microsoft-edge', headless: true })

async function auditViewport(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  try {
    for (const route of routes) {
      await page.goto(new URL(route ? `intro/${route}` : '', origin).href)
      await page.locator('.story-page').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const count = await page.locator('.story-screen').count()
      assert.equal(count, route === '' ? 6 : route === 'ppt' ? 5 : 4)
      for (let chapter = 0; chapter < count; chapter++) {
        await page.locator('.story-pager > a').nth(chapter).evaluate(link => link.click())
        await page.waitForFunction(index => document.querySelector('.story-page').dataset.activeScreen === String(index), chapter)
        const active = page.locator('.story-screen.is-active')
        const issues = await active.evaluate(section => {
          const result = []
          const viewport = section.getBoundingClientRect()
          const footer = section.querySelector('.story-screen-meta').getBoundingClientRect()
          const visible = el => {
            const rect = el.getBoundingClientRect()
            return rect.width > 0 && rect.height > 0 && getComputedStyle(el).display !== 'none'
          }
          const label = el => `${el.className || el.tagName}: ${el.textContent.trim().slice(0, 24)}`
          const nodes = [...section.querySelectorAll('.story-copy > *, .story-visual a, .story-visual button, .story-media, .story-steps li, .story-route-copy, .story-figure-preview, .ppt-gallery-slide, .ppt-gallery-footer')].filter(visible)
          for (const node of nodes) {
            const r = node.getBoundingClientRect()
            if (r.left < -1 || r.right > innerWidth + 1 || r.top < viewport.top - 1 || r.bottom > footer.top + 1) result.push(`clipped or overlaps footer: ${label(node)}`)
          }
          for (const node of [...document.querySelectorAll('.story-nav-inner > *, .story-pager a')].filter(visible)) {
            const r = node.getBoundingClientRect()
            if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) result.push(`navigation outside viewport: ${label(node)}`)
          }
          for (const link of [...section.querySelectorAll('a, button')].filter(visible)) {
            const r = link.getBoundingClientRect()
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            if (!link.contains(hit)) result.push(`covered action: ${label(link)}`)
          }
          const copy = section.querySelector('.story-copy').getBoundingClientRect()
          const visual = section.querySelector('.story-visual').getBoundingClientRect()
          if (visual.width && visual.height && copy.left < visual.right && copy.right > visual.left && copy.top < visual.bottom && copy.bottom > visual.top) result.push('copy and visual overlap')
          if (document.documentElement.scrollWidth > innerWidth) result.push('horizontal overflow')
          const root = document.querySelector('.story-scroll')
          if (Math.abs(root.scrollTop - root.clientHeight * Number(section.dataset.chapter)) > 1) result.push('chapter no longer fills one viewport')
          return result
        })
        checked++
        if (issues.length) failures.push({ route: route || '/', chapter, width, height, issues })

        // Visible card pixels must not change when the copy's blur is removed.
        // This catches the original bug even though the scrim ignores pointer events.
        const sample = width === 768 && ((route === '' && [1, 4, 5].includes(chapter)) || (route === 'figure' && chapter === 1) || (route === 'ppt' && chapter === 2))
        if (sample && !issues.length) {
          await active.locator('img').evaluateAll(images => Promise.all(images.map(img => { img.loading = 'eager'; return img.decode().catch(() => {}) })))
          const card = active.locator('.story-media, .story-steps, .story-directory a, .story-figure-preview .fastui-card, .ppt-gallery-choices button').first()
          const box = await card.boundingBox()
          const clip = { x: box.x + 5, y: box.y + 5, width: box.width - 10, height: box.height - 10 }
          const before = await page.screenshot({ clip, animations: 'disabled' })
          const style = await page.addStyleTag({ content: '.story-copy::before { content: none !important; }' })
          const after = await page.screenshot({ clip, animations: 'disabled' })
          await style.evaluate(el => el.remove())
          // Layer recomposition can rerasterize a few image/SVG edge pixels.
          // Allow at most 0.1% of pixels with a maximum 12/255 channel delta;
          // a blur affecting a region or a larger color change still fails.
          const changed = await page.evaluate(async ([beforeURL, afterURL]) => {
            const pixels = async url => {
              const img = new Image(); img.src = url; await img.decode()
              const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height
              const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0)
              return ctx.getImageData(0, 0, img.width, img.height).data
            }
            const [a, b] = await Promise.all([pixels(beforeURL), pixels(afterURL)])
            if (a.length !== b.length) return true
            let changedPixels = 0
            for (let i = 0; i < a.length; i += 4) {
              const delta = Math.max(...[0, 1, 2, 3].map(channel => Math.abs(a[i + channel] - b[i + channel])))
              if (delta > 12) return true
              if (delta > 1) changedPixels++
            }
            return changedPixels > a.length / 4 * 0.001
          }, [before, after].map(buffer => `data:image/png;base64,${buffer.toString('base64')}`))
          if (changed) failures.push({ route: route || '/', chapter, width, height, issues: ['copy scrim changes visible card pixels'] })
          compositingChecks++
        }
        if (sample || (width === 320 && height === 568 && ((route === '' && [2, 4, 5].includes(chapter)) || (route === 'figure' && chapter === 1))) || (width === 844 && route === 'ppt' && chapter === 2)) {
          await active.locator('img').evaluateAll(images => Promise.all(images.map(img => { img.loading = 'eager'; return img.decode().catch(() => {}) })))
          await page.screenshot({ path: path.join(output, `${route || 'home'}-${chapter}-${width}x${height}.png`) })
        }
      }
    }
    console.log(`Checked all chapters at ${width}×${height}`)
  } finally { await context.close() }
}

try {
  // Two independent browser contexts keep the full route/size matrix bounded.
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (nextViewport < viewports.length) {
      const [width, height] = viewports[nextViewport++]
      await auditViewport(width, height)
    }
  }))
} finally {
  await browser.close()
  await writeFile(path.join(output, 'results.json'), JSON.stringify({ checked, compositingChecks, failures, errors }, null, 2))
}
assert.deepEqual(errors, [])
assert.deepEqual(failures, [])
console.log(`Passed ${checked} chapter/viewport checks and ${compositingChecks} blur-compositing checks`)
