import { useEffect, useRef, useState } from 'react'
import { text as t } from '../../shared/copy'
import type { AnalyticsDurationSeries, AnalyticsOverview } from '../../shared/types'
import { format, label, type Metric } from './analytics-data'

export type DurationGroup = 'app' | 'user'

const palette = ['#3975da', '#14947a', '#bd5eb0', '#d28428', '#6e63d9', '#cb5b54', '#188eac', '#779331', '#a46bc6', '#9d7447', '#c25588', '#567f96']

export function AnalyticsTrend({ days, metric, group, series, appIDs }: {
  days: AnalyticsOverview['daily_series']
  metric: Metric
  group: DurationGroup
  series?: AnalyticsDurationSeries[]
  appIDs: string[]
}) {
  const chart = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(920)
  const [focused, setFocused] = useState<string | null>(null)
  useEffect(() => {
    const element = chart.current
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(Math.max(1, element.getBoundingClientRect().width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const total = { name: label(metric), color: 'var(--fastui-primary)' }
  const remainder = { name: t(`analytics.other.${group}`), color: 'var(--fastui-secondary)' }
  const breakdown = metric === 'duration_seconds' && series !== undefined
  const colorOrder = new Map((group === 'app' ? appIDs : []).map((id, index) => [id, index]))
  const categories = (breakdown ? series : []).filter(entry => days.some(day => (entry.seconds?.[day.day] ?? 0) > 0))
    .map((entry, index) => {
      const colorIndex = colorOrder.get(entry.id) ?? colorOrder.size + index
      return { ...entry, name: entry.name || entry.id, color: palette[colorIndex] ?? `hsl(${colorIndex * 137.508 % 360} 62% 51%)` }
    })
  const rows = days.map(day => {
    const value = Math.max(0, day[metric] ?? 0)
    const segments = categories.map(category => ({ category, value: category.seconds?.[day.day] ?? 0 })).filter(segment => segment.value > 0)
    const allocated = segments.reduce((sum, segment) => sum + segment.value, 0)
    const parts = !breakdown || allocated > value ? [] : segments
    const remaining = parts.length ? value - allocated : value
    return { day: day.day, value, parts: remaining > 0 ? [...parts, { category: breakdown ? remainder : total, value: remaining }] : parts }
  })
  const hasRemainder = rows.some(row => row.parts.some(part => part.category === remainder))
  const legend = [...categories.filter(category => rows.some(row => row.parts.some(part => part.category === category))), ...(hasRemainder ? [remainder] : [])]
  const max = Math.max(1, ...rows.map(row => row.value))
  const step = Math.max(1, width - 80) / Math.max(1, days.length)
  const selected = rows.find(row => row.day === focused)

  function description(row: typeof rows[number]) {
    const summary = `${row.day} · ${label(metric)} ${format(metric, row.value)}`
    return breakdown && row.parts.length ? `${summary} · ${row.parts.map(part => `${part.category.name} ${format(metric, part.value)}`).join('、')}` : summary
  }

  return <div>
    <svg ref={chart} viewBox={`0 0 ${width} 246`} className="analytics-chart" role="group" aria-label={t('analytics.trendLabel', { metric: label(metric) })}>
      <title>{t('analytics.trendLabel', { metric: label(metric) })}</title>
      {[0, 0.5, 1].map(ratio => {
        const y = 203 - ratio * 174
        const value = Math.round(max * ratio)
        const tick = metric === 'duration_seconds' && value >= 60 ? `${Math.round(value / 60)}m` : format(metric, value)
        return <g key={ratio}><line x1="63" x2={width - 10} y1={y} y2={y} className="analytics-gridline" /><text x="56" y={y + 4} textAnchor="end">{tick}</text></g>
      })}
      {rows.map((row, i) => {
        const x = 63 + i * step
        let y = 203
        return <g key={row.day} tabIndex={0} role="img" aria-label={description(row)} onFocus={() => setFocused(row.day)} onBlur={() => setFocused(null)} onMouseEnter={() => setFocused(row.day)} onMouseLeave={() => setFocused(null)}>
          <rect className="analytics-bar-target" x={x} y="24" width={step} height="183" rx="2" />
          {row.parts.map(part => {
            const height = part.value / max * 174
            y -= height
            return <rect className="analytics-bar" key={part.category.color} x={x + step * 0.13} y={y} width={step * 0.74} height={height} fill={part.category.color} />
          })}
          {(i === 0 || i === rows.length - 1 || i === Math.floor(rows.length / 2)) && <text x={x + step / 2} y="229" textAnchor="middle">{row.day.slice(5)}</text>}
        </g>
      })}
    </svg>
    <p className="analytics-chart-readout analytics-muted text-xs" aria-live="polite">{selected ? description(selected) : t('analytics.trendHint')}</p>
    {legend.length > 0 && <ul className="analytics-legend" aria-label={t('analytics.legend')}>
      {legend.map(category => <li key={category.color}><span aria-hidden="true" style={{ backgroundColor: category.color }} />{category.name}</li>)}
    </ul>}
  </div>
}
