import { Alert, Badge, Button, Card, CardBody, EmptyState, Loading, Select } from '@fastrd/ui-react'
import { BarChart3, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { APIError, apiUrl, request } from '../../shared/api/client'
import { text as t } from '../../shared/copy'
import type { AnalyticsApp, AnalyticsMetrics, AnalyticsOverview, AnalyticsResponse, MemberSession } from '../../shared/types'
import './analytics.css'

const metrics = ['duration_seconds', 'papers_read', 'edits_count', 'ai_runs', 'exports_count', 'comments_count'] as const
const summaryKeys = ['total_duration_seconds', 'total_papers_read', 'total_edits', 'total_ai_runs', 'total_exports', 'total_comments'] as const
const uniqueMetrics = new Set(['latex_compiles', 'figure_nodes_saved', 'slides_edited', 'preview_starts', 'checkpoints_created', 'components_reused', 'annotations_created', 'reading_minutes', 'articles_read', 'digests_generated', 'app_launches', 'workflow_updates', 'shares_created'])
type Metric = typeof metrics[number]
const label = (metric: string) => t(`analytics.metric.${metric === 'active_seconds' ? 'duration_seconds' : metric}`)
const format = (metric: string, value = 0) => metric === 'duration_seconds' || metric === 'active_seconds' ? value < 60 ? `${value}s` : `${Math.floor(value / 3600)}h ${Math.floor(value % 3600 / 60)}m` : value.toLocaleString('zh-CN')
const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false })

function CommonMetrics({ data }: { data: AnalyticsMetrics }) {
  return <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">{metrics.map(metric => <div key={metric} className="grid gap-1"><dt className="analytics-muted text-xs">{label(metric)}</dt><dd className="font-medium tabular-nums">{format(metric, data[metric])}</dd></div>)}</dl>
}

function ProjectCard({ app }: { app: AnalyticsApp }) {
  return <Card><CardBody className="grid gap-5 p-5">
    <div className="flex flex-wrap items-center gap-2"><h3 className="fastui-heading text-lg break-all">{app.name || app.client_id}</h3><Badge className="ml-auto">{t('analytics.eventsCount', { count: app.total_events })}</Badge></div>
    <CommonMetrics data={app} />
    <div className="grid gap-2"><h4 className="text-xs analytics-muted">{t('analytics.unique')}</h4><div className="flex flex-wrap gap-2">{Object.entries(app.custom_metrics ?? {}).map(([metric, value]) => <Badge key={metric} title={metric}>{uniqueMetrics.has(metric) ? label(metric) : metric} · {format(metric, value)}</Badge>)}{Object.keys(app.custom_metrics ?? {}).length === 0 && <span className="text-xs analytics-muted">{t('analytics.noUnique')}</span>}</div></div>
    <details className="analytics-modules"><summary>{t('analytics.modules', { count: app.modules?.length ?? 0 })}</summary><div className="grid gap-4 pt-4">{(app.modules ?? []).map(module => <div key={module.module} className="grid gap-2"><h4 className="font-medium break-all">{module.module}</h4><CommonMetrics data={module} /></div>)}{!app.modules?.length && <p className="analytics-muted">{t('analytics.noModules')}</p>}</div></details>
    <p className="text-xs analytics-muted">{t('analytics.lastSync')} {app.last_sync_at ? date(app.last_sync_at) : t('analytics.noSync')}</p>
  </CardBody></Card>
}

