import type { TaskPageNavigation } from '../../../shared/tray/task-page-navigation'
import type {
  TrayPanelAction,
  TrayPanelOpenRequest,
  TrayPanelSnapshot
} from '../../../shared/tray/tray-panel-types'
import type { OpenOnlyOptions } from '../../../shared/ui-chrome/ui-chrome-types'

/** Answered only for the tray panel window; other windows get null or no effect. */
export type TrayPanelApi = {
  snapshot: () => Promise<TrayPanelSnapshot | null>
  action: (action: TrayPanelAction) => Promise<void>
  open: (request: TrayPanelOpenRequest) => Promise<void>
  resize: (height: number) => Promise<void>
  /** Fires when main has fresher rows than the last snapshot. */
  onChanged: (callback: () => void) => () => void
}

/** Main window side: where a panel click opens. */
export type TrayPanelUiApi = {
  onOpenTasks: (callback: (navigation?: TaskPageNavigation) => void) => () => void
  onOpenWorkspaceBoard: (callback: (options?: OpenOnlyOptions) => void) => () => void
  /** Replays a panel click that had to open this window. */
  consumePendingTrayPanelOpen: () => Promise<void>
}
