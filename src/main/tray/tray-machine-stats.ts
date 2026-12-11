import { statfs } from 'node:fs/promises'
import { cpus, freemem, homedir, loadavg, totalmem } from 'node:os'
import type { RuntimeWorktreeStatus } from '../../shared/worktree/catalog/runtime-worktree-contracts'
import { translateMain } from '../i18n/main-i18n'
import type { TrayMenuItem } from './mac-menu-bar-tray'

export type TrayWorkspace = {
  displayName: string
  status: RuntimeWorktreeStatus
}

export type TrayMachineStats = {
  diskFreeBytes: number
  diskTotalBytes: number
  load1: number
  cores: number
  memFreeBytes: number
  memTotalBytes: number
  workspaces: TrayWorkspace[]
}

// The macOS helper rejects menus over 16 items; the base menu takes up to 9 of them.
const MAX_WORKSPACE_ROWS = 3
const BUSY: ReadonlySet<RuntimeWorktreeStatus> = new Set(['working', 'permission'])

const gb = (bytes: number): number => Math.round(bytes / 1e9)

export async function readTrayMachineStats(
  listWorkspaces: () => Promise<TrayWorkspace[]>
): Promise<TrayMachineStats> {
  // The home volume, so APFS reports the data volume's free space rather than the sealed system one.
  const [disk, workspaces] = await Promise.all([
    statfs(homedir()),
    listWorkspaces().catch(() => [])
  ])
  return {
    diskFreeBytes: disk.bavail * disk.bsize,
    diskTotalBytes: disk.blocks * disk.bsize,
    load1: loadavg()[0] ?? 0,
    cores: cpus().length,
    memFreeBytes: freemem(),
    memTotalBytes: totalmem(),
    workspaces
  }
}

const REFRESH_MS = 60_000

/** Reads now and then every minute; returns the stop function. */
export function watchTrayMachineStats(
  read: () => Promise<TrayMachineStats>,
  onStats: (stats: TrayMachineStats) => void
): () => void {
  const refresh = (): void => {
    read().then(onStats, (error) => console.warn('[system-tray] machine stats unavailable', error))
  }
  refresh()
  const timer = setInterval(refresh, REFRESH_MS)
  timer.unref?.()
  return () => clearInterval(timer)
}

export function trayMachineStatsTitle(stats: TrayMachineStats): string {
  return `${gb(stats.diskFreeBytes)}G`
}

export function trayMachineStatsMenu(stats: TrayMachineStats): TrayMenuItem[] {
  const busy = stats.workspaces.filter((w) => BUSY.has(w.status))
  const shown = busy.length > MAX_WORKSPACE_ROWS ? busy.slice(0, MAX_WORKSPACE_ROWS - 1) : busy
  const rows: TrayMenuItem[] = shown.map((w) => ({
    label: `${w.status === 'permission' ? '◐' : '●'} ${w.displayName}`,
    enabled: false
  }))
  if (shown.length < busy.length) {
    rows.push({
      label: translateMain('tray.stats.moreWorkspaces', '+{{count}} more', {
        count: busy.length - shown.length
      }),
      enabled: false
    })
  }
  return [
    {
      label: translateMain('tray.stats.disk', 'Disk: {{free}} GB free of {{total}} GB', {
        free: gb(stats.diskFreeBytes),
        total: gb(stats.diskTotalBytes)
      }),
      enabled: false
    },
    {
      label: translateMain(
        'tray.stats.machine',
        'Load {{load}} on {{cores}} cores · {{mem}} GB memory free',
        {
          load: stats.load1.toFixed(1),
          cores: stats.cores,
          mem: gb(stats.memFreeBytes)
        }
      ),
      enabled: false
    },
    {
      label: translateMain('tray.stats.activeWorkspaces', 'Active workspaces: {{count}}', {
        count: busy.length
      }),
      enabled: false
    },
    ...rows,
    { type: 'separator' }
  ]
}
