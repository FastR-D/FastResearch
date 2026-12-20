/* eslint-disable react-refresh/only-export-components -- This entry point mounts the router and does not export components. */
import { text as t } from '../shared/copy'
import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import 'virtual:uno.css'
import '../shared/auth/color-mode'
import { migrateLegacyMemberSession } from '../shared/auth/member-session'
import { productHref,products,workspaceHref } from '../shared/products'
import '../styles/index.css'

import { activitySession, request } from '../shared/api/client'
import { startActivityTracking } from '../shared/activity-tracker'

function ActivityTelemetry() {
  useEffect(() => {
    void request('/api/content/me').catch(() => {})
    return startActivityTracking({
      context: () => activitySession.identity ? { identity: activitySession.identity, module: activitySession.module || (['workspace', 'analytics', 'status'].includes(relativePath.slice(1)) ? relativePath.slice(1) : 'portal') } : null,
      report: delta => request('/api/telemetry/activity', { method: 'POST', body: JSON.stringify(delta), keepalive: true }),
    })
  }, [])
  return null
}

const AnalyticsPage = lazy(() => import('../features/analytics/AnalyticsPage'))
const StatusPage = lazy(() => import('../features/status/StatusPage'))
const ResourcesPage = lazy(() => import('../features/resources/ResourcesPage'))
const App = lazy(() => import('../features/workspace/WorkspacePage'))
const PromoPage = lazy(() => import('../pages/promo/PromoPage'))

const basePath = import.meta.env.BASE_URL.replace(/\/+$/, '')
const path = window.location.pathname.replace(/\/+$/, '')
const relativePath = path.slice(basePath.length) || '/'
const params = new URLSearchParams(window.location.search)
const callback = relativePath === '/' && (params.has('fastcas') || ['#home', '#modules'].includes(window.location.hash))
const product = products.find(app => relativePath === `/intro/${app.id}`)

// The product homepage stays public even when a member session exists.
// Legacy login callbacks retain their workspace destination and parameters.
if (callback) {
  window.location.replace(`${workspaceHref}${window.location.search}${window.location.hash}`)
} else if (relativePath === '/intro') {
  window.location.replace(`${import.meta.env.BASE_URL}${window.location.search}${window.location.hash}`)
} else if (relativePath === '/intro/fastharness') {
  window.location.replace(`${productHref('harness')}${window.location.search}${window.location.hash}`)
} else if (relativePath === '/fastppt') {
  window.location.replace(productHref('ppt'))
} else {
  const isWorkspace = relativePath === '/workspace'
  const isProductPage = relativePath === '/' || Boolean(product)
  if (isWorkspace) void migrateLegacyMemberSession()
  if (isProductPage) document.documentElement.classList.add('promo-route')
  document.documentElement.lang = 'zh-CN'
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ActivityTelemetry />
      <Suspense fallback={<main role="status">{t('common.loading')}</main>}>
      {relativePath === '/analytics' ? <AnalyticsPage /> : relativePath === '/status' ? <StatusPage /> : relativePath === '/ai-resources' ? <ResourcesPage /> : isWorkspace ? <App /> : isProductPage ? <PromoPage product={product} /> : <main className="route-not-found"><h1>{t('site.notFound.title')}</h1><p>{t('site.notFound.description')}</p><a href={import.meta.env.BASE_URL}>{t('site.overview')}</a><a href={workspaceHref}>{t('site.workspace')}</a></main>}
      </Suspense>
    </StrictMode>,
  )
}
