import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Cpu, HardDrive, MemoryStick, Power, Settings, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { TrayPanelAction, TrayPanelSnapshot } from '../../../../shared/tray/tray-panel-types'
import { getSourceOptions } from '@/components/task-page/task-page-localized-options'
import { ActiveNow, ItemList, Note } from './TrayPanelLists'

const REFRESH_MS = 15_000
const gb = (bytes: number): number => Math.round(bytes / 1e9)
const run = (action: TrayPanelAction): void => void window.api.trayPanel.action(action)

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; snapshot: TrayPanelSnapshot }

function Module({
  title,
  label,
  children
}: {
  title?: string
  label?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <section aria-label={label} className="rounded-xl bg-card/70 p-3">
      {title ? (
        <h2 className="mb-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  )
}

function StatRow({
  icon: Icon,
  label,
  value,
  title
}: {
  icon: LucideIcon
  label: string
  value: string
  title?: string
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 text-[13px]" title={title}>
      <Icon className="size-3.5 text-muted-foreground" />
      <span className="flex-1">{label}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{value}</span>
    </div>
  )
}

function Machine({ machine }: { machine: TrayPanelSnapshot['machine'] }): React.JSX.Element {
  const t = useTranslate()
  if (!machine) {
    return <Note>{t('tray.panel.machineUnavailable', 'Machine stats unavailable')}</Note>
  }
  const used = machine.diskTotalBytes
    ? 100 - (machine.diskFreeBytes / machine.diskTotalBytes) * 100
    : 0
  return (
    <div className="flex flex-col gap-2">
      <StatRow
        icon={HardDrive}
        label={t('tray.panel.disk', 'Disk')}
        value={t('tray.panel.diskFree', '{{free}} GB free of {{total}} GB', {
          free: gb(machine.diskFreeBytes),
          total: gb(machine.diskTotalBytes)
        })}
      />
      {/* A quiet bar: primary is reserved for the panel's one action. */}
      <div className="[--primary:var(--muted-foreground)]">
        <Progress value={used} className="h-1" aria-label={t('tray.panel.diskUsed', 'Disk used')} />
      </div>
      <StatRow
        icon={MemoryStick}
        label={t('tray.panel.memory', 'Memory')}
        value={t('tray.panel.memoryAvailable', '{{mem}} GB available', {
          mem: gb(machine.availableMemoryBytes)
        })}
      />
      {machine.load1 === null ? null : (
        <StatRow
          icon={Cpu}
          label={t('tray.panel.cpu', 'CPU')}
          value={t('tray.panel.cpuPercent', '{{percent}}% busy', {
            percent: Math.min(100, Math.round((machine.load1 / Math.max(1, machine.cores)) * 100))
          })}
          title={t('tray.panel.cpuLoad', 'Load {{load}} on {{count}} cores', {
            load: machine.load1.toFixed(1),
            count: machine.cores,
            defaultValue_one: 'Load {{load}} on {{count}} core'
          })}
        />
      )}
    </div>
  )
}

function Footer(): React.JSX.Element {
  const t = useTranslate()
  const actions: { action: TrayPanelAction; label: string; icon?: LucideIcon }[] = [
    { action: 'open', label: t('tray.openOrca', 'Open Orca') },
    { action: 'settings', label: t('menu.settings', 'Settings'), icon: Settings },
    { action: 'quit', label: t('tray.quit', 'Quit'), icon: Power }
  ]
  return (
    <div className="flex items-center gap-1">
      {actions.map(({ action, label, icon: Icon }) =>
        Icon ? (
          <Tooltip key={action}>
            <TooltipTrigger asChild>
              <Button
                variant="ghost-muted"
                size="icon-toolbar"
                aria-label={label}
                onClick={() => run(action)}
              >
                <Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {label}
            </TooltipContent>
          </Tooltip>
        ) : (
          // The panel's one affirmative action takes focus when it opens.
          <Button
            key={action}
            size="toolbar"
            className="flex-1"
            autoFocus
            onClick={() => run(action)}
          >
            {label}
          </Button>
        )
      )}
    </div>
  )
}

export function TrayPanel(): React.JSX.Element {
  const t = useTranslate()
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const content = useRef<HTMLDivElement>(null)

  // Runs at once on mount (the window is recreated per open), then while visible and when main has fresher rows.
  useEffect(() => {
    const read = (): void => {
      window.api.trayPanel
        .snapshot()
        .then((snapshot) => setLoad(snapshot ? { status: 'ready', snapshot } : { status: 'error' }))
        .catch(() => setLoad({ status: 'error' }))
    }
    const stopInterval = installWindowVisibilityInterval({ run: read, intervalMs: REFRESH_MS })
    const stopChanged = window.api.trayPanel.onChanged(read)
    return () => {
      stopInterval()
      stopChanged()
    }
  }, [])

  useEffect(() => {
    const element = content.current
    if (!element) {
      return
    }
    // The window is sized to its content, so the panel grows and shrinks with its sections.
    const observer = new ResizeObserver(() => {
      void window.api.trayPanel.resize(element.offsetHeight).catch(() => undefined)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const snapshot = load.status === 'ready' ? load.snapshot : null
  return (
    <div
      role="dialog"
      aria-label={t('tray.panel.label', 'Orca status')}
      className="scrollbar-sleek h-full overflow-y-auto select-none"
    >
      <div ref={content} className="flex flex-col gap-2 p-2 text-foreground">
        {snapshot ? (
          <>
            <Module label={t('tray.panel.machine', 'This machine')}>
              <Machine machine={snapshot.machine} />
            </Module>
            <Module title={t('tray.panel.activeNow', 'Active now')}>
              <ActiveNow snapshot={snapshot} />
            </Module>
            <Module title={t('tray.panel.doneToday', 'Done today')}>
              <ItemList
                list={snapshot.doneToday}
                done
                empty={t('tray.panel.doneTodayEmpty', 'Nothing finished yet today')}
              />
            </Module>
            <Module title={t('tray.panel.backlog', 'Backlog')}>
              <ItemList
                list={snapshot.backlog}
                empty={t('tray.panel.backlogEmpty', 'No tasks waiting')}
              />
            </Module>
            {snapshot.failedSources.length > 0 ? (
              <div className="px-3">
                <Note>
                  {t('tray.panel.sourcesFailed', 'Could not refresh {{sources}}', {
                    sources: snapshot.failedSources
                      .map(
                        (id) => getSourceOptions().find((option) => option.id === id)?.label ?? id
                      )
                      .join(', ')
                  })}
                </Note>
              </div>
            ) : null}
          </>
        ) : (
          <Module>
            {load.status === 'error' ? (
              <Note alert>{t('tray.panel.loadFailed', 'Could not load Orca status')}</Note>
            ) : (
              <Note>{t('tray.panel.loading', 'Loading…')}</Note>
            )}
          </Module>
        )}
        <Footer />
      </div>
    </div>
  )
}
