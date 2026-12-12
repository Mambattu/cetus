import { useEffect } from 'react'
import { applyStartupAppTheme, useAppThemePaint } from '../appearance/use-app-theme-paint'
import { buildAppFontFamily } from '../appearance/app-font-family'
import { applyCodeFontSmoothing } from '@/lib/editor/appearance/code-font-smoothing'
import { useAppStore } from '@/store/index'
import { useReduceVisualEffects } from '@/hooks/theme/use-reduce-visual-effects'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

function applyCompanionFonts(settings: GlobalSettings | null): void {
  document.documentElement.style.setProperty(
    '--app-font-family',
    buildAppFontFamily(settings?.appFontFamily)
  )
  applyCodeFontSmoothing(settings?.codeFontSmoothing)
}

/** Seeds a companion window's own store synchronously so it paints its theme before async hydration. */
export function seedCompanionWindowSettings(): void {
  let startupSettings: GlobalSettings | null = null
  try {
    startupSettings = window.api.settings.getSync()
  } catch {
    // Async hydration in CompanionWindowSettingsSync remains available if the startup read fails.
  }
  if (startupSettings) {
    useAppStore.setState({ settings: startupSettings })
  }
  applyStartupAppTheme(startupSettings)
  applyCompanionFonts(startupSettings)
}

/** Keeps a companion window's settings, keybindings, theme and fonts in step with the main window. */
export function CompanionWindowSettingsSync(): null {
  const settings = useAppStore((state) => state.settings)
  useReduceVisualEffects(settings?.reduceVisualEffects)
  useAppThemePaint()

  useEffect(() => {
    let disposed = false
    // Shortcut overrides live in a separate keybinding file; main broadcasts edits to every window.
    const offKeybindingsChanged = window.api.keybindings?.onChanged((snapshot) =>
      useAppStore.getState().setKeybindingSnapshot(snapshot)
    )
    void useAppStore.getState().fetchKeybindings()
    const setSettings = (next: GlobalSettings): void => {
      if (!disposed) {
        useAppStore.setState({ settings: next })
      }
    }
    const offChanged = window.api.settings.onChanged((updates) => {
      const current = useAppStore.getState().settings
      if (current) {
        setSettings({ ...current, ...updates })
      }
    })
    void window.api.settings
      .get()
      .then(setSettings)
      .catch(() => undefined)
    return () => {
      disposed = true
      offChanged()
      offKeybindingsChanged?.()
    }
  }, [])

  useEffect(() => {
    applyCompanionFonts(settings)
  }, [settings])

  return null
}
