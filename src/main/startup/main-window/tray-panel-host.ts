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

const openWorkspaceBoard = (): void => sendToTrustedUIRenderer('ui:openWorkspaceBoard', undefined)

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

function openExternal(external: string): void {
  if (/^https?:\/\//i.test(external)) {
    void shell.openExternal(external)
  } else {
    void shell.openPath(external)
  }
}

/** The main window must already be revealed: a renderer that is still mounting misses the message. */
function openTarget(request: TrayPanelOpenRequest): void {
  if ('more' in request) {
    if (request.more === 'workspaces') {
      openWorkspaceBoard()
    } else {
      openTasks({ source: request.more })
    }
    return
  }
  const target = targets.get(request.id)
  if (!target) {
    return
  }
  const { orca } = target
  if (orca.kind === 'worktree') {
    activateWorktree(orca.worktreeId)
  } else if (orca.kind === 'run') {
    openRun(orca.runId)
  } else {
    openTasks(orca.navigation)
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
      showMainWindow()
      openTarget(request)
    }
  }
}
