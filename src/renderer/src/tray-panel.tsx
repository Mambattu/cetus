import './assets/main.css'

import { StrictMode, useEffect } from 'react'
import { TrayPanel } from './components/tray-panel/TrayPanel'
import { applyStartupAppTheme, useAppThemePaint } from './app-shell/appearance/use-app-theme-paint'
import { buildAppFontFamily } from './app-shell/appearance/app-font-family'
import { applyWindowMaterialToDocument } from './app-shell/appearance/window-material-runtime'
import { getOrCreateRendererRoot } from './app-shell/startup/react-renderer-root'
import { I18nProvider } from './i18n/I18nProvider'
import { useAppStore } from './store/index'
import { useReduceVisualEffects } from './hooks/theme/use-reduce-visual-effects'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'

let startupSettings: GlobalSettings | null = null
try {
  startupSettings = window.api.settings.getSync()
} catch {
  // The async read in TrayPanelSettingsSync still hydrates the theme.
}
if (startupSettings) {
  useAppStore.setState({ settings: startupSettings })
}
applyStartupAppTheme(startupSettings)
applyWindowMaterialToDocument()

function TrayPanelSettingsSync(): null {
  const settings = useAppStore((state) => state.settings)
  useReduceVisualEffects(settings?.reduceVisualEffects)
  useAppThemePaint()

  useEffect(() => {
    const offChanged = window.api.settings.onChanged((updates) => {
      const current = useAppStore.getState().settings
      if (current) {
        useAppStore.setState({ settings: { ...current, ...updates } })
      }
    })
    void window.api.settings
      .get()
      .then((next) => useAppStore.setState({ settings: next }))
      .catch(() => undefined)
    return offChanged
  }, [])

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--app-font-family',
      buildAppFontFamily(settings?.appFontFamily)
    )
  }, [settings?.appFontFamily])

  return null
}

const root = document.getElementById('root')
if (!root) {
  throw new Error('Tray panel root not found.')
}
getOrCreateRendererRoot(root, import.meta.hot?.data).render(
  <StrictMode>
    <I18nProvider>
      <TrayPanelSettingsSync />
      <TrayPanel />
    </I18nProvider>
  </StrictMode>
)
