import './assets/main.css'

import { StrictMode, useEffect } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { TrayPanel } from './components/tray-panel/TrayPanel'
import { RecoverableRenderErrorBoundary } from './components/error-boundaries/RecoverableRenderErrorBoundary'
import { installRendererCrashDiagnostics } from './diagnostics/crash-reporting/crash-diagnostics'
import { applyWindowMaterialToDocument } from './app-shell/appearance/window-material-runtime'
import { getOrCreateRendererRoot } from './app-shell/startup/react-renderer-root'
import {
  CompanionWindowSettingsSync,
  seedCompanionWindowSettings
} from './app-shell/startup/companion-window-settings'
import { I18nProvider } from './i18n/I18nProvider'
import { useTranslate } from './i18n/use-translate'

installRendererCrashDiagnostics('tray-panel')
seedCompanionWindowSettings()
applyWindowMaterialToDocument()

function TrayPanelRoot(): React.JSX.Element {
  const t = useTranslate()
  useEffect(() => {
    document.title = t('tray.panel.label', 'Orca status')
  }, [t])
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="tray-panel.root"
      surface="tray-panel"
      title={t('tray.panel.errorTitle', 'Orca status hit an error.')}
      description={t('tray.panel.errorDescription', 'Retry, or close and reopen the panel.')}
    >
      <TooltipProvider>
        <TrayPanel />
      </TooltipProvider>
    </RecoverableRenderErrorBoundary>
  )
}

const root = document.getElementById('root')
if (!root) {
  throw new Error('Tray panel root not found.')
}
getOrCreateRendererRoot(root, import.meta.hot?.data).render(
  <StrictMode>
    <I18nProvider>
      <CompanionWindowSettingsSync />
      <TrayPanelRoot />
    </I18nProvider>
  </StrictMode>
)
