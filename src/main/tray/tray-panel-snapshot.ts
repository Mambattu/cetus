import type { LocalTask } from '../../shared/local-tasks/local-task-types'
import type {
  TrayPanelItem,
  TrayPanelList,
  TrayPanelMoreTarget,
  TrayPanelRun,
  TrayPanelSnapshot,
  TrayPanelWorkspace
} from '../../shared/tray/tray-panel-types'
import type { TaskProvider } from '../../shared/work-items/task-providers'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { toSqliteUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { busyWorkspaces, type TrayMachineStats, type TrayWorkspace } from './tray-machine-stats'
import {
  isSameLocalDay,
  localTaskRow,
  type TrayPanelTarget,
  type TrayTaskRow
} from './tray-panel-task-rows'

// Runs created within the window count as active while they have open tasks; older ones are abandoned.
const ACTIVE_RUN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const RUN_PAGE = 50
// Bounds the main-thread scan on a machine that starts many Runs a week.
const RUN_SCAN_LIMIT = 500
const SECTION_LIMIT = 5
const DONE_LIMIT = 8
// Bounds the "N more" count for busy days; specs are never read.
const DONE_QUERY_LIMIT = 100

type Entry<T extends TrayPanelItem = TrayPanelItem> = { item: T; target: TrayPanelTarget }

type OrchestrationActivity = { activeRuns: Entry<TrayPanelRun>[]; doneToday: Entry[] }

export type TrayPanelSources = {
  readStats: () => Promise<TrayMachineStats>
  /** Null when no orchestration database exists yet; reading never creates one. */
  orchestrationDb: () => OrchestrationDb | null
  readLocalTasks: () => Promise<LocalTask[]>
  /** Cached rows from the connected remote Tasks sources; never waits on the network. */
  readTaskSources: () => { rows: TrayTaskRow[]; failed: TaskProvider[] }
}

export type TrayPanelRead = {
  snapshot: TrayPanelSnapshot
  /** Where each listed item opens, by item id. */
  targets: Map<string, TrayPanelTarget>
}

function cap<T extends TrayPanelItem>(
  entries: Entry<T>[],
  targets: Map<string, TrayPanelTarget>,
  limit = SECTION_LIMIT
): TrayPanelList<T> {
  const counts = new Map<TrayPanelMoreTarget, number>()
  for (const { item } of entries.slice(limit)) {
    counts.set(item.source, (counts.get(item.source) ?? 0) + 1)
  }
  const shown = entries.slice(0, limit)
  for (const { item, target } of shown) {
    targets.set(item.id, target)
  }
  return {
    items: shown.map((entry) => entry.item),
    more: [...counts].map(([target, count]) => ({ target, count }))
  }
}

const runTarget = (runId: string): TrayPanelTarget => ({
  orca: { kind: 'run', runId },
  external: null
})

/** Newest first, stopping at the first page that reaches past the age window or the scan limit. */
function listRecentRuns(
  db: OrchestrationDb,
  oldest: number
): ReturnType<OrchestrationDb['listRuns']>['runs'] {
  const recent: ReturnType<OrchestrationDb['listRuns']>['runs'] = []
  let cursor: string | undefined
  do {
    const page = db.listRuns({ limit: RUN_PAGE, cursor })
    const inWindow = page.runs.filter((run) => Date.parse(run.created_at) >= oldest)
    recent.push(...inWindow)
    cursor = inWindow.length === page.runs.length ? (page.nextCursor ?? undefined) : undefined
  } while (cursor && recent.length < RUN_SCAN_LIMIT)
  return recent
}

export function readOrchestrationActivity(
  db: OrchestrationDb | null,
  now: Date
): OrchestrationActivity {
  if (!db) {
    return { activeRuns: [], doneToday: [] }
  }
  const recent = listRecentRuns(db, now.getTime() - ACTIVE_RUN_MAX_AGE_MS)
  const runs = new Map(recent.map((run) => [run.id, run]))
  const order = new Map(recent.map((run, index) => [run.id, index]))
  const activeRuns = db
    .countRunTaskProgress([...runs.keys()])
    .filter((progress) => progress.active > 0)
    .sort((a, b) => (order.get(a.runId) ?? 0) - (order.get(b.runId) ?? 0))
    .map((progress) => ({
      item: {
        id: `run:${progress.runId}`,
        title: runs.get(progress.runId)?.objective ?? progress.runId,
        detail: null,
        source: 'orca' as const,
        hasExternal: false,
        done: progress.completed,
        total: progress.total
      },
      target: runTarget(progress.runId)
    }))
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  // ISO and SQLite spellings share the date prefix, so the bound over-selects and the day check trims.
  const doneToday = db
    .listTasksCompletedSince(toSqliteUtcTimestamp(dayStart.getTime()), DONE_QUERY_LIMIT)
    .filter((task) => isSameLocalDay(task.completedAt, now))
    .map((task) => ({
      item: {
        id: `task:${task.id}`,
        title: task.title ?? task.id,
        detail: runs.get(task.runId)?.objective ?? null,
        source: 'orca' as const,
        hasExternal: false
      },
      target: runTarget(task.runId)
    }))
  return { activeRuns, doneToday }
}

const newestFirst = (a: TrayTaskRow, b: TrayTaskRow): number =>
  (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')

// Unranked rows sort after the lowest rank.
const rank = (row: TrayTaskRow): number => row.item.priority ?? 6

const workspaceEntry = (w: TrayWorkspace): Entry<TrayPanelWorkspace> => ({
  item: {
    id: `workspace:${w.worktreeId}`,
    title: w.displayName,
    detail: null,
    source: 'orca',
    hasExternal: false,
    needsPermission: w.status === 'permission'
  },
  target: { orca: { kind: 'worktree', worktreeId: w.worktreeId }, external: null }
})

/** Sources are read in parallel; one that fails leaves only its own sections empty. */
export async function readTrayPanelSnapshot(
  sources: TrayPanelSources,
  now = new Date()
): Promise<TrayPanelRead> {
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
  const remote = sources.readTaskSources()
  const rows = [
    ...(local.status === 'fulfilled' ? local.value : [])
      .map((task) => localTaskRow(task, now))
      .filter((row): row is TrayTaskRow => row !== null),
    ...remote.rows
  ]
  const inBucket = (bucket: TrayTaskRow['bucket']): TrayTaskRow[] =>
    rows.filter((row) => row.bucket === bucket).sort(newestFirst)
  const targets = new Map<string, TrayPanelTarget>()
  return {
    snapshot: {
      machine,
      busyWorkspaces: cap(busyWorkspaces(workspaces).map(workspaceEntry), targets),
      activeRuns: cap(runs?.activeRuns ?? [], targets),
      activeTasks: cap([...inBucket('blocked'), ...inBucket('active')], targets),
      doneToday: cap([...(runs?.doneToday ?? []), ...inBucket('done')], targets, DONE_LIMIT),
      backlog: cap(
        inBucket('todo').sort((a, b) => rank(a) - rank(b)),
        targets
      ),
      failedSources: remote.failed
    },
    targets
  }
}
