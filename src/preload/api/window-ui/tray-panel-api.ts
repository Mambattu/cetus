import type { TrayPanelAction, TrayPanelSnapshot } from '../../../shared/tray/tray-panel-types'

/** Answered only for the tray panel window; other windows get null or no effect. */
export type TrayPanelApi = {
  snapshot: () => Promise<TrayPanelSnapshot | null>
  action: (action: TrayPanelAction) => Promise<void>
  resize: (height: number) => Promise<void>
}
