import { app, BrowserWindow, nativeTheme, screen, type Rectangle, type WebContents } from 'electron'
import { release } from 'node:os'
import {
  formatWindowMaterialArgument,
  hostWindowMaterial
} from '../../shared/app-lifecycle/windows/window-material'
import type { SystemTrayOptions } from '../tray/system-tray'
import { safeMenuAction } from '../tray/system-tray-menu'
import { isBackgroundLaunch } from './activation/foreground-activation-policy'
import { desktopPreloadPath, desktopRendererHtmlPath } from './desktop-bundle-paths'
import { windowMaterialOptions } from './presentation/window-material-options'
import { installPrivilegedWindowNavigationPolicy } from './security/privileged-window-navigation'
import { sharedPreloadWindowArguments } from './shared-preload-window-arguments'

export type TrayPanelHost = Pick<
  SystemTrayOptions,
  'readPanel' | 'onPanelOpen' | 'onOpen' | 'onOpenSettings' | 'onQuit'
>

const WIDTH = 340
const GAP = 6
const MAX_CONTENT_HEIGHT = 2_000
// A click on the icon blurs the open panel before the click arrives; this keeps that click a close.
const REOPEN_GUARD_MS = 300

let panel: BrowserWindow | null = null
let host: TrayPanelHost | null = null
let anchor: Rectangle | null = null
// Kept across opens so the next panel starts near its last size.
let contentHeight = 420
let closedAt = 0

const clamp = (n: number, min: number, max: number): number => Math.min(Math.max(n, min), max)

function livePanel(): BrowserWindow | null {
  return panel && !panel.isDestroyed() ? panel : null
}

export function isTrayPanelRenderer(sender: WebContents): boolean {
  return livePanel()?.webContents === sender
}

export function getTrayPanelHost(): TrayPanelHost | null {
  return host
}

/** Tells an open panel to read its snapshot again. */
export function notifyTrayPanelChanged(): void {
  livePanel()?.webContents.send('trayPanel:changed')
}

/** Closed rather than hidden, so it never holds the app open and every open reads fresh theme and data. */
export function closeTrayPanel(): void {
  const window = livePanel()
  panel = null
  if (window) {
    closedAt = Date.now()
    window.destroy()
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

export function resizeTrayPanel(height: number): void {
  const window = livePanel()
  contentHeight = Math.ceil(clamp(height, 1, MAX_CONTENT_HEIGHT))
  if (window && anchor) {
    placePanel(window, anchor)
  }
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
    // A macOS panel takes key focus without activating Orca, so its other windows stay where they are.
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
  window.on('blur', closeTrayPanel)
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault()
      closeTrayPanel()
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
  if (livePanel()) {
    closeTrayPanel()
    return
  }
  if (Date.now() - closedAt < REOPEN_GUARD_MS) {
    return
  }
  const area = screen.getPrimaryDisplay().workArea
  anchor = icon ?? { x: area.x + area.width - WIDTH / 2, y: area.y - 1, width: 1, height: 1 }
  const window = createPanel()
  panel = window
  placePanel(window, anchor)
  // Automated launches build and load the panel for CDP checks but never put it on screen.
  if (!isBackgroundLaunch()) {
    window.once('ready-to-show', () => {
      if (panel === window) {
        window.show()
      }
    })
  }
}
