import { Alert, Badge, Button, Card, CardBody, EmptyState, Loading, Select, TabBar } from '@fastrd/ui-react'
import { BarChart3, RefreshCw } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { APIError, apiUrl, request } from '../../shared/api/client'
import { text as t } from '../../shared/copy'
import type { AnalyticsApp, AnalyticsOverview, AnalyticsResponse, MemberSession } from '../../shared/types'
import { AnalyticsEvents, AnalyticsLeaderboard, ApplicationsTable } from './AnalyticsTables'
import { AnalyticsTrend, type DurationGroup } from './AnalyticsTrend'
import { format, label, metrics, summaryKeys, type Metric } from './analytics-data'
import './analytics.css'

type Scope = AnalyticsResponse['scope']
type Tab = Scope | 'events'
type Results = {
  identity: string
  canViewAll: boolean
  byScope: Partial<Record<Scope, AnalyticsResponse>>
  apps: AnalyticsApp[]
}

function loadingPanel() {
  return <Card className="analytics-placeholder"><CardBody className="grid gap-6 p-5">
    <Loading label={t('analytics.loading')} />
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-hidden="true">{metrics.map(name => <div className="analytics-skeleton" key={name} />)}</div>
    <div className="analytics-skeleton analytics-skeleton-chart" aria-hidden="true" />
  </CardBody></Card>
}

function durationSeries(overview: AnalyticsOverview, group: DurationGroup) {
  if (overview.analytics) {
    return group === 'user' ? overview.analytics.duration_by_user ?? [] : overview.analytics.duration_by_app
  }
  // Older FastCAS versions only provide totals. Attribute them when a single application accounts for all time.
  const [app, ...others] = (overview.by_app ?? []).filter(app => app.duration_seconds > 0)
  if (group === 'app' && app && !others.length && app.duration_seconds === overview.summary.total_duration_seconds) {
    return [{ id: app.client_id, name: app.name, seconds: Object.fromEntries(overview.daily_series.map(day => [day.day, day.duration_seconds])) }]
  }
  return []
}

