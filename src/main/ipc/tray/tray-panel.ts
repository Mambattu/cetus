import { ipcMain } from 'electron'
import type { TrayPanelAction, TrayPanelOpenRequest } from '../../../shared/tray/tray-panel-types'
import { isTaskProvider } from '../../../shared/work-items/task-providers'
import { safeMenuAction } from '../../tray/system-tray-menu'
import {
  closeTrayPanel,
  getTrayPanelHost,
  isTrayPanelRenderer,
  resizeTrayPanel
} from '../../window/tray-panel-window'

const ACTIONS = { open: 'onOpen', settings: 'onOpenSettings', quit: 'onQuit' } as const
const CHANNELS = ['trayPanel:snapshot', 'trayPanel:action', 'trayPanel:open', 'trayPanel:resize']

const isAction = (value: unknown): value is TrayPanelAction =>
  typeof value === 'string' && Object.hasOwn(ACTIONS, value)

function readOpenRequest(value: unknown): TrayPanelOpenRequest | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  if ('more' in value) {
    const more = value.more
    return more === 'workspaces' || isTaskProvider(more) ? { more } : null
  }
  return 'id' in value && typeof value.id === 'string'
    ? { id: value.id, external: 'external' in value && value.external === true }
    : null
}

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
  ipcMain.handle('trayPanel:open', (event, value: unknown) => {
    const host = getTrayPanelHost()
    const request = readOpenRequest(value)
    if (isTrayPanelRenderer(event.sender) && host?.onPanelOpen && request) {
      closeTrayPanel()
      const open = host.onPanelOpen
      safeMenuAction(() => open(request))()
    }
  })
  ipcMain.handle('trayPanel:resize', (event, height: unknown) => {
    if (isTrayPanelRenderer(event.sender) && typeof height === 'number' && height > 0) {
      resizeTrayPanel(height)
    }
  })
}
