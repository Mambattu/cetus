import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Cpu,
  Hand,
  HardDrive,
  MemoryStick,
  Power,
  Settings,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type {
  TrayPanelAction,
  TrayPanelList,
  TrayPanelSnapshot
} from '../../../../shared/tray/tray-panel-types'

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

function Row({
  icon,
  title,
  detail,
  trailing
}: {
  icon: ReactNode
  title: string
  detail?: string | null
  trailing?: string
}): React.JSX.Element {
  return (
    <li className="flex min-w-0 items-start gap-2 py-1 text-[13px]">
      <span className="flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5">
        {icon}
      </span>
      <span className="min-w-0 flex-1 leading-5">
        <span className="block truncate" title={title}>
          {title}
        </span>
        {detail ? (
          <span className="block truncate text-xs text-muted-foreground" title={detail}>
            {detail}
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
          {trailing}
        </span>
      ) : null}
    </li>
  )
}

function Note({ children, alert }: { children: string; alert?: boolean }): React.JSX.Element {
  return (
    <p role={alert ? 'alert' : undefined} className="py-1 text-[13px] text-muted-foreground">
      {children}
    </p>
  )
}

/** The panel lists only the top of each section; the rest lives in Orca. */
function More({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  return count > 0 ? (
    <Button variant="ghost-muted" size="inlineText" onClick={() => run('open')}>
      {t('tray.panel.more', '{{count}} more in Orca', { count })}
    </Button>
  ) : null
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

function ActiveNow({ snapshot }: { snapshot: TrayPanelSnapshot }): React.JSX.Element {
  const t = useTranslate()
  const { busyWorkspaces, activeRuns, localInProgress, localBlocked } = snapshot
  const lists = [activeRuns, localInProgress, localBlocked]
  if (busyWorkspaces.length + lists.reduce((sum, list) => sum + list.items.length, 0) === 0) {
    return <Note>{t('tray.panel.activeEmpty', 'Nothing running')}</Note>
  }
  const inProgress = t('tray.panel.inProgress', 'In progress')
  return (
    <>
      <ul>
        {busyWorkspaces.map((w) => (
          <Row
            key={`workspace:${w.id}`}
            icon={w.needsPermission ? <Hand /> : <CircleDashed />}
            title={w.name}
            trailing={
              w.needsPermission ? t('tray.panel.needsPermission', 'Needs permission') : inProgress
            }
          />
        ))}
        {activeRuns.items.map((item) => (
          <Row
            key={item.id}
            icon={<Workflow />}
            title={item.title}
            trailing={t('tray.panel.runProgress', '{{done}}/{{count}} tasks', {
              done: item.done,
              count: item.total,
              defaultValue_one: '{{done}}/{{count}} task'
            })}
          />
        ))}
        {localInProgress.items.map((item) => (
          <Row key={item.id} icon={<CircleDashed />} title={item.title} trailing={inProgress} />
        ))}
        {localBlocked.items.map((item) => (
          <Row
            key={item.id}
            icon={<CircleAlert />}
            title={item.title}
            detail={item.detail}
            trailing={t('tray.panel.blocked', 'Blocked')}
          />
        ))}
      </ul>
      <More count={lists.reduce((sum, list) => sum + list.more, 0)} />
    </>
  )
}

function ItemList({
  list,
  icon,
  empty
}: {
  list: TrayPanelList
  icon?: ReactNode
  empty: string
}): React.JSX.Element {
  const t = useTranslate()
  if (list.items.length === 0) {
    return <Note>{empty}</Note>
  }
  return (
    <>
      <ul>
        {list.items.map((item) => (
          <Row
            key={item.id}
            icon={
              icon ?? (
                <span className="text-2xs font-medium tabular-nums">
                  {t('tray.panel.priority', 'P{{priority}}', { priority: item.priority })}
                </span>
              )
            }
            title={item.title}
            detail={item.detail}
          />
        ))}
      </ul>
      <More count={list.more} />
    </>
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

  // Runs at once on mount (the window is recreated per open), then while visible.
  useEffect(
    () =>
      installWindowVisibilityInterval({
        run: () => {
          window.api.trayPanel
            .snapshot()
            .then((snapshot) =>
              setLoad(snapshot ? { status: 'ready', snapshot } : { status: 'error' })
            )
            .catch(() => setLoad({ status: 'error' }))
        },
        intervalMs: REFRESH_MS
      }),
    []
  )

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
                icon={<CircleCheck />}
                empty={t('tray.panel.doneTodayEmpty', 'Nothing finished yet today')}
              />
            </Module>
            <Module title={t('tray.panel.backlog', 'Backlog')}>
              <ItemList
                list={snapshot.backlog}
                empty={t('tray.panel.backlogEmpty', 'No tasks waiting')}
              />
            </Module>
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