export function AnalyticsDashboard({ member, onLogin }: { member?: MemberSession | null; onLogin?: () => void }) {
  const tabBase = useId()
  const [tab, setTab] = useState<Tab>('me')
  const [eventScope, setEventScope] = useState<Scope>('me')
  const [range, setRange] = useState('30d')
  const [clientID, setClientID] = useState('')
  const [metric, setMetric] = useState<Metric>('duration_seconds')
  const [teamGroup, setTeamGroup] = useState<DurationGroup>('app')
  const [revision, setRevision] = useState(0)
  const [results, setResults] = useState<Results | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const identity = JSON.stringify([member?.accountId, member?.keyId, member?.source, member?.role, member?.token, member === null])
  const current = results?.identity === identity ? results : null
  const canViewAll = current?.canViewAll === true
  const activeTab = tab === 'all' && !canViewAll ? 'me' : tab
  const scope = activeTab === 'events' ? canViewAll ? eventScope : 'me' : activeTab
  const data = current?.byScope[scope]
  const overview = data?.overview
  const group = scope === 'all' ? teamGroup : 'app'
  const tabs: Tab[] = canViewAll ? ['me', 'all', 'events'] : ['me', 'events']
  const tabItems = tabs.map(value => ({ id: `${tabBase}-${value}`, controls: `${tabBase}-panel-${value}`, label: t(`analytics.${value}`) }))
  const activeItem = tabItems[tabs.indexOf(activeTab)]

  useEffect(() => {
    if (member === null) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ range, scope, client_id: clientID })
    void request<AnalyticsResponse>(`/api/analytics/overview?${query}`, { signal: controller.signal }, member).then(response => {
      if (controller.signal.aborted) return
      setResults(previous => {
        const sameIdentity = previous?.identity === identity ? previous : null
        const byScope = { ...sameIdentity?.byScope, [response.scope]: response }
        if (!response.canViewAll) delete byScope.all
        return {
          identity,
          canViewAll: response.canViewAll,
          byScope,
          apps: (!clientID && response.overview?.by_app) || sameIdentity?.apps || [],
        }
      })
      if (!response.canViewAll) {
        setTab(value => value === 'all' ? 'me' : value)
        setEventScope('me')
      }
    }).catch(err => {
      if (controller.signal.aborted) return
      if (err instanceof APIError && err.status === 401) setResults(null)
      setError(err instanceof APIError && err.status === 401 ? 'auth' : 'load')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [range, scope, clientID, member, identity, revision])

  if (member === null || error === 'auth') return <Card><EmptyState title={t('analytics.loginRequired')}><p>{t('analytics.loginHint')}</p>{onLogin ? <Button onClick={onLogin}>{t('auth.login')}</Button> : <a className="fastui-link" href={apiUrl(`/api/auth/fastcas/login?${new URLSearchParams({ next: '/workspace?view=analytics' })}`)}>{t('auth.login')}</a>}</EmptyState></Card>

  return <div className="analytics-dashboard grid gap-5" aria-busy={loading}>
    <Card><CardBody className="flex flex-wrap items-center gap-4 p-5">
      <BarChart3 size={25} className="text-[var(--fastui-primary)]" aria-hidden="true" />
      <div className="grid gap-1 flex-1 min-w-40"><h2 className="fastui-heading text-lg">{t('analytics.overview')}</h2><p className="analytics-muted text-xs">{t('analytics.description')}</p><span className="analytics-loading-status" role="status"><Badge className={loading ? '' : 'invisible'}>{t('analytics.loading')}</Badge></span></div>
      <label className="grid gap-1 text-xs analytics-muted">{t('analytics.range')}<Select aria-label={t('analytics.range')} value={range} onChange={e => setRange(e.target.value)}>{['7d', '30d', '90d'].map(value => <option key={value} value={value}>{t(`analytics.range.${value}`)}</option>)}</Select></label>
      <label className="grid gap-1 text-xs analytics-muted">{t('analytics.app')}<Select aria-label={t('analytics.app')} value={clientID} onChange={e => setClientID(e.target.value)}><option value="">{t('analytics.allApps')}</option>{current?.apps.map(app => <option key={app.client_id} value={app.client_id}>{app.name || app.client_id}</option>)}</Select></label>
      <Button disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} aria-hidden="true" />{t('analytics.refresh')}</Button>
    </CardBody></Card>

    <TabBar className="analytics-tabs" tabs={tabItems} activeId={activeItem.id} label={t('analytics.sections')} onSelect={id => {
      const next = tabs[tabItems.findIndex(item => item.id === id)]
      if (next) setTab(next)
    }} />
    {tabItems.filter(item => item !== activeItem).map(item => <div hidden key={item.id} id={item.controls} role="tabpanel" aria-labelledby={item.id} />)}
    <div className="analytics-panel grid gap-6 min-w-0" id={activeItem.controls} role="tabpanel" aria-labelledby={activeItem.id} tabIndex={0}>
      {error === 'load' && <Alert tone="danger">{t('analytics.loadFailed')}</Alert>}
      {!data && !error && loadingPanel()}
      {data?.configured === false && <Card><EmptyState title={t('analytics.unconfigured')}><p>{t('analytics.unconfiguredHint')}</p></EmptyState></Card>}
      {activeTab === 'events' && <AnalyticsEvents overview={overview} scope={scope} canViewAll={canViewAll} onScopeChange={setEventScope} />}
      {activeTab !== 'events' && overview && <>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">{metrics.map((name, i) => <Card key={name}><CardBody className="grid gap-3 p-4"><span className="text-xs analytics-muted">{label(name)}</span><strong className="text-xl tabular-nums">{format(name, overview.summary[summaryKeys[i]])}</strong></CardBody></Card>)}</div>
        {overview.summary.total_events === 0 && <Alert>{t('analytics.emptyHint')}</Alert>}
        <Card><CardBody className="grid gap-4 p-5"><div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="fastui-heading text-lg">{t('analytics.trend')}</h2>
          <div className="flex flex-wrap items-center gap-3">
            {scope === 'all' && metric === 'duration_seconds' && <label className="flex items-center gap-2 text-xs analytics-muted">{t('analytics.color')}<Select aria-label={t('analytics.color')} value={group} onChange={e => setTeamGroup(e.target.value === 'user' ? 'user' : 'app')}><option value="app">{t('analytics.color.app')}</option><option value="user">{t('analytics.color.user')}</option></Select></label>}
            <label className="flex items-center gap-2 text-xs analytics-muted">{t('analytics.metric')}<Select aria-label={t('analytics.metric')} value={metric} onChange={e => setMetric(e.target.value as Metric)}>{metrics.slice(0, 4).map(name => <option key={name} value={name}>{label(name)}</option>)}</Select></label>
          </div>
        </div>{overview.daily_series?.length ? <AnalyticsTrend days={overview.daily_series} metric={metric} group={group} series={metric === 'duration_seconds' ? durationSeries(overview, group) : undefined} appIDs={current?.apps.map(app => app.client_id) ?? []} /> : <EmptyState title={t('analytics.noTrend')} />}</CardBody></Card>
        <ApplicationsTable apps={overview.by_app ?? []} updating={loading} />
        {scope === 'all' && canViewAll && <AnalyticsLeaderboard users={overview.top_users} />}
      </>}
    </div>
  </div>
}
