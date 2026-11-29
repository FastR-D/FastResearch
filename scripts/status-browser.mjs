// Deterministic status UI checks; start Vite or the built server before running.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
const origin = process.env.FASTRESEARCH_CHECK_URL ?? 'http://127.0.0.1:18791'
const output = process.env.FASTRESEARCH_CHECK_OUTPUT ?? 'test-results/status'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.EDGE_PATH, headless: true })
const names = ['FastResearch', 'FastCAS', 'FastWrite', 'FastFigure', 'FastPPT', 'FastRead', 'FastNews', 'FastTask', 'FastLabs', 'FastInsight', 'FastHarness', 'AgentHost']
const projects = names.map((name, i) => ({
  id: name.toLowerCase(), name, repository: `FastR-D/${name}`, publicUrl: i === 10 ? '' : 'https://fastrd.io',
  healthStatus: i === 2 ? 'down' : i === 9 ? 'unknown' : 'healthy', httpStatus: i === 2 ? 503 : i === 9 ? 0 : 200, latencyMs: 14,
  healthError: i === 2 ? 'Health probe returned HTTP 503' : '', tag: 'v2026.11.29-deploy.6', sha: i === 11 ? '' : '2316d731234567890', deployedAt: '2026-11-29T08:05:00Z',
  latestCommitSha: 'abcd1231234567890', latestCommitMessage: 'Improve deployment health reporting and release metadata', latestCommitAuthor: 'FastRD', latestCommitDate: '2026-11-29T09:00:00Z',
  githubError: i === 9 ? 'unavailable' : '', githubCheckedAt: '2026-11-29T09:00:00Z', syncState: i === 0 ? 'behind' : i === 11 ? 'undeployed' : 'up_to_date',
  compareUrl: i === 0 ? 'https://github.com/FastR-D/FastResearch/compare/2316d73...abcd123' : '',
}))
const fixture = { refreshedAt: '2026-11-29T09:30:00Z', projects, history: Array.from({ length: 12 }, (_, i) => ({ timestamp: '2026-11-29T08:05:00Z', app: projects[i].id, repository: projects[i].repository, operation: i === 1 ? 'rollback' : 'deploy', status: i === 2 ? 'failed' : i === 1 ? 'rolled_back' : 'success', tag: projects[i].tag, sha: projects[i].sha, runId: '123456', durationMs: 4800, error: i === 2 ? 'Deployment failed' : '' })) }
const errors = []
try {
  for (const colorScheme of ['light', 'dark']) for (const width of [320, 768, 1440]) {
    const context = await browser.newContext({ colorScheme, viewport: { width, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const page = await context.newPage()
    if (width === 1440 && colorScheme === 'light') await page.clock.install()
    page.on('pageerror', e => errors.push(e.message))
    let requests = 0
    let failed = false
    let force = false
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.startsWith('/api/')) return route.continue()
      if (url.pathname === '/api/status/overview') {
        requests++
        force = url.searchParams.get('refresh') === '1'
        return route.fulfill({ status: failed ? 503 : 200, json: failed ? { error: 'Unavailable' } : fixture })
      }
      const data = url.pathname === '/api/workspace/apps' ? { apps: [] } : url.pathname === '/api/auth/fastcas/available' ? { enabled: false } : {}
      return route.fulfill({ status: url.pathname === '/api/content/me' ? 401 : 200, json: data })
    })
    await page.goto(`${origin}/status`)
    await page.getByRole('heading', { name: '部分服务异常' }).waitFor()
    assert.equal(await page.locator('tbody tr').count(), 12)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow ${colorScheme}/${width}`)
    await page.screenshot({ path: `${output}/${colorScheme}-${width}.png`, fullPage: true })
    await page.getByRole('button', { name: '待上线', exact: true }).click()
    assert.equal(await page.locator('tbody tr').count(), 1)
    await page.getByRole('link', { name: 'Compare · 查看差异' }).waitFor()
    await page.getByRole('button', { name: '异常', exact: true }).click()
    assert.equal(await page.locator('tbody tr').count(), 2)
    await page.getByRole('button', { name: '全部', exact: true }).click()
    await page.getByRole('searchbox').fill('FastCAS')
    assert.equal(await page.locator('tbody tr').count(), 1)
    await page.getByRole('searchbox').fill('no-result')
    await page.getByText('没有匹配的项目', { exact: true }).waitFor()
    await page.getByRole('searchbox').fill('')
    await page.getByRole('button', { name: '复制 FastResearch 已部署 Commit SHA', exact: true }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), projects[0].sha)
    await page.getByRole('button', { name: '立即刷新', exact: true }).click()
    await page.getByRole('button', { name: '立即刷新', exact: true }).waitFor()
    assert.equal(force, true)
    failed = true
    await page.getByRole('button', { name: '立即刷新', exact: true }).click()
    await page.getByText('刷新失败，当前显示上次成功读取的数据。').waitFor()
    assert.equal(await page.locator('tbody tr').count(), 12)
    failed = false
    if (width === 1440 && colorScheme === 'light') {
      const before = requests
      await page.clock.runFor(30000)
      await page.getByRole('button', { name: '立即刷新', exact: true }).waitFor()
      assert.equal(requests, before + 1)
      await page.getByRole('checkbox').uncheck()
      await page.clock.runFor(30000)
      assert.equal(requests, before + 1)
      await page.clock.resume()
    }
    await page.goto(`${origin}/workspace?view=status`)
    await page.getByRole('heading', { name: '系统状态', exact: true }).waitFor()
    await page.getByRole('heading', { name: '部分服务异常' }).waitFor()
    assert.equal(await page.locator('tbody tr').count(), 12)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `workspace overflow ${colorScheme}/${width}`)
    await page.screenshot({ path: `${output}/workspace-${colorScheme}-${width}.png`, fullPage: true })
    if (width >= 768) {
      await page.getByRole('button', { name: '团队进度', exact: true }).click()
      await page.getByRole('button', { name: '系统状态', exact: true }).click()
      assert.equal(new URL(page.url()).searchParams.get('view'), 'status')
    }
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Status browser checks passed: light/dark, 320/768/1440px, both routes, filters, copy, refresh, polling, stale data, navigation.')
} finally { await browser.close() }
