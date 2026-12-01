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
    let legacy = false
    let query
    let overviewGate
    function holdNextOverview() {
      let resolveGate, received
      const pending = new Promise(resolve => { resolveGate = resolve })
      const arrived = new Promise(resolve => { received = resolve })
      overviewGate = { pending, received }
      return { release: () => { overviewGate = undefined; resolveGate() }, arrived }
    }
    async function checkStableUpdate(action, label, keepChart = true) {
      const gate = holdNextOverview()
      await startLayoutCheck(page)
      await page.evaluate(() => { window.previousAnalyticsChart = document.querySelector('svg.analytics-chart') })
      await action()
      await gate.arrived
      await page.locator('.analytics-dashboard[aria-busy="true"]').waitFor()
      if (keepChart) {
        assert.equal(await page.getByRole('heading', { name: '各项目使用情况' }).count(), 1, `${label}: previous data disappeared`)
        assert.ok(await page.evaluate(() => window.previousAnalyticsChart === document.querySelector('svg.analytics-chart')), `${label}: chart was remounted while loading`)
      }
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
          const params = url.searchParams
          query = params
          const gate = overviewGate
          if (gate) { gate.received(); await gate.pending }
          if (fail) return route.fulfill({ status: 503, json: { error: 'Unavailable' } })
          const count = Number(params.get('range')?.replace('d', '') || 30)
          const team = admin && params.get('scope') === 'all'
          const shownApps = apps.filter(app => !params.get('client_id') || app.client_id === params.get('client_id'))
          const daily = Array.from({ length: count }, (_, i) => ({ ...base, duration_seconds: i * 120, day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10) }))
          const seconds = (numerator, denominator) => Object.fromEntries(daily.map(day => [day.day, day.duration_seconds * numerator / denominator]))
          const event = { client_id: 'research', app_name: 'FastResearch', subject: 'user-1', name: '研究员甲', metric_type: 'active_seconds', unit: 'seconds', module: 'analytics', value: 5, occurred_at: '2026-11-05T06:00:00Z' }
          return route.fulfill({ json: {
            configured, canViewAll: admin, scope: team ? 'all' : 'me',
            overview: configured ? {
              range: params.get('range'), summary: { total_duration_seconds: 10920, total_papers_read: 48, total_edits: 182, total_ai_runs: 24, total_exports: 10, total_comments: 16, total_events: 440 },
              by_app: shownApps,
              daily_series: daily,
              top_users: [{ ...base, subject: 'user-1', name: '研究员甲' }],
              recent_events: [{ ...event, id: 'event-1' }, { ...event, id: 'event-2', value: 8, occurred_at: '2026-11-05T06:00:08Z' }],
              analytics: legacy ? undefined : {
                duration_by_app: shownApps.map(app => ({ id: app.client_id, name: app.name, seconds: seconds(1, shownApps.length) })),
                duration_by_user: team ? [{ id: 'user-1', name: '研究员甲', seconds: seconds(1, 3) }, { id: 'user-2', name: '研究员乙', seconds: seconds(2, 3) }] : undefined,
                event_groups: [{ ...event, event_count: 12, value: 84 }, ...(team ? [{ ...event, subject: 'user-2', name: '研究员乙', event_count: 5, value: 32 }] : [])],
              },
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
    const chartColors = () => page.locator('svg.analytics-chart g[tabindex]').nth(1).locator('.analytics-bar').evaluateAll(bars => bars.map(bar => bar.getAttribute('fill')))
    assert.equal(new Set(await chartColors()).size, 2, 'personal bars use two application colors')
    await page.getByRole('list', { name: '图例' }).getByText('FastWrite', { exact: true }).waitFor()
    await checkStableUpdate(() => page.getByLabel('时间范围', { exact: true }).selectOption('7d'), 'range')
    await page.waitForFunction(() => document.querySelectorAll('svg.analytics-chart g[tabindex]').length === 7)
    assert.equal(query.get('range'), '7d')
    await page.getByLabel('趋势指标').selectOption('papers_read')
    await page.getByRole('group', { name: '每日论文阅读量趋势', exact: true }).waitFor()
    await page.locator('svg.analytics-chart g[tabindex]').first().focus()
    await checkStableUpdate(() => page.getByLabel('应用筛选').selectOption('research'), 'app')
    await page.getByRole('button', { name: '模块明细（1）' }).click()
    await page.getByRole('dialog').getByRole('heading', { name: 'workspace', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    assert.equal(query.get('client_id'), 'research')
    const details = page.getByRole('button', { name: '查看 FastResearch 的 2 类独特事件' })
    await details.click()
    const uniqueDialog = page.getByRole('dialog', { name: 'FastResearch · 独特事件' })
    await uniqueDialog.getByText('应用启动', { exact: true }).waitFor()
    assert.equal(await uniqueDialog.getByText('17', { exact: true }).count(), 1)
    await page.keyboard.press('Escape')
    await uniqueDialog.waitFor({ state: 'detached' })
    assert.equal(await details.evaluate(element => element === document.activeElement), true, 'dialog restores trigger focus')
    const personalTab = page.getByRole('tab', { name: '个人' })
    const teamTab = page.getByRole('tab', { name: '团队' })
    await checkStableUpdate(async () => { await personalTab.focus(); await personalTab.press('ArrowRight') }, 'scope', false)
    assert.equal(await teamTab.getAttribute('aria-selected'), 'true')
    await page.getByRole('heading', { name: '活跃用户排行' }).waitFor()
    assert.equal(await page.getByRole('heading', { name: '近期合并事件' }).count(), 0)
    assert.equal(query.get('scope'), 'all')
    await page.getByLabel('趋势指标').selectOption('duration_seconds')
    await page.getByLabel('着色方式').selectOption('user')
    await page.getByRole('list', { name: '图例' }).getByText('研究员乙').waitFor()
    assert.equal(new Set(await chartColors()).size, 2, 'team bars use two member colors')
    await page.getByLabel('着色方式').selectOption('app')
    await page.getByRole('list', { name: '图例' }).getByText('FastResearch').waitFor()
    const eventsTab = page.getByRole('tab', { name: '事件记录' })
    await eventsTab.click()
    const eventPanel = page.getByRole('tabpanel', { name: '事件记录' })
    await eventPanel.getByRole('cell', { name: '1m 24s', exact: true }).waitFor()
    assert.equal(await eventPanel.locator('tbody tr').count(), 1, 'personal event groups are used in place of individual events')
    await eventPanel.getByRole('button', { name: '团队' }).click()
    await eventPanel.getByRole('cell', { name: '研究员乙' }).waitFor()
    assert.equal(query.get('scope'), 'all')
    assert.equal(await eventPanel.locator('tbody tr').count(), 2)
    legacy = true
    await eventPanel.getByRole('button', { name: '个人' }).click()
    await eventPanel.getByRole('cell', { name: '13s', exact: true }).waitFor()
    assert.equal(await eventPanel.locator('tbody tr').count(), 1, 'legacy short events are grouped in the browser')
    legacy = false
    await teamTab.click()
    await page.locator('.analytics-dashboard[aria-busy="false"]').waitFor()
    await page.waitForFunction(() => { const svg = document.querySelector('svg.analytics-chart'); return Math.abs(svg.viewBox.baseVal.width - svg.getBoundingClientRect().width) < 1 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${theme}/${width}/${routePath} overflows`)
    assert.ok(await page.locator('.analytics-apps-table tbody th').first().evaluate(cell => cell.clientWidth >= 132), 'application name column keeps a readable width')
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
    await teamTab.waitFor({ state: 'detached' })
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
      await page.bringToFront()
      await page.clock.pauseAt(Date.now() + 1000)
      const firstHeartbeat = page.waitForResponse('**/api/telemetry/activity')
      await page.clock.runFor(18_000)
      await firstHeartbeat
      assert.equal(heartbeats.length, 1)
      assert.deepEqual(heartbeats[0], { module: 'analytics', metric_type: 'active_seconds', value: 15 })
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) })
      await page.clock.runFor(1000)
      const hiddenCount = heartbeats.length
      await page.clock.runFor(120_000)
      assert.equal(heartbeats.length, hiddenCount, 'hidden page emitted activity')
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')) })
      const resumedHeartbeat = page.waitForResponse('**/api/telemetry/activity')
      await page.clock.runFor(15_000)
      await resumedHeartbeat
      assert.equal(heartbeats.length, hiddenCount + 1, 'visible page did not resume activity')
    }
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log(`Analytics UI passed: routes, tabs, stacked charts, application dialogs, grouped events, failure recovery, responsive themes and heartbeat visibility. Maximum horizontal loading/refresh shift: ${maxWidthShift}px.`)
} finally { await browser.close() }
