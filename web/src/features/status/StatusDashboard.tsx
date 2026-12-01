import { Alert, Badge, Button, Card, CardBody, Checkbox, EmptyState, Loading, TextField } from '@fastrd/ui-react'
import { Activity, Check, Copy, ExternalLink, GitCommitHorizontal, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { APIError, request } from '../../shared/api/client'
import { text as t } from '../../shared/copy'
import type { AdminSession } from '../../shared/types'
import { type Health, probeHealth, uncheckedHealth } from './probeHealth'
import './status.css'

type Deployment = { tag: string; sha: string; runId: string; release: string; deployedAt: string }
type Project = Deployment & {
  id: string; name: string; repository: string; publicUrl: string; healthUrl: string
  latestCommitSha: string; latestCommitMessage: string; latestCommitAuthor: string; latestCommitDate: string; latestCommitUrl: string
  githubError: string; githubCheckedAt: string
  syncState: 'up_to_date' | 'behind' | 'undeployed' | 'unknown'; compareUrl: string
}
type DeployEvent = Deployment & { timestamp: string; app: string; repository: string; operation: string; status: string; durationMs: number; error: string }
type Overview = { refreshedAt: string; projects: Project[]; history: DeployEvent[]; agentHostStatusStale: boolean }
type Filter = 'all' | 'unhealthy' | 'behind'

function date(value: string) {
  if (!value) return t('status.noDate')
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? t('status.noDate') : parsed.toLocaleString('zh-CN', { hour12: false })
}

function CommitLink({ repository, sha }: { repository: string; sha: string }) {
  return sha ? <a className="fastui-link status-sha" href={`https://github.com/${repository}/commit/${encodeURIComponent(sha)}`} target="_blank" rel="noreferrer" title={sha}>{sha.slice(0, 7)}</a> : <span className="status-muted">—</span>
}

function ProjectRow({ project: p, onCopy, copied, showRelease }: { project: Project & Health; onCopy: (sha: string) => void; copied: string; showRelease: boolean }) {
  const healthy = p.healthStatus === 'healthy'
  const healthDetail = p.healthError ? t(`status.probe.${p.healthError}`) : undefined
  return <tr>
    <td data-label={t('status.project')}><div className="grid gap-2">
      <strong className="text-base">{p.name}</strong>
      <a className="fastui-link text-xs break-all" href={`https://github.com/${p.repository}`} target="_blank" rel="noreferrer">{p.repository}</a>
      {p.publicUrl && <a className="fastui-link inline-flex items-center gap-1 text-xs w-fit" href={p.publicUrl} target="_blank" rel="noreferrer">{t('status.openService')}<ExternalLink size={12} /></a>}
    </div></td>
    <td data-label={t('status.health')}><div className="grid gap-2 justify-items-start">
      <Badge tone={healthy ? 'success' : p.healthStatus === 'unknown' ? undefined : 'danger'} className={p.healthStatus === 'unknown' ? 'status-neutral' : ''} title={healthDetail}><span aria-hidden="true">● </span>{t(`status.health.${p.healthStatus}`)}</Badge>
      <span className="status-muted text-xs">{p.healthStatus !== 'unknown' ? `${p.latencyMs} ms` : '—'}{p.httpStatus > 0 && ` · HTTP ${p.httpStatus}`}</span>
      {healthDetail && <span className="status-muted text-xs">{healthDetail}</span>}
    </div></td>
    <td data-label={t('status.deployed')}><div className="grid gap-2 justify-items-start min-w-0">
      {p.tag ? <Badge className="break-all">{p.tag}</Badge> : <span className="status-muted">{t('status.noRelease')}</span>}
      <div className="flex items-center gap-2"><CommitLink repository={p.repository} sha={p.sha} />{p.sha && <Button variant="icon" size="xs" aria-label={t('status.copySha', { name: p.name })} title={t('status.copy')} onClick={() => onCopy(p.sha)}>{copied === p.sha ? <Check size={13} /> : <Copy size={13} />}</Button>}</div>
      <time className="status-muted text-xs" dateTime={p.deployedAt || undefined}>{date(p.deployedAt)}</time>
      {showRelease && p.release && <button type="button" className="fastui-link status-sha break-all text-left text-xs" title={t('status.copyRelease')} aria-label={t('status.copyReleaseFor', { name: p.name })} onClick={() => onCopy(p.release)}>{copied === p.release ? `${p.release} ✓` : p.release}</button>}
    </div></td>
    <td data-label={t('status.latest')}><div className="grid gap-2 min-w-0">
      <div className="flex items-center flex-wrap gap-2"><GitCommitHorizontal size={15} className="status-muted" /><CommitLink repository={p.repository} sha={p.latestCommitSha} /><Badge tone={p.syncState === 'up_to_date' ? 'success' : p.syncState === 'behind' ? 'warning' : undefined} className={['unknown', 'undeployed'].includes(p.syncState) ? 'status-neutral' : ''}>{t(`status.sync.${p.syncState}`)}</Badge></div>
      <p className="status-message" title={p.latestCommitMessage}>{p.latestCommitMessage || t('status.noCommit')}</p>
      {p.latestCommitAuthor && <span className="text-xs status-muted" title={date(p.latestCommitDate)}>{p.latestCommitAuthor} · {date(p.latestCommitDate)}</span>}
      {p.compareUrl && <a className="fastui-link text-xs w-fit" href={p.compareUrl} target="_blank" rel="noreferrer">{t('status.compare')} ↗</a>}
      {p.githubError && <span className="text-xs status-muted" title={p.githubCheckedAt ? date(p.githubCheckedAt) : undefined}>{t('status.githubStale')}</span>}
    </div></td>
  </tr>
}

export function StatusDashboard({ adminSession, onSessionExpired }: { adminSession?: AdminSession; onSessionExpired?: () => void }) {
  const [data, setData] = useState<Overview | null>(null)
  const [health, setHealth] = useState<Record<string, Health>>({})
  const [checkedAt, setCheckedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [automatic, setAutomatic] = useState(true)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [historyProject, setHistoryProject] = useState('')
  const [copied, setCopied] = useState('')
  const [copyError, setCopyError] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const targets = useRef<Project[]>([])
  const load = useCallback(async (force = false) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    const check = async (projects: Project[]) => {
      const ready = projects.filter(project => project.healthUrl).values()
      await Promise.all(Array.from({ length: 3 }, async () => {
        for (const project of ready) {
          if (controller.signal.aborted) return
          const result = await probeHealth(project.healthUrl, controller.signal)
          if (!controller.signal.aborted) setHealth(previous => ({ ...previous, [project.id]: result }))
        }
      }))
      if (!controller.signal.aborted) setCheckedAt(new Date().toISOString())
    }
    const previousTargets = targets.current
    const checks = previousTargets.length ? check(previousTargets) : undefined
    try {
      const endpoint = adminSession ? '/api/admin/deployments' : '/api/status/overview'
      const result = await request<Overview>(`${endpoint}${force ? '?refresh=1' : ''}`, { signal: controller.signal }, adminSession)
      if (!controller.signal.aborted) {
        targets.current = result.projects
        setData(result)
        setError(false)
        if (!checks) await check(result.projects)
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        if (adminSession && err instanceof APIError && (err.status === 401 || err.status === 403)) onSessionExpired?.()
        else setError(true)
      }
    } finally {
      await checks
      if (!controller.signal.aborted) setLoading(false)
      if (pending.current === controller) pending.current = null
    }
  }, [adminSession, onSessionExpired])
  useEffect(() => {
    void load()
    return () => { pending.current?.abort(); pending.current = null }
  }, [load])
  useEffect(() => {
    if (!automatic) return
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 30000)
    return () => window.clearInterval(timer)
  }, [automatic, load])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(''), 2500)
    return () => window.clearTimeout(timer)
  }, [copied])
  const copy = async (sha: string) => {
    try { await navigator.clipboard.writeText(sha); setCopied(sha); setCopyError(false) } catch { setCopyError(true) }
  }
  const projects = (data?.projects ?? []).map(project => ({ ...project, ...(health[project.id] ?? uncheckedHealth) }))
  const history = data?.history.filter(event => !historyProject || event.app === historyProject) ?? []
  const healthy = projects.filter(p => p.healthStatus === 'healthy').length
  const synced = projects.filter(p => p.syncState === 'up_to_date').length
  const behind = projects.filter(p => p.syncState === 'behind').length
  const abnormal = projects.some(p => p.healthStatus === 'down' || p.healthStatus === 'degraded')
  const unknown = projects.some(p => p.healthStatus === 'unknown')
  const banner = !checkedAt && loading ? 'loading' : abnormal ? 'unhealthy' : !data || unknown ? 'unknown' : behind ? 'behind' : 'healthy'
  const query = search.trim().toLowerCase()
  const visible = projects.filter(p => (filter === 'all' || (filter === 'unhealthy' ? p.healthStatus !== 'healthy' : p.syncState === 'behind')) && [p.name, p.repository, p.tag, p.sha, p.latestCommitSha].some(v => v.toLowerCase().includes(query)))
  return <div className="status-dashboard grid gap-6" aria-busy={loading}>
    <Card><CardBody className="flex flex-wrap items-center gap-4 p-5 md:p-6">
      <Activity size={28} className={`status-signal status-signal-${banner}`} aria-hidden="true" />
      <div className="grid gap-1 flex-1 min-w-48" aria-live="polite"><h2 className="fastui-heading text-lg">{t(`status.banner.${banner}`)}</h2><p className="status-muted text-xs">{t('status.healthChecked')} {checkedAt ? date(checkedAt) : '—'}</p></div>
      <div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-xs cursor-pointer"><Checkbox checked={automatic} onChange={e => setAutomatic(e.target.checked)} />{t('status.auto')}</label><Button onClick={() => void load(true)} disabled={loading}><RefreshCw size={15} className={loading ? 'status-spinning' : ''} />{t(loading ? 'status.refreshing' : 'status.refresh')}</Button></div>
    </CardBody></Card>
    {error && <Alert tone="danger">{t(data ? 'status.refreshFailed' : 'status.loadFailed')}</Alert>}
    {data?.agentHostStatusStale && <Alert tone="warning">{t('status.agentHostStale')}</Alert>}
    {copyError && <Alert tone="warning">{t('status.copyFailed')}</Alert>}
    <span className="sr-only" role="status">{copied ? t('status.copied') : ''}</span>
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {[
        ['healthy', data ? `${healthy} / ${projects.length}` : '—'],
        ['synced', data ? synced : '—'],
        ['behind', data ? behind : '—'],
        ['history', data ? data.history.length : '—'],
      ].map(([key, value]) => <Card key={key}><CardBody className="p-5 grid gap-3"><span className="text-xs status-muted">{t(`status.kpi.${key}`)}</span><strong className="text-2xl tabular-nums">{value}</strong></CardBody></Card>)}
    </div>
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <div className="flex gap-1" role="group" aria-label={t('status.filters')}>
        {(['all', 'unhealthy', 'behind'] as const).map(value => <Button key={value} variant="navigation" aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(`status.filter.${value}`)}</Button>)}
      </div>
      <label className="flex items-center gap-2 w-full sm:w-80"><Search size={16} aria-hidden="true" /><TextField type="search" value={search} onChange={e => setSearch(e.target.value)} aria-label={t('status.search')} placeholder={t('status.search')} className="w-full" /></label>
    </div>
    {loading && !data ? <Loading label={t('status.loading')} /> : data && <Card className="overflow-hidden">
      {visible.length ? <table className="status-table"><caption className="sr-only">{t('status.projects')}</caption><thead><tr>{['project', 'health', 'deployed', 'latest'].map(key => <th key={key} scope="col">{t(`status.${key}`)}</th>)}</tr></thead><tbody>{visible.map(p => <ProjectRow key={p.id} project={p} onCopy={value => void copy(value)} copied={copied} showRelease={Boolean(adminSession)} />)}</tbody></table> : <EmptyState title={t('status.noResults')} />}
    </Card>}
    <section className="grid gap-3" aria-labelledby="status-history-title">
      <div className="flex flex-wrap items-center gap-3"><h2 id="status-history-title" className="fastui-heading text-lg">{t('status.history')}</h2><Badge>{history.length}</Badge>{adminSession && <select className="status-project-select" aria-label={t('status.project')} value={historyProject} onChange={e => setHistoryProject(e.target.value)}><option value="">{t('status.allProjects')}</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>}<span className="status-muted text-xs ml-auto">{t('status.historyLimit')}</span></div>
      <Card><div className="status-history" tabIndex={0} role="region" aria-label={t('status.history')}>
        {!data ? <Loading label={t('status.loading')} /> : history.length === 0 ? <EmptyState title={t('status.noHistory')}><p>{t('status.noHistoryHint')}</p></EmptyState> : <ol>{history.map((e, index) => {
          const success = ['success', 'succeeded', 'healthy'].includes(e.status)
          const rollback = ['rolled_back', 'rollback', 'rolled-back'].includes(e.status)
          return <li key={`${e.timestamp}-${e.app}-${index}`} className="status-event">
            <div className="flex flex-wrap items-center gap-2"><time dateTime={e.timestamp} className="status-muted text-xs tabular-nums">{date(e.timestamp)}</time><Badge>{projects.find(p => p.id === e.app)?.name ?? e.app}</Badge><span>{t(e.operation === 'rollback' ? 'status.rollback' : 'status.deploy')}</span><Badge tone={success ? 'success' : rollback ? 'warning' : 'danger'}>{t(success ? 'status.success' : rollback ? 'status.rolledBack' : 'status.failed')}</Badge><span className="status-muted text-xs sm:ml-auto">{(e.durationMs / 1000).toFixed(1)} s</span></div>
            <div className="flex flex-wrap items-center gap-3 text-xs"><span className="break-all">{e.tag || '—'}</span><CommitLink repository={e.repository} sha={e.repository ? e.sha : ''} />{e.runId && e.repository && <a className="fastui-link inline-flex items-center gap-1" href={`https://github.com/${e.repository}/actions/runs/${encodeURIComponent(e.runId)}`} target="_blank" rel="noreferrer">{t('status.actions')}<ExternalLink size={12} /></a>}{e.error && <span className="status-muted">{t('status.deployError')}</span>}</div>
            {adminSession && e.release && <div className="status-muted status-sha text-xs break-all">{e.release}</div>}
          </li>
        })}</ol>}
      </div></Card>
    </section>
  </div>
}
