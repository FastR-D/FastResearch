import { text as t } from '../../shared/copy'
import type { AnalyticsEvent, AnalyticsEventGroup } from '../../shared/types'

export const metrics = ['duration_seconds', 'papers_read', 'edits_count', 'ai_runs', 'exports_count', 'comments_count'] as const
export const summaryKeys = ['total_duration_seconds', 'total_papers_read', 'total_edits', 'total_ai_runs', 'total_exports', 'total_comments'] as const
export type Metric = typeof metrics[number]

export function label(metric: string) {
  const key = `analytics.metric.${metric === 'active_seconds' ? 'duration_seconds' : metric}`
  const value = t(key)
  return value === key ? metric : value
}

export function format(metric: string, value = 0, unit?: string) {
  if (metric !== 'duration_seconds' && metric !== 'active_seconds' && unit !== 'seconds') {
    return value.toLocaleString('zh-CN') + (unit === 'bytes' ? ' B' : '')
  }
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor(value % 3600 / 60)
  const seconds = value % 60
  return [hours && `${hours}h`, minutes && `${minutes}m`, (seconds || !value) && `${seconds}s`].filter(Boolean).join(' ')
}

export const date = (value: string, timeZone?: string) => new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone })

export function groupEvents(events: readonly (AnalyticsEvent | AnalyticsEventGroup)[]) {
  const groups = new Map<string, AnalyticsEventGroup & { key: string; latest: number }>()
  for (const event of events) {
    const latest = Date.parse(event.occurred_at)
    if (!Number.isFinite(latest)) continue
    const day = new Date(latest).toISOString().slice(0, 10)
    const key = JSON.stringify([day, event.subject || event.name || event.email, event.client_id || event.app_name, event.module, event.metric_type, event.unit])
    const group = groups.get(key)
    const count = event.event_count ?? 1
    if (group) {
      group.event_count += count
      group.value += event.value
      if (latest > group.latest) {
        group.latest = latest
        group.occurred_at = event.occurred_at
      }
    } else {
      groups.set(key, { ...event, key, event_count: count, latest })
    }
  }
  return [...groups.values()].sort((a, b) => b.latest - a.latest)
}
