import type { BookOpenText } from 'lucide-react';
export type EntryId = 'fast-write' | 'fast-read' | 'fast-news' | 'fast-ppt' | 'fast-figure' | 'fast-lab' | 'agenthost'
export type WorkflowModule = EntryId
export type Entry = { id: EntryId; name: string; label: string; description: string; Icon: typeof BookOpenText; url?: string; tone: string }
export type BearerSession = { token: string }
export type AdminSession = BearerSession & { username: string; expiresAt: number }
export type MemberSession = BearerSession & { person: string; keyId: string; expiresAt: number; source?: string; role?: 'member' | 'admin'; accountId?: string }
export type PersonalKey = { id: string; person: string; keyPreview: string; active: boolean; createdAt?: string; expiresAt?: string | null }
export type InsightItem = { id: string; title: string; summary?: string; url?: string; source?: string; direction?: string; authors?: string; venue?: string; receivedAt?: string }
export type TaskStatus = 'pending' | 'active' | 'done'
export type WorkspaceView = 'analytics' | 'status' | 'today' | 'workflow' | 'insight' | 'team' | 'routing' | 'deployments' | 'admin'
export type WorkflowTask = { id: string; module: WorkflowModule; title: string; description: string; status: TaskStatus; completedAt?: string | null }
export type Workflow = { id: string; title: string; source?: string; receivedAt?: string; currentIndex: number; doneCount: number; total: number; completed: boolean; currentTask?: WorkflowTask | null; tasks: WorkflowTask[] }
export type AppTaskItem = { id: string; taskId?: string | null; kind?: string; title: string; commitment?: string; minimumAction?: string; status: string; completionType?: string; completionSummary?: string; targetMinutes?: number; position?: number; workspace?: { system: string; label: string; url?: string } | null }
export type AppTaskProgress = { total: number; completed: number; inProgress: number; planned: number; skipped: number }
export type AppTaskSummary = { received: boolean; date?: string; timezone?: string; items: AppTaskItem[]; progress: AppTaskProgress }
export type TeamWorkflow = { keyId: string; person: string; workflow: Workflow | null; apps?: Record<string, { accountState: string; tasks?: AppTaskSummary | null; message?: string }> }
export type WorkspaceApp = { id: string; name?: string; configured: boolean; auth: 'cas' | 'direct'; capabilities?: ('activity' | 'tasks')[]; launchPath: string | null }
export type RosterOwner = { id: string; name: string; feishu_open_id?: string; receiver_ref?: string }
export type RosterDirection = { id: string; name: string; priority?: number; keywords: string[]; owners: RosterOwner[] }
export type FastInsightRoster = { keywords: string[]; members: RosterOwner[]; directions: RosterDirection[]; default_owner?: RosterOwner }

export type AnalyticsMetrics = {
  duration_seconds: number; papers_read: number; edits_count: number; ai_runs: number
  exports_count: number; comments_count: number; total_events: number
}
export type AnalyticsApp = AnalyticsMetrics & {
  client_id: string; name: string; active_users: number; last_sync_at: string | null
  custom_metrics?: Record<string, number>; modules: (AnalyticsMetrics & { module: string })[]
}
type AnalyticsEventDetails = {
  app_name: string; client_id: string; name: string; subject: string; email?: string
  module: string; metric_type: string; value: number; unit: string; occurred_at: string
}
export type AnalyticsEvent = AnalyticsEventDetails & { id: string; event_count?: number }
export type AnalyticsEventGroup = AnalyticsEventDetails & { event_count: number }
export type AnalyticsDurationSeries = { id: string; name: string; seconds: Record<string, number> }
export type AnalyticsOverview = {
  range: string
  summary: { total_duration_seconds: number; total_papers_read: number; total_edits: number; total_ai_runs: number; total_exports: number; total_comments: number; total_events: number }
  by_app: AnalyticsApp[]
  daily_series: (AnalyticsMetrics & { day: string })[]
  top_users: (AnalyticsMetrics & { subject: string; name: string; email: string; active_apps: number })[]
  recent_events: AnalyticsEvent[]
  analytics?: { duration_by_app: AnalyticsDurationSeries[]; duration_by_user?: AnalyticsDurationSeries[]; event_groups: AnalyticsEventGroup[] }
}
export type AnalyticsResponse = { configured: boolean; scope: 'me' | 'all'; canViewAll: boolean; overview?: AnalyticsOverview }
