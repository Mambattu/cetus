import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const trayPanelApi = {
  snapshot: () => ipcRenderer.invoke('trayPanel:snapshot'),
  action: (action) => ipcRenderer.invoke('trayPanel:action', action),
  open: (request) => ipcRenderer.invoke('trayPanel:open', request),
  resize: (height) => ipcRenderer.invoke('trayPanel:resize', height),
  onChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('trayPanel:changed', listener)
    return () => ipcRenderer.removeListener('trayPanel:changed', listener)
  }
} satisfies PreloadApi['trayPanel']
