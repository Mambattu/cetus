import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const trayPanelApi = {
  snapshot: () => ipcRenderer.invoke('trayPanel:snapshot'),
  action: (action) => ipcRenderer.invoke('trayPanel:action', action),
  resize: (height) => ipcRenderer.invoke('trayPanel:resize', height)
} satisfies PreloadApi['trayPanel']
