import { ipcMain } from 'electron'
import type { TrayPanelAction } from '../../../shared/tray/tray-panel-types'
import { safeMenuAction } from '../../tray/system-tray-menu'
import {
  closeTrayPanel,
  getTrayPanelHost,
  isTrayPanelRenderer,
  resizeTrayPanel
} from '../../window/tray-panel-window'

const ACTIONS = { open: 'onOpen', settings: 'onOpenSettings', quit: 'onQuit' } as const
const CHANNELS = ['trayPanel:snapshot', 'trayPanel:action', 'trayPanel:resize']

const isAction = (value: unknown): value is TrayPanelAction =>
  typeof value === 'string' && Object.hasOwn(ACTIONS, value)

/** Each channel answers only the tray panel window. */
export function registerTrayPanelHandlers(): void {
  for (const channel of CHANNELS) {
    ipcMain.removeHandler(channel)
  }
  ipcMain.handle('trayPanel:snapshot', (event) =>
    isTrayPanelRenderer(event.sender) ? (getTrayPanelHost()?.readPanel?.() ?? null) : null
  )
  ipcMain.handle('trayPanel:action', (event, action: unknown) => {
    const host = getTrayPanelHost()
    if (isTrayPanelRenderer(event.sender) && host && isAction(action)) {
      closeTrayPanel()
      safeMenuAction(host[ACTIONS[action]])()
    }
  })
  ipcMain.handle('trayPanel:resize', (event, height: unknown) => {
    if (isTrayPanelRenderer(event.sender) && typeof height === 'number' && height > 0) {
      resizeTrayPanel(height)
    }
  })
}
