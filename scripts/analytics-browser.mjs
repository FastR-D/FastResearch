// Deterministic UI contract checks; provider authentication and real payloads are
// covered by the Go HTTP integration tests. Run against Vite or the built app.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
const origin = process.env.FASTRESEARCH_CHECK_URL ?? 'http://127.0.0.1:18789'
const output = process.env.FASTRESEARCH_CHECK_OUTPUT ?? 'test-results/analytics'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH ?? '/opt/microsoft/msedge/msedge', headless: true })
const errors = []
let maxWidthShift = 0
async function startLayoutCheck(page) {
  await page.evaluate(() => {
    const samples = []
    const check = { samples, running: true }
    window.analyticsLayoutCheck = check
    const sample = () => {
      const dashboard = document.querySelector('.analytics-dashboard')
      const header = dashboard.firstElementChild
      samples.push([dashboard, header].flatMap(element => {
        const rect = element.getBoundingClientRect()
        return [rect.x, rect.width]
      }))
      if (check.running) requestAnimationFrame(sample)
    }
    sample()
  })
}
async function finishLayoutCheck(page, label) {
  const samples = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    window.analyticsLayoutCheck.running = false
    return window.analyticsLayoutCheck.samples
  })
  const shift = Math.max(...samples.flatMap(sample => sample.map((value, i) => Math.abs(value - samples[0][i]))))
  maxWidthShift = Math.max(maxWidthShift, shift)
  assert.equal(shift, 0, `${label}: dashboard/header horizontal position or width shifted`)
}
const base = { duration_seconds: 5460, papers_read: 24, edits_count: 91, ai_runs: 12, exports_count: 5, comments_count: 8, total_events: 220 }
const apps = [
  { ...base, client_id: 'research', name: 'FastResearch', custom_metrics: { app_launches: 17, workflow_updates: 5 }, modules: [{ ...base, module: 'workspace' }], last_sync_at: '2026-11-29T06:00:00Z' },
  { ...base, client_id: 'write', name: 'FastWrite', custom_metrics: { latex_compiles: 32, checkpoints_created: 12 }, modules: [{ ...base, module: 'editor' }], last_sync_at: '2026-11-29T06:00:00Z' },
]
try {
  for (const theme of ['light', 'dark']) for (const width of [390, 1440]) for (const routePath of ['/analytics', '/workspace?view=analytics']) {
    const context = await browser.newContext({ colorScheme: theme, viewport: { width, height: 1000 } })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    let admin = true
    let configured = true
    let fail = false
    let query
    let overviewGate
    function holdNextOverview() {
      let release, received
      const pending = new Promise(resolve => { release = resolve })
      const arrived = new Promise(resolve => { received = resolve })
      overviewGate = { pending, received }
      return { release, arrived }
    }
    async function checkStableUpdate(action, label) {
      const gate = holdNextOverview()
      await startLayoutCheck(page)
      await page.evaluate(() => { window.previousAnalyticsChart = document.querySelector('svg.analytics-chart') })
      await action()
      await gate.arrived
      await page.locator('.analytics-dashboard[aria-busy="true"]').waitFor()
      assert.equal(await page.getByRole('heading', { name: '各项目使用情况' }).count(), 1, `${label}: previous data disappeared`)
      assert.ok(await page.evaluate(() => window.previousAnalyticsChart === document.querySelector('svg.analytics-chart')), `${label}: chart was remounted while loading`)
      gate.release()
      await page.locator('.analytics-dashboard[aria-busy="false"]').waitFor()
      await finishLayoutCheck(page, `${theme}/${width}/${routePath}/${label}`)
    }
    const heartbeats = []
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.startsWith('/api/')) return route.continue()
      switch (url.pathname) {
        case '/api/analytics/overview': {
          query = url.searchParams
          const gate = overviewGate
          overviewGate = undefined
          if (gate) { gate.received(); await gate.pending }
          if (fail) return route.fulfill({ status: 503, json: { error: 'Unavailable' } })
          const count = Number(query.get('range')?.replace('d', '') || 30)
          return route.fulfill({ json: {
            configured, canViewAll: admin, scope: admin && query.get('scope') === 'all' ? 'all' : 'me',
            overview: configured ? {
              range: query.get('range'), summary: { total_duration_seconds: 10920, total_papers_read: 48, total_edits: 182, total_ai_runs: 24, total_exports: 10, total_comments: 16, total_events: 440 },
              by_app: apps.filter(app => !query.get('client_id') || app.client_id === query.get('client_id')),
              daily_series: Array.from({ length: count }, (_, i) => ({ ...base, duration_seconds: i * 120, day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10) })),
              top_users: [{ ...base, subject: 'user-1', name: '研究员甲' }],
              recent_events: [{ id: 'event-1', app_name: 'FastResearch', name: '研究员甲', metric_type: 'app_launches', module: 'launcher', value: 1, occurred_at: '2026-11-29T06:00:00Z' }],
            } : undefined,
          } })
        }
        case '/api/auth/fastcas/available': return route.fulfill({ json: { enabled: true, login_enabled: true } })
        case '/api/content/me': return route.fulfill({ json: { person: '研究员甲', keyId: 'key', accountId: 'account', role: admin ? 'admin' : 'member', expiresAt: 9999999999999 } })
        case '/api/workspace/apps': return route.fulfill({ json: { apps: [] } })
        case '/api/workflow/team': return route.fulfill({ json: { members: [] } })
        case '/api/telemetry/activity': heartbeats.push(route.request().postDataJSON()); return route.fulfill({ status: 202, json: { ok: true } })
        default: throw new Error(`Unexpected API ${url.pathname}`)
      }
    })
    const initial = holdNextOverview()
    await page.goto(origin + routePath)
    await initial.arrived
    await page.locator('.analytics-placeholder').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const placeholder = await page.locator('.analytics-placeholder').boundingBox()
    assert.ok(placeholder.height >= 480, 'initial placeholder must reserve dashboard height')
    assert.equal(await page.locator('.analytics-dashboard').evaluate(element => getComputedStyle(element).scrollbarGutter), 'stable')
    if (routePath.startsWith('/workspace')) assert.equal(await page.locator('#workspace-content').evaluate(element => getComputedStyle(element).scrollbarGutter), 'stable')
    await startLayoutCheck(page)
    initial.release()
    await page.locator('.analytics-dashboard[aria-busy="false"]').waitFor()
    await page.getByRole('heading', { name: '各项目使用情况' }).waitFor()
    await finishLayoutCheck(page, `${theme}/${width}/${routePath}/initial`)
    assert.equal(await page.getByRole('heading', { name: '数据中心', exact: true }).count(), 1)
    assert.equal(await page.getByRole('heading', { name: '活跃用户排行' }).count(), 0)
    await checkStableUpdate(() => page.getByLabel('时间范围', { exact: true }).selectOption('7d'), 'range')
    await page.waitForFunction(() => document.querySelectorAll('svg.analytics-chart g[tabindex]').length === 7)
    assert.equal(query.get('range'), '7d')
    await page.getByLabel('趋势指标').selectOption('papers_read')
    await page.getByRole('group', { name: '每日论文阅读量趋势', exact: true }).waitFor()
    await page.locator('svg.analytics-chart g[tabindex]').first().focus()
    await checkStableUpdate(() => page.getByLabel('应用筛选').selectOption('research'), 'app')
    await page.getByText('展开模块明细（1）', { exact: true }).waitFor()
    await page.getByText('展开模块明细（1）', { exact: true }).click()
    await page.getByRole('heading', { name: 'workspace', exact: true }).waitFor()
    assert.equal(query.get('client_id'), 'research')
    assert.equal(await page.getByText('应用启动 · 17', { exact: true }).count(), 1)
    await checkStableUpdate(() => page.getByRole('button', { name: '全站总览', exact: true }).click(), 'scope')
    await page.getByRole('heading', { name: '活跃用户排行' }).waitFor()
    await page.getByRole('heading', { name: '最近同步事件' }).waitFor()
    assert.equal(query.get('scope'), 'all')
    await page.waitForFunction(() => { const svg = document.querySelector('svg.analytics-chart'); return Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${theme}/${width}/${routePath} overflows`)
    if (routePath.startsWith('/workspace')) assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'workspace must scroll within its main pane')
    await page.screenshot({ path: `${output}/${theme}-${width}-${routePath.startsWith('/workspace') ? 'workspace' : 'standalone'}.png`, fullPage: !routePath.startsWith('/workspace') })
    fail = true
    await checkStableUpdate(() => page.getByRole('button', { name: '刷新', exact: true }).click(), 'failed refresh')
    await page.getByText('数据加载失败，请点击刷新重试。', { exact: true }).waitFor()
    assert.equal(await page.getByRole('heading', { name: '各项目使用情况' }).count(), 1, 'failed refresh discarded previous data')
    fail = false
    admin = false
    await checkStableUpdate(() => page.getByRole('button', { name: '刷新', exact: true }).click(), 'refresh')
    await page.getByRole('heading', { name: '各项目使用情况' }).waitFor()
    await page.waitForFunction(() => ![...document.querySelectorAll('button')].some(el => el.textContent === '全站总览'))
    assert.equal(await page.getByRole('heading', { name: '活跃用户排行' }).count(), 0)
    configured = false
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    await page.getByText('使用数据暂不可用', { exact: true }).waitFor()
    fail = true
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    await page.getByText('数据加载失败，请点击刷新重试。', { exact: true }).waitFor()
    fail = false; configured = true
    await page.getByRole('button', { name: '刷新', exact: true }).click()
    await page.getByRole('heading', { name: '各项目使用情况' }).waitFor()
    if (routePath.startsWith('/workspace')) {
      await page.clock.install()
      await page.reload()
      await page.getByRole('heading', { name: '各项目使用情况' }).waitFor()
      await page.clock.fastForward(60_000)
      await page.waitForFunction(() => true)
      assert.equal(heartbeats.length, 1)
      assert.deepEqual(heartbeats[0], { module: 'analytics', metric_type: 'active_seconds', value: 60 })
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) })
      await page.clock.fastForward(120_000)
      assert.equal(heartbeats.length, 1, 'hidden page emitted activity')
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')) })
      await page.clock.fastForward(60_000)
      await page.waitForFunction(() => true)
      assert.equal(heartbeats.length, 2, 'visible page did not resume activity')
    }
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log(`Analytics UI passed: routes, controls, scopes, modules, failure recovery, responsive themes, chart accessibility and heartbeat visibility. Maximum horizontal loading/refresh shift: ${maxWidthShift}px.`)
} finally { await browser.close() }
