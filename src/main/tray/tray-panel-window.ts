import { app, BrowserWindow, ipcMain, nativeTheme, screen, type Rectangle } from 'electron'
import { release } from 'node:os'
import {
  formatWindowMaterialArgument,
  hostWindowMaterial
} from '../../shared/app-lifecycle/windows/window-material'
import type { SystemTrayOptions } from './system-tray'
import { safeMenuAction } from './system-tray-menu'
import { isBackgroundLaunch } from '../window/activation/foreground-activation-policy'
import { desktopPreloadPath, desktopRendererHtmlPath } from '../window/desktop-bundle-paths'
import { windowMaterialOptions } from '../window/presentation/window-material-options'
import { installPrivilegedWindowNavigationPolicy } from '../window/security/privileged-window-navigation'
import { sharedPreloadWindowArguments } from '../window/shared-preload-window-arguments'

type TrayPanelHost = Pick<SystemTrayOptions, 'readPanel' | 'onOpen' | 'onOpenSettings' | 'onQuit'>

const WIDTH = 340
const GAP = 6
const MAX_CONTENT_HEIGHT = 2_000
// A click on the icon blurs the open panel before the click arrives; this keeps that click a close.
const REOPEN_GUARD_MS = 300

let panel: BrowserWindow | null = null
let host: TrayPanelHost | null = null
let anchor: Rectangle | null = null
let contentHeight = 420
let hiddenAt = 0
let handlersRegistered = false

const clamp = (n: number, min: number, max: number): number => Math.min(Math.max(n, min), max)

function livePanel(): BrowserWindow | null {
  return panel && !panel.isDestroyed() ? panel : null
}

function hidePanel(): void {
  const window = livePanel()
  if (window?.isVisible()) {
    window.hide()
    hiddenAt = Date.now()
  }
}

// Under a top menu bar, above a bottom taskbar, on the display the icon is on.
function placePanel(window: BrowserWindow, icon: Rectangle): void {
  const area = screen.getDisplayMatching(icon).workArea
  const height = Math.min(contentHeight, area.height - 2 * GAP)
  const below = icon.y + icon.height / 2 < area.y + area.height / 2
  const y = below
    ? Math.max(area.y, icon.y + icon.height) + GAP
    : Math.min(area.y + area.height, icon.y) - height - GAP
  window.setBounds({
    x: Math.round(
      clamp(icon.x + icon.width / 2 - WIDTH / 2, area.x + GAP, area.x + area.width - WIDTH - GAP)
    ),
    y: Math.round(clamp(y, area.y, area.y + area.height - height)),
    width: WIDTH,
    height
  })
}

function registerHandlers(): void {
  if (handlersRegistered) {
    return
  }
  handlersRegistered = true
  const fromPanel = (sender: Electron.WebContents): boolean => livePanel()?.webContents === sender
  ipcMain.handle('trayPanel:snapshot', (event) =>
    fromPanel(event.sender) ? (host?.readPanel?.() ?? null) : null
  )
  ipcMain.handle('trayPanel:action', (event, action: unknown) => {
    const run =
      action === 'open'
        ? host?.onOpen
        : action === 'settings'
          ? host?.onOpenSettings
          : action === 'quit'
            ? host?.onQuit
            : undefined
    if (fromPanel(event.sender) && run) {
      hidePanel()
      safeMenuAction(run)()
    }
  })
  ipcMain.handle('trayPanel:resize', (event, height: unknown) => {
    const window = livePanel()
    if (window && fromPanel(event.sender) && typeof height === 'number' && height > 0) {
      contentHeight = Math.ceil(Math.min(height, MAX_CONTENT_HEIGHT))
      if (anchor) {
        placePanel(window, anchor)
      }
    }
  })
}

function createPanel(): BrowserWindow {
  const material = nativeTheme.prefersReducedTransparency
    ? 'off'
    : hostWindowMaterial('blur', { platform: process.platform, osRelease: release() })
  const window = new BrowserWindow({
    width: WIDTH,
    height: contentHeight,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // NSPanel floats over full-screen apps and takes key focus without raising Orca's other windows.
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    ...windowMaterialOptions(
      material,
      process.platform,
      nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff'
    ),
    ...(process.platform === 'darwin' && material === 'blur' ? { vibrancy: 'popover' } : {}),
    webPreferences: {
      preload: desktopPreloadPath(),
      sandbox: true,
      // Chromium shares zoom by origin; its own session keeps the main window's zoom out.
      partition: 'orca-tray-panel',
      webviewTag: false,
      additionalArguments: [
        ...sharedPreloadWindowArguments(),
        ...(material === 'off' ? [] : [formatWindowMaterialArgument(material)])
      ]
    }
  })
  installPrivilegedWindowNavigationPolicy(window.webContents)
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false)
  )
  window.webContents.session.setPermissionCheckHandler(() => false)
  window.on('blur', hidePanel)
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      hidePanel()
    }
  })
  window.on('closed', () => {
    if (panel === window) {
      panel = null
    }
  })
  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/tray-panel.html`)
  } else {
    void window.loadFile(desktopRendererHtmlPath('tray-panel.html'))
  }
  return window
}

/** Opens the panel under the icon, or closes it when open; `icon` null anchors at the primary display's corner. */
export function toggleTrayPanel(icon: Rectangle | null, next: TrayPanelHost | null): void {
  if (next?.readPanel) {
    // Tray and helper listeners have no guard; a failed window must not throw into main.
    safeMenuAction(() => togglePanel(icon, next))()
  }
}

function togglePanel(icon: Rectangle | null, next: TrayPanelHost): void {
  host = next
  registerHandlers()
  if (livePanel()?.isVisible()) {
    hidePanel()
    return
  }
  if (Date.now() - hiddenAt < REOPEN_GUARD_MS) {
    return
  }
  const area = screen.getPrimaryDisplay().workArea
  anchor = icon ?? { x: area.x + area.width - WIDTH / 2, y: area.y - 1, width: 1, height: 1 }
  const existing = livePanel()
  const window = existing ?? createPanel()
  panel = window
  placePanel(window, anchor)
  // Automated launches build and load the panel for CDP checks but never put it on screen.
  if (isBackgroundLaunch()) {
    return
  }
  if (existing) {
    window.show()
  } else {
    window.once('ready-to-show', () => window.show())
  }
}

export function destroyTrayPanel(): void {
  livePanel()?.destroy()
  panel = null
}
