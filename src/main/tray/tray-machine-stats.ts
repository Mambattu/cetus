import { statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import type { RuntimeWorktreeStatus } from '../../shared/worktree/catalog/runtime-worktree-contracts'
import { translateMain } from '../i18n/main-i18n'
import { collectHostMemory } from '../memory/host-memory'
import type { TrayMenuItem } from './mac-menu-bar-tray'

export type TrayWorkspace = {
  worktreeId: string
  displayName: string
  status: RuntimeWorktreeStatus
}

export type TrayMachineStats = {
  diskFreeBytes: number
  diskTotalBytes: number
  availableMemoryBytes: number
  /** Null on Windows, whose load average is always zero. */
  load1: number | null
  cores: number
  workspaces: TrayWorkspace[]
}

const REFRESH_MS = 60_000
const NAME_MAX_CHARS = 40
const BUSY: ReadonlySet<RuntimeWorktreeStatus> = new Set(['working', 'permission'])

const gb = (bytes: number): number => Math.round(bytes / 1e9)

export async function readTrayMachineStats(
  listWorkspaces: () => Promise<TrayWorkspace[]>
): Promise<TrayMachineStats> {
  // The home volume, so APFS reports the data volume's free space rather than the sealed system one.
  const [disk, memory, workspaces] = await Promise.all([
    statfs(homedir()),
    collectHostMemory(),
    listWorkspaces().catch(() => [])
  ])
  return {
    diskFreeBytes: disk.bavail * disk.bsize,
    diskTotalBytes: disk.blocks * disk.bsize,
    availableMemoryBytes: memory.availableMemory,
    load1: process.platform === 'win32' ? null : memory.loadAverage1m,
    cores: memory.cpuCoreCount,
    workspaces
  }
}

/** Reads now and then every REFRESH_MS, skipping a tick while a read is in flight; returns the stop function. */
export function watchTrayMachineStats(
  read: () => Promise<TrayMachineStats>,
  onStats: (stats: TrayMachineStats) => void
): () => void {
  let stopped = false
  let reading = false
  const refresh = (): void => {
    if (reading) {
      return
    }
    reading = true
    read()
      .then(
        (stats) => {
          if (!stopped) {
            onStats(stats)
          }
        },
        (error) => console.warn('[system-tray] machine stats unavailable', error)
      )
      .finally(() => {
        reading = false
      })
  }
  refresh()
  const timer = setInterval(refresh, REFRESH_MS)
  timer.unref?.()
  return () => {
    stopped = true
    clearInterval(timer)
  }
}

export function trayMachineStatsTitle(stats: TrayMachineStats): string {
  return translateMain('tray.stats.title', '{{free}} GB', { free: gb(stats.diskFreeBytes) })
}

/** Equal keys render the same menu and title. */
export function trayMachineStatsKey(stats: TrayMachineStats): string {
  return JSON.stringify([
    trayMachineStatsTitle(stats),
    trayMachineStatsMenu(stats, Number.MAX_SAFE_INTEGER).map((item) => item.label)
  ])
}

function workspaceLabel(w: TrayWorkspace): string {
  const name =
    w.displayName.length > NAME_MAX_CHARS
      ? `${w.displayName.slice(0, NAME_MAX_CHARS - 1)}…`
      : w.displayName
  return w.status === 'permission'
    ? translateMain('tray.stats.needsPermission', '◐ {{name}} (needs permission)', { name })
    : `● ${name}`
}

/** Rows waiting on the user first; the stable sort keeps worktree.ps order within each group. */
export function busyWorkspaces(workspaces: TrayWorkspace[]): TrayWorkspace[] {
  return workspaces
    .filter((w) => BUSY.has(w.status))
    .sort((a, b) => Number(b.status === 'permission') - Number(a.status === 'permission'))
}

/** Fits within `room` menu items; returns none when even the summary does not fit. */
export function trayMachineStatsMenu(stats: TrayMachineStats, room: number): TrayMenuItem[] {
  const memory = translateMain('tray.stats.memory', 'Memory: {{mem}} GB available', {
    mem: gb(stats.availableMemoryBytes)
  })
  const summary: TrayMenuItem[] = [
    {
      label: translateMain('tray.stats.disk', 'Disk: {{free}} GB free of {{total}} GB', {
        free: gb(stats.diskFreeBytes),
        total: gb(stats.diskTotalBytes)
      }),
      enabled: false
    },
    {
      label:
        stats.load1 === null
          ? memory
          : translateMain(
              'tray.stats.memoryAndLoad',
              '{{memory}} · CPU load: {{load}} on {{cores}} cores',
              {
                memory,
                load: stats.load1.toFixed(1),
                cores: stats.cores
              }
            ),
      enabled: false
    }
  ]
  const busy = busyWorkspaces(stats.workspaces)
  if (busy.length > 0) {
    summary.push({
      label: translateMain('tray.stats.busyWorkspaces', 'Busy workspaces: {{count}}', {
        count: busy.length
      }),
      enabled: false
    })
  }
  const rowRoom = room - summary.length - 1
  if (rowRoom < 0) {
    return []
  }
  const shown = busy.length > rowRoom ? busy.slice(0, Math.max(0, rowRoom - 1)) : busy
  const rows: TrayMenuItem[] = shown.map((w) => ({ label: workspaceLabel(w), enabled: false }))
  if (shown.length < busy.length && rowRoom > 0) {
    rows.push({
      label: translateMain('tray.stats.moreWorkspaces', '+{{count}} more', {
        count: busy.length - shown.length
      }),
      enabled: false
    })
  }
  return [...summary, ...rows, { type: 'separator' }]
}