function Trend({ days, metric }: { days: AnalyticsOverview['daily_series']; metric: Metric }) {
  const chart = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(920)
  useEffect(() => {
    const element = chart.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(Math.max(240, element.getBoundingClientRect().width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const [focused, setFocused] = useState<string | null>(null)
  const max = Math.max(1, ...days.map(day => day[metric] ?? 0))
  const step = (width - 80) / Math.max(1, days.length)
  const selected = days.find(day => day.day === focused)
  return <div>
    <p className="analytics-muted text-xs mb-2" aria-live="polite">{selected ? `${selected.day} · ${label(metric)} ${format(metric, selected[metric])}` : t('analytics.trendHint')}</p>
    <svg ref={chart} viewBox={`0 0 ${width} 260`} className="analytics-chart" role="group" aria-label={t('analytics.trendLabel', { metric: label(metric) })}>
      <title>{t('analytics.trendLabel', { metric: label(metric) })}</title>
      {[0, 0.5, 1].map(ratio => <g key={ratio}><line x1="65" x2={width - 10} y1={215 - ratio * 180} y2={215 - ratio * 180} className="analytics-gridline" /><text x="58" y={219 - ratio * 180} textAnchor="end">{metric === 'duration_seconds' ? `${Math.round(max * ratio / 60)}m` : Math.round(max * ratio).toLocaleString('zh-CN')}</text></g>)}
      {days.map((day, i) => {
        const height = Math.max(0, day[metric] ?? 0) / max * 180
        const description = `${day.day} · ${label(metric)} ${format(metric, day[metric])}`
        return <g key={day.day} tabIndex={0} role="img" aria-label={description} onFocus={() => setFocused(day.day)} onBlur={() => setFocused(null)} onMouseEnter={() => setFocused(day.day)} onMouseLeave={() => setFocused(null)}>
          <title>{description}</title><rect x={65 + i * step} y="30" width={step} height="190" fill="transparent" />
          <rect className="analytics-bar" x={65 + i * step + step * 0.15} y={215 - height} width={step * 0.7} height={height} rx="2" />
          {(i === 0 || i === days.length - 1 || i === Math.floor(days.length / 2)) && <text x={65 + i * step + step / 2} y="242" textAnchor="middle">{day.day.slice(5)}</text>}
        </g>
      })}
    </svg>
  </div>
}

export function AnalyticsDashboard({ member, onLogin }: { member?: MemberSession | null; onLogin?: () => void }) {
  const [range, setRange] = useState('30d')
  const [scope, setScope] = useState<'me' | 'all'>('me')
  const [clientID, setClientID] = useState('')
  const [metric, setMetric] = useState<Metric>('duration_seconds')
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ identity: string; data: AnalyticsResponse } | null>(null)
  const [apps, setApps] = useState<{ client_id: string; name: string }[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Keep the last response during filter changes, but never across identities.
  const identity = JSON.stringify([member?.accountId, member?.keyId, member?.source, member?.role, member?.token, member === null])
  const data = result?.identity === identity ? result.data : null
  const overview = data?.overview
  useEffect(() => {
    if (member === null) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ range, scope, client_id: clientID })
    void request<AnalyticsResponse>(`/api/analytics/overview?${query}`, { signal: controller.signal }, member).then(response => {
      if (controller.signal.aborted) return
      setResult({ identity, data: response })
      if (response.configured && response.overview && !clientID) setApps(response.overview.by_app ?? [])
    }).catch(err => {
      if (controller.signal.aborted) return
      if (err instanceof APIError && err.status === 401) setResult(null)
      setError(err instanceof APIError && err.status === 401 ? 'auth' : 'load')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [range, scope, clientID, member, identity, revision])

  if (member === null || error === 'auth') return <Card><EmptyState title={t('analytics.loginRequired')}><p>{t('analytics.loginHint')}</p>{onLogin ? <Button onClick={onLogin}>{t('auth.login')}</Button> : <a className="fastui-link" href={apiUrl(`/api/auth/fastcas/login?${new URLSearchParams({ next: '/workspace?view=analytics' })}`)}>{t('auth.login')}</a>}</EmptyState></Card>
  return <div className="analytics-dashboard grid gap-6" aria-busy={loading}>
    <Card><CardBody className="flex flex-wrap items-center gap-4 p-5">
      <BarChart3 size={26} className="text-[var(--fastui-primary)]" aria-hidden="true" />
      <div className="grid gap-1 flex-1 min-w-40"><h2 className="fastui-heading text-lg">{t('analytics.overview')}</h2><p className="analytics-muted text-xs">{t('analytics.description')}</p><span className="analytics-loading-status" role="status"><Badge className={loading ? '' : 'invisible'}>{t('analytics.loading')}</Badge></span></div>
      <label className="grid gap-1 text-xs analytics-muted">{t('analytics.range')}<Select aria-label={t('analytics.range')} value={range} onChange={e => setRange(e.target.value)}>{['7d', '30d', '90d'].map(value => <option key={value} value={value}>{t(`analytics.range.${value}`)}</option>)}</Select></label>
      <label className="grid gap-1 text-xs analytics-muted">{t('analytics.app')}<Select aria-label={t('analytics.app')} value={clientID} onChange={e => setClientID(e.target.value)}><option value="">{t('analytics.allApps')}</option>{apps.map(app => <option key={app.client_id} value={app.client_id}>{app.name || app.client_id}</option>)}</Select></label>
      <Button disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} />{t('analytics.refresh')}</Button>
      <div className="flex flex-wrap gap-1 w-full" role="group" aria-label={t('analytics.scope')}>
        <Button variant="navigation" aria-pressed={data?.scope !== 'all'} onClick={() => setScope('me')}>{t('analytics.me')}</Button>
        {data?.canViewAll === true && <Button variant="navigation" aria-pressed={data.scope === 'all'} onClick={() => setScope('all')}>{t('analytics.all')}</Button>}
      </div>
    </CardBody></Card>
    {error === 'load' && <Alert tone="danger">{t('analytics.loadFailed')}</Alert>}
    {!data && !error && <Card className="analytics-placeholder"><CardBody className="grid gap-6 p-5"><Loading label={t('analytics.loading')} /><div className="grid grid-cols-2 sm:grid-cols-3 gap-3" aria-hidden="true">{metrics.map(name => <div className="analytics-skeleton" key={name} />)}</div><div className="analytics-skeleton analytics-skeleton-chart" aria-hidden="true" /></CardBody></Card>}
    {data?.configured === false && <Card><EmptyState title={t('analytics.unconfigured')}><p>{t('analytics.unconfiguredHint')}</p></EmptyState></Card>}
    {data?.configured && overview && <>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">{metrics.map((name, i) => <Card key={name}><CardBody className="grid gap-3 p-4"><span className="text-xs analytics-muted">{label(name)}</span><strong className="text-xl tabular-nums">{format(name, overview.summary[summaryKeys[i]])}</strong></CardBody></Card>)}</div>
      {overview.summary.total_events === 0 && <Alert>{t('analytics.emptyHint')}</Alert>}
      <Card><CardBody className="grid gap-4 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="fastui-heading text-lg">{t('analytics.trend')}</h2><label className="flex items-center gap-2 text-xs analytics-muted">{t('analytics.metric')}<Select aria-label={t('analytics.metric')} value={metric} onChange={e => setMetric(e.target.value as Metric)}>{metrics.slice(0, 4).map(name => <option key={name} value={name}>{label(name)}</option>)}</Select></label></div>{overview.daily_series?.length ? <Trend days={overview.daily_series} metric={metric} /> : <EmptyState title={t('analytics.noTrend')} />}</CardBody></Card>
      <section className="grid gap-3" aria-labelledby="analytics-projects"><h2 id="analytics-projects" className="fastui-heading text-lg">{t('analytics.projects')}</h2><div className="grid lg:grid-cols-2 gap-4">{(overview.by_app ?? []).map(app => <ProjectCard key={app.client_id} app={app} />)}</div>{!overview.by_app?.length && <Card><EmptyState title={t('analytics.noApps')} /></Card>}</section>
      {data.scope === 'all' && data.canViewAll && <>
        <section className="grid gap-3" aria-labelledby="analytics-users"><h2 id="analytics-users" className="fastui-heading text-lg">{t('analytics.leaderboard')}</h2><Card>{overview.top_users?.length ? <div className="overflow-x-auto"><table className="analytics-table"><caption className="sr-only">{t('analytics.leaderboard')}</caption><thead><tr>{['user', 'duration_seconds', 'papers_read', 'ai_runs'].map(name => <th key={name} scope="col">{name === 'user' ? t('analytics.user') : label(name)}</th>)}</tr></thead><tbody>{[...overview.top_users].sort((a, b) => b.duration_seconds - a.duration_seconds).map(user => <tr key={user.subject}><th scope="row">{user.name || user.email || user.subject}</th><td>{format('duration_seconds', user.duration_seconds)}</td><td>{format('papers_read', user.papers_read)}</td><td>{format('ai_runs', user.ai_runs)}</td></tr>)}</tbody></table></div> : <EmptyState title={t('analytics.noUsers')} />}</Card></section>
        <section className="grid gap-3" aria-labelledby="analytics-events"><h2 id="analytics-events" className="fastui-heading text-lg">{t('analytics.recent')}</h2><Card>{overview.recent_events?.length ? <ol className="analytics-events">{overview.recent_events.map(event => <li key={event.id} className="grid gap-2 p-5"><div className="flex flex-wrap items-center gap-2"><Badge>{event.app_name || event.client_id}</Badge><strong>{event.name || event.subject}</strong><span className="analytics-muted text-xs">{event.module}</span></div><div className="flex flex-wrap gap-3 items-center"><span>{metrics.includes(event.metric_type as Metric) || uniqueMetrics.has(event.metric_type) || event.metric_type === 'active_seconds' ? label(event.metric_type) : event.metric_type} · {format(event.metric_type, event.value)}</span><time className="analytics-muted text-xs sm:ml-auto" dateTime={event.occurred_at}>{date(event.occurred_at)}</time></div></li>)}</ol> : <EmptyState title={t('analytics.noEvents')} />}</Card></section>
      </>}
    </>}
  </div>
}
