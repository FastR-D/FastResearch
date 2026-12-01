import { Button, Card, EmptyState, SegmentedControl } from '@fastrd/ui-react'
import { useState } from 'react'
import { text as t } from '../../shared/copy'
import type { AnalyticsApp, AnalyticsMetrics, AnalyticsOverview, AnalyticsResponse } from '../../shared/types'
import { Dialog } from '../../shared/ui/Dialog'
import { date, format, groupEvents, label, metrics } from './analytics-data'

function CommonMetrics({ data }: { data: AnalyticsMetrics }) {
  return <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">{metrics.map(metric => <div key={metric} className="grid gap-1"><dt className="analytics-muted text-xs">{label(metric)}</dt><dd className="font-medium tabular-nums">{format(metric, data[metric])}</dd></div>)}</dl>
}

export function ApplicationsTable({ apps, updating }: { apps: AnalyticsApp[]; updating: boolean }) {
  const [detail, setDetail] = useState<{ id: string; kind: 'unique' | 'modules' } | null>(null)
  const selected = detail ? apps.find(app => app.client_id === detail.id) : undefined
  return <section className="grid gap-3 min-w-0" aria-labelledby="analytics-projects">
    <h2 id="analytics-projects" className="fastui-heading text-lg">{t('analytics.projects')}</h2>
    <Card>{apps.length ? <div className="analytics-table-scroll" tabIndex={0} role="region" aria-labelledby="analytics-projects">
      <table className="analytics-table analytics-apps-table">
        <thead><tr>
          <th scope="col">{t('analytics.application')}</th>
          {metrics.map(metric => <th key={metric} scope="col" className="analytics-number">{label(metric)}</th>)}
          <th scope="col" className="analytics-number">{t('analytics.eventCount')}</th>
          <th scope="col">{t('analytics.unique')}</th>
          <th scope="col">{t('analytics.lastSync')}</th>
        </tr></thead>
        <tbody>{apps.map(app => {
          const name = app.name || app.client_id
          const unique = Object.keys(app.custom_metrics ?? {}).length
          return <tr key={app.client_id}>
            <th scope="row"><span className="block">{name}</span>{!!app.modules?.length && <button type="button" disabled={updating} className="fastui-link analytics-module-link" aria-haspopup="dialog" onClick={() => setDetail({ id: app.client_id, kind: 'modules' })}>{t('analytics.modules', { count: app.modules.length })}</button>}</th>
            {metrics.map(metric => <td key={metric} className="analytics-number">{format(metric, app[metric])}</td>)}
            <td className="analytics-number">{format('total_events', app.total_events)}</td>
            <td>{unique ? <Button size="sm" disabled={updating} aria-haspopup="dialog" aria-label={t('analytics.openUniqueFor', { app: name, count: unique })} onClick={() => setDetail({ id: app.client_id, kind: 'unique' })}>{t('analytics.openUnique', { count: unique })}</Button> : <span className="analytics-muted" title={t('analytics.noUnique')}>—<span className="sr-only">{t('analytics.noUnique')}</span></span>}</td>
            <td className="analytics-sync analytics-muted">{app.last_sync_at ? <time dateTime={app.last_sync_at}>{date(app.last_sync_at)}</time> : t('analytics.noSync')}</td>
          </tr>
        })}</tbody>
      </table>
    </div> : <EmptyState title={t('analytics.noApps')} />}</Card>
    {selected && detail && <Dialog wide title={t(`analytics.${detail.kind}Title`, { app: selected.name || selected.client_id })} onClose={() => setDetail(null)} t={t}>
      {detail.kind === 'unique' ? <dl className="analytics-metric-details">
        {Object.entries(selected.custom_metrics ?? {}).map(([metric, value]) => <div key={metric}><dt>{label(metric)}</dt><dd>{format(metric, value)}</dd></div>)}
      </dl> : <div className="analytics-module-details">
        {selected.modules?.map(module => <section key={module.module} className="grid gap-3"><h3 className="font-medium break-all">{module.module}</h3><CommonMetrics data={module} /></section>)}
      </div>}
    </Dialog>}
  </section>
}

export function AnalyticsLeaderboard({ users }: { users: AnalyticsOverview['top_users'] }) {
  return <section className="grid gap-3 min-w-0" aria-labelledby="analytics-users">
    <h2 id="analytics-users" className="fastui-heading text-lg">{t('analytics.leaderboard')}</h2>
    <Card>{users?.length ? <div className="analytics-table-scroll" tabIndex={0} role="region" aria-labelledby="analytics-users"><table className="analytics-table">
      <thead><tr><th scope="col">{t('analytics.user')}</th>{(['duration_seconds', 'papers_read', 'ai_runs'] as const).map(metric => <th key={metric} scope="col" className="analytics-number">{label(metric)}</th>)}</tr></thead>
      <tbody>{[...users].sort((a, b) => b.duration_seconds - a.duration_seconds).map(user => <tr key={user.subject}><th scope="row">{user.name || user.email || user.subject}</th><td className="analytics-number">{format('duration_seconds', user.duration_seconds)}</td><td className="analytics-number">{format('papers_read', user.papers_read)}</td><td className="analytics-number">{format('ai_runs', user.ai_runs)}</td></tr>)}</tbody>
    </table></div> : <EmptyState title={t('analytics.noUsers')} />}</Card>
  </section>
}

export function AnalyticsEvents({ overview, scope, canViewAll, onScopeChange }: {
  overview?: AnalyticsOverview
  scope: AnalyticsResponse['scope']
  canViewAll: boolean
  onScopeChange: (scope: AnalyticsResponse['scope']) => void
}) {
  const groups = groupEvents(overview?.analytics?.event_groups ?? overview?.recent_events ?? [])
  return <section className="grid gap-3 min-w-0" aria-labelledby="analytics-events">
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <h2 id="analytics-events" className="fastui-heading text-lg">{t('analytics.recent')}</h2>
      {canViewAll && <SegmentedControl className="analytics-event-scope" label={t('analytics.scope')} value={scope} options={[
        { value: 'me', label: t('analytics.me') }, { value: 'all', label: t('analytics.all') },
      ]} onChange={value => onScopeChange(value === 'all' ? 'all' : 'me')} />}
    </div>
    {overview && <Card>{groups.length ? <div className="analytics-table-scroll" tabIndex={0} role="region" aria-labelledby="analytics-events"><table className="analytics-table analytics-event-table">
      <thead><tr>
        <th scope="col">{t('analytics.eventType')}</th><th scope="col">{t('analytics.application')}</th>
        {scope === 'all' && <th scope="col">{t('analytics.user')}</th>}
        <th scope="col" className="analytics-number">{t('analytics.eventCount')}</th><th scope="col" className="analytics-number">{t('analytics.eventValue')}</th><th scope="col">{t('analytics.eventLatest')}</th>
      </tr></thead>
      <tbody>{groups.map(group => <tr key={group.key}>
        <th scope="row">{label(group.metric_type)}</th>
        <td>{group.app_name || group.client_id}{group.module && <span className="block text-xs analytics-muted">{group.module}</span>}</td>
        {scope === 'all' && <td>{group.name || group.email || group.subject}</td>}
        <td className="analytics-number">{format('total_events', group.event_count)}</td>
        <td className="analytics-number">{format(group.metric_type, group.value, group.unit)}</td>
        <td className="analytics-sync"><time dateTime={group.occurred_at}>{date(group.occurred_at, 'UTC')}</time></td>
      </tr>)}</tbody>
    </table></div> : <EmptyState title={t('analytics.noEvents')} />}</Card>}
  </section>
}
