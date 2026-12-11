import type { LocalTask } from '../../shared/local-tasks/local-task-types'
import type {
  TrayPanelItem,
  TrayPanelList,
  TrayPanelRun,
  TrayPanelSnapshot
} from '../../shared/tray/tray-panel-types'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { exposeUtcTimestamp, toSqliteUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { formatLocalDay } from '../usage/reporting/range-query/usage-calendar-range'
import { busyWorkspaces, type TrayMachineStats, type TrayWorkspace } from './tray-machine-stats'

// Runs are listed only from the newest page created within the window, so abandoned ones drop out.
const RECENT_RUNS = 20
const ACTIVE_RUN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const SECTION_LIMIT = 5
const DONE_LIMIT = 8
// Bounds the "N more" count for busy days; specs are never read.
const DONE_QUERY_LIMIT = 100

type OrchestrationActivity = { activeRuns: TrayPanelRun[]; doneToday: TrayPanelItem[] }

export type TrayPanelSources = {
  readStats: () => Promise<TrayMachineStats>
  /** Null when no orchestration database exists yet; reading never creates one. */
  orchestrationDb: () => OrchestrationDb | null
  readLocalTasks: () => Promise<LocalTask[]>
}

/** Date-only stamps (`updated: 2026-12-11`) are local days; Date.parse would read them as UTC midnight. */
export function isSameLocalDay(timestamp: string | null, now: Date): boolean {
  if (!timestamp) {
    return false
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
    return timestamp === formatLocalDay(now)
  }
  const ms = Date.parse(exposeUtcTimestamp(timestamp) ?? timestamp)
  return Number.isFinite(ms) && formatLocalDay(new Date(ms)) === formatLocalDay(now)
}

function cap<T>(items: T[], limit = SECTION_LIMIT): TrayPanelList<T> {
  return { items: items.slice(0, limit), more: Math.max(0, items.length - limit) }
}

const localItem = (task: LocalTask): TrayPanelItem => ({
  id: `local:${task.id}`,
  title: task.title,
  detail: task.blockedReason
})

export function readOrchestrationActivity(
  db: OrchestrationDb | null,
  now: Date
): OrchestrationActivity {
  if (!db) {
    return { activeRuns: [], doneToday: [] }
  }
  const oldest = now.getTime() - ACTIVE_RUN_MAX_AGE_MS
  const runs = new Map(
    db
      .listRuns({ limit: RECENT_RUNS })
      .runs.filter((run) => Date.parse(run.created_at) >= oldest)
      .map((run) => [run.id, run])
  )
  const activeRuns = db
    .countRunTaskProgress([...runs.keys()])
    .filter((progress) => progress.active > 0)
    .map((progress) => ({
      id: progress.runId,
      title: runs.get(progress.runId)?.objective ?? progress.runId,
      done: progress.completed,
      total: progress.total
    }))
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // ISO and SQLite spellings share the date prefix, so the bound over-selects and the day check trims.
  const doneToday = db
    .listTasksCompletedSince(toSqliteUtcTimestamp(dayStart.getTime()), DONE_QUERY_LIMIT)
    .filter((task) => isSameLocalDay(task.completedAt, now))
    .map((task) => ({
      id: `task:${task.id}`,
      title: task.title ?? task.id,
      detail: runs.get(task.runId)?.objective ?? null
    }))
  return { activeRuns, doneToday }
}

/** Sources are read in parallel; one that fails leaves only its own sections empty. */
export async function readTrayPanelSnapshot(
  sources: TrayPanelSources,
  now = new Date()
): Promise<TrayPanelSnapshot> {
  const [stats, orchestration, local] = await Promise.allSettled([
    sources.readStats(),
    Promise.resolve().then(() => readOrchestrationActivity(sources.orchestrationDb(), now)),
    sources.readLocalTasks()
  ])
  for (const result of [stats, orchestration, local]) {
    if (result.status === 'rejected') {
      console.warn('[system-tray] panel source unavailable', result.reason)
    }
  }
  let machine: TrayPanelSnapshot['machine'] = null
  let workspaces: TrayWorkspace[] = []
  if (stats.status === 'fulfilled') {
    ;({ workspaces, ...machine } = stats.value)
  }
  const runs = orchestration.status === 'fulfilled' ? orchestration.value : null
  const tasks = local.status === 'fulfilled' ? local.value : []
  const byCategory = (category: LocalTask['statusCategory']): LocalTask[] =>
    tasks.filter((t) => t.statusCategory === category)
  const backlog = byCategory('todo').sort(
    (a, b) => a.priority - b.priority || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  )
  return {
    machine,
    busyWorkspaces: busyWorkspaces(workspaces).map((w) => ({
      id: w.worktreeId,
      name: w.displayName,
      needsPermission: w.status === 'permission'
    })),
    activeRuns: cap(runs?.activeRuns ?? []),
    localInProgress: cap(byCategory('in-progress').map(localItem)),
    localBlocked: cap(byCategory('blocked').map(localItem)),
    doneToday: cap(
      [
        ...(runs?.doneToday ?? []),
        ...byCategory('done')
          .filter((t) => isSameLocalDay(t.updatedAt, now))
          .map(localItem)
      ],
      DONE_LIMIT
    ),
    backlog: cap(backlog.map((task) => ({ ...localItem(task), priority: task.priority })))
  }
}
