import { shell } from 'electron'
import type { TaskPageNavigation } from '../../../shared/tray/task-page-navigation'
import type { TrayPanelOpenRequest } from '../../../shared/tray/tray-panel-types'
import {
  buildWorktreeIdByTabId,
  worktreeIdForPaneKey
} from '../../../shared/workspace-session/workspace-session-host-records'
import { getRepoIdFromWorktreeId } from '../../../shared/worktree/id'
import { sendToTrustedUIRenderer } from '../../ipc/ui'
import { listLocalTasks } from '../../local-tasks/local-task-store'
import type { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import type { SystemTrayOptions } from '../../tray/system-tray'
import type { TrayMachineStats } from '../../tray/tray-machine-stats'
import { readTrayPanelSnapshot } from '../../tray/tray-panel-snapshot'
import type { TrayPanelTarget } from '../../tray/tray-panel-task-rows'
import { notifyTrayPanelChanged } from '../../window/tray-panel-window'
import { mainProcessState as state } from '../main-process-state'

// Only rows the panel was last shown can be opened.
let targets = new Map<string, TrayPanelTarget>()
// A click that had to open the main window waits for its renderer to pull it.
let pendingOpen: (() => void) | null = null
const PENDING_OPEN_TTL_MS = 30_000

const orchestrationDb = (): OrchestrationDb | null =>
  state.core.runtime?.getExistingOrchestrationDbForReceipts() ?? null

function activateWorktree(worktreeId: string): void {
  sendToTrustedUIRenderer('ui:activateWorktree', {
    repoId: getRepoIdFromWorktreeId(worktreeId),
    worktreeId
  })
}

const openTasks = (navigation: TaskPageNavigation): void =>
  sendToTrustedUIRenderer('ui:openTasks', navigation)

const openWorkspaceBoard = (): void =>
  sendToTrustedUIRenderer('ui:openWorkspaceBoard', { openOnly: true })

/** A Run shows in its coordinator's workspace; one whose coordinator is gone opens the board. */
function openRun(runId: string): void {
  const paneKey = orchestrationDb()?.getRun(runId)?.coordinator_pane_key
  const session = state.store?.getWorkspaceSession('local')
  const worktreeId =
    paneKey && session ? worktreeIdForPaneKey(buildWorktreeIdByTabId(session), paneKey) : undefined
  if (worktreeId) {
    activateWorktree(worktreeId)
  } else {
    openWorkspaceBoard()
  }
}

function openExternal(external: NonNullable<TrayPanelTarget['external']>): void {
  if (external.kind === 'url') {
    void shell.openExternal(external.url)
  } else {
    void shell.openPath(external.path)
  }
}

function resolveOpen(request: TrayPanelOpenRequest): (() => void) | null {
  if ('more' in request) {
    const { more } = request
    return more === 'orca' ? openWorkspaceBoard : () => openTasks({ source: more })
  }
  const orca = targets.get(request.id)?.orca
  if (orca?.kind === 'worktree') {
    return () => activateWorktree(orca.worktreeId)
  }
  if (orca?.kind === 'run') {
    return () => openRun(orca.runId)
  }
  return orca ? () => openTasks(orca.navigation) : null
}

/** Runs a pending click for the renderer of the main window that click opened. */
export function consumePendingTrayPanelOpen(webContentsId: number): void {
  const open = pendingOpen
  if (open && state.pendingTrayPanelOpen.matches(webContentsId, { consume: true })) {
    pendingOpen = null
    open()
  }
}

export function trayPanelHostOptions(
  readStats: () => Promise<TrayMachineStats>,
  showMainWindow: () => void
): Pick<SystemTrayOptions, 'readPanel' | 'onPanelOpen'> {
  return {
    readPanel: async () => {
      const store = state.store
      // Provider clients load on the first panel open, not at startup.
      const { readTrayTaskSources } = await import('./tray-panel-task-sources')
      const read = await readTrayPanelSnapshot({
        readStats,
        orchestrationDb,
        readLocalTasks: async () => (await listLocalTasks()).tasks,
        readTaskSources: () =>
          store ? readTrayTaskSources(store, notifyTrayPanelChanged) : { rows: [], failed: [] }
      })
      targets = read.targets
      return read.snapshot
    },
    onPanelOpen: (request) => {
      const external =
        'id' in request && request.external ? targets.get(request.id)?.external : null
      if (external) {
        openExternal(external)
        return
      }
      const open = resolveOpen(request)
      if (!open) {
        return
      }
      const hadWindow = Boolean(state.mainWindow && !state.mainWindow.isDestroyed())
      showMainWindow()
      const opened = state.mainWindow
      if (hadWindow) {
        open()
      } else if (opened && !opened.isDestroyed()) {
        pendingOpen = open
        state.pendingTrayPanelOpen.mark(opened.webContents.id, PENDING_OPEN_TTL_MS)
      }
    }
  }
}
