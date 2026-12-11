import type { LocalTask } from '../../shared/local-tasks/local-task-types'
import type {
  TrayPanelItem,
  TrayPanelList,
  TrayPanelRun,
  TrayPanelSnapshot
} from '../../shared/tray/tray-panel-types'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { TaskStatus } from '../runtime/orchestration/db/orchestration-records'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { busyWorkspaces, type TrayMachineStats } from './tray-machine-stats'

const ACTIVE_TASK_STATUSES: TaskStatus[] = ['ready', 'dispatched', 'blocked']
// ponytail: tasks finished today in Runs older than this page are not listed; add a completed_at index query if missed.
const RECENT_RUNS = 20
const BACKLOG_LIMIT = 5
const DONE_LIMIT = 8

type OrchestrationActivity = { activeRuns: TrayPanelRun[]; doneToday: TrayPanelItem[] }

export type TrayPanelSources = {
  readStats: () => Promise<TrayMachineStats>
  /** Null when no orchestration database exists yet; reading never creates one. */
  orchestrationDb: () => OrchestrationDb | null
  readLocalTasks: () => Promise<LocalTask[]>
}

const localDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Date-only stamps (`updated: 2026-12-11`) are local days; Date.parse would read them as UTC midnight. */
export function isSameLocalDay(timestamp: string | null, now: Date): boolean {
  if (!timestamp) {
    return false
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
    return timestamp === localDate(now)
  }
  const ms = Date.parse(exposeUtcTimestamp(timestamp) ?? timestamp)
  return Number.isFinite(ms) && localDate(new Date(ms)) === localDate(now)
}

const cap = (items: TrayPanelItem[], limit: number): TrayPanelList => ({
  items: items.slice(0, limit),
  more: Math.max(0, items.length - limit)
})

const localItem = (task: LocalTask): TrayPanelItem => ({
  id: `local:${task.id}`,
  title: task.title,
  detail: task.blockedReason
})

function readOrchestrationActivity(db: OrchestrationDb | null, now: Date): OrchestrationActivity {
  if (!db) {
    return { activeRuns: [], doneToday: [] }
  }
  const active = new Set(
    ACTIVE_TASK_STATUSES.flatMap((status) => db.listTasks({ status }).map((t) => t.run_id))
  )
  const runs = new Map(db.listRuns({ limit: RECENT_RUNS }).runs.map((run) => [run.id, run]))
  for (const id of active) {
    const run = runs.has(id) ? undefined : db.getRun(id)
    if (run) {
      runs.set(id, run)
    }
  }
  const activeRuns: TrayPanelRun[] = []
  const doneToday: TrayPanelItem[] = []
  for (const run of runs.values()) {
    const tasks = db.listTasks({ runId: run.id })
    const completed = tasks.filter((t) => t.status === 'completed')
    if (active.has(run.id)) {
      activeRuns.push({
        id: run.id,
        title: run.objective,
        done: completed.length,
        total: tasks.length
      })
    }
    for (const task of completed) {
      if (isSameLocalDay(task.completed_at, now)) {
        doneToday.push({
          id: `task:${task.id}`,
          title: task.display_name || task.task_title || task.spec.split('\n')[0],
          detail: run.objective
        })
      }
    }
  }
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
  const machine = stats.status === 'fulfilled' ? stats.value : null
  const runs = orchestration.status === 'fulfilled' ? orchestration.value : null
  const tasks = local.status === 'fulfilled' ? local.value : []
  const byCategory = (category: LocalTask['statusCategory']): LocalTask[] =>
    tasks.filter((t) => t.statusCategory === category)
  const backlog = byCategory('todo').sort(
    (a, b) => a.priority - b.priority || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
  )
  return {
    machine: machine && {
      diskFreeBytes: machine.diskFreeBytes,
      diskTotalBytes: machine.diskTotalBytes,
      availableMemoryBytes: machine.availableMemoryBytes,
      load1: machine.load1,
      cores: machine.cores
    },
    busyWorkspaces: busyWorkspaces(machine?.workspaces ?? []).map((w) => ({
      id: w.worktreeId,
      name: w.displayName,
      needsPermission: w.status === 'permission'
    })),
    activeRuns: runs?.activeRuns ?? [],
    localInProgress: byCategory('in-progress').map(localItem),
    localBlocked: byCategory('blocked').map(localItem),
    doneToday: cap(
      [
        ...(runs?.doneToday ?? []),
        ...byCategory('done')
          .filter((t) => isSameLocalDay(t.updatedAt, now))
          .map(localItem)
      ],
      DONE_LIMIT
    ),
    backlog: cap(backlog.map(localItem), BACKLOG_LIMIT)
  }
}
