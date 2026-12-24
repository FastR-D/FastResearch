/* eslint-disable react-refresh/only-export-components -- This entry point mounts the router and does not export components. */
import { text as t } from '../shared/copy'
import { Badge, Card, CardBody, Loading } from '@fastrd/ui-react'
import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, FlaskConical, type LucideIcon } from 'lucide-react'
import 'virtual:uno.css'
import '../shared/auth/color-mode'
import { migrateLegacyMemberSession } from '../shared/auth/member-session'
import { productHref,products,workspaceHref } from '../shared/products'
import '../styles/index.css'
import '../styles/route-loading.css'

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
const loadingTool = params.get('tool')
const loadingProduct = product ?? products.find(app => app.tool === loadingTool) ?? products.find(app => app.tool === 'fast-news')

function RouteLoading({ name, Icon = FlaskConical }: { name: string; Icon?: LucideIcon }) {
  return <main className="route-loading" aria-busy="true">
    <Card className="route-loading__card">
      <CardBody className="route-loading__body">
        <header className="route-loading__header">
          <a href={import.meta.env.BASE_URL} className="route-loading__brand">
            <span className="route-loading__brandmark"><FlaskConical size={19} strokeWidth={1.8} aria-hidden="true" /></span>
            <span className="route-loading__brandname">{t('site.name')}</span>
          </a>
          <span className="route-loading__edition">RESEARCH WORKSPACE</span>
        </header>
        <div className="route-loading__visual" aria-hidden="true">
          <span className="route-loading__orbit route-loading__orbit--outer" />
          <span className="route-loading__orbit route-loading__orbit--inner" />
          <span className="route-loading__mark"><Icon size={29} strokeWidth={1.7} /></span>
          <span className="route-loading__dot" />
        </div>
        <section className="route-loading__copy" aria-labelledby="route-loading-title">
          <Badge className="route-loading__badge"><span className="route-loading__pulse" aria-hidden="true" />{t('routeLoading.eyebrow')}</Badge>
          <h1 id="route-loading-title" className="route-loading__title">{t('routeLoading.title')}<span>{name}<ArrowRight size={21} aria-hidden="true" /></span></h1>
          <p className="route-loading__description">{t('routeLoading.description')}</p>
        </section>
        <div className="route-loading__status"><Loading label={t('common.loading')} /><span className="route-loading__coordinates" aria-hidden="true">FR&nbsp; / &nbsp;UI</span></div>
        <progress className="fastui-progress route-loading__progress" aria-label={t('common.loading')} />
      </CardBody>
    </Card>
    <p className="route-loading__footer">{t('site.name')}<span aria-hidden="true"> · </span>{t('routeLoading.footer')}</p>
  </main>
}

function routeLoadingName(route: string) {
  if (route === '/workspace') {
    const view = params.get('view')
    if (view === 'today') return t('today.title')
    if (view === 'insight') return t('workspace.insightLabel')
    if (view === 'team') return t('team.label')
    if (view === 'status') return t('status.title')
    if (view === 'analytics') return t('analytics.title')
    if (view === 'routing') return t('workspace.routing')
    if (view === 'deployments') return t('admin.deployments')
    if (view === 'admin') return t('admin.manageAccount')
    const tool = new URLSearchParams(window.location.search).get('tool')
    return products.find(item => item.tool === tool)?.name ?? products.find(item => item.tool === 'fast-news')?.name ?? t('header.workspace')
  }
  if (route === '/analytics') return t('analytics.title')
  if (route === '/status') return t('status.title')
  if (route === '/ai-resources') return t('resources.title')
  const intro = products.find(item => route === `/intro/${item.id}`)
  if (intro) return intro.name
  return route === '/' ? t('site.overview') : t('site.name')
}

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
  const loadingName = routeLoadingName(relativePath)
  if (isWorkspace) void migrateLegacyMemberSession()
  if (isProductPage) document.documentElement.classList.add('promo-route')
  document.documentElement.lang = 'zh-CN'
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ActivityTelemetry />
      <Suspense fallback={<RouteLoading name={loadingName} Icon={loadingProduct?.Icon} />}>
      {relativePath === '/analytics' ? <AnalyticsPage /> : relativePath === '/status' ? <StatusPage /> : relativePath === '/ai-resources' ? <ResourcesPage /> : isWorkspace ? <App /> : isProductPage ? <PromoPage product={product} /> : <main className="route-not-found"><h1>{t('site.notFound.title')}</h1><p>{t('site.notFound.description')}</p><a href={import.meta.env.BASE_URL}>{t('site.overview')}</a><a href={workspaceHref}>{t('site.workspace')}</a></main>}
      </Suspense>
    </StrictMode>,
  )
}
