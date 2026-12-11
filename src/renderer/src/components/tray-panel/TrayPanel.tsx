import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Cpu,
  Hand,
  HardDrive,
  LoaderCircle,
  MemoryStick,
  Workflow
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type {
  TrayPanelItem,
  TrayPanelList,
  TrayPanelSnapshot
} from '../../../../shared/tray/tray-panel-types'

const REFRESH_MS = 15_000
const gb = (bytes: number): number => Math.round(bytes / 1e9)

function Module({ title, children }: { title?: string; children: ReactNode }): React.JSX.Element {
  return (
    <section className="rounded-xl border border-border/60 bg-card/70 px-3 py-2.5">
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
  trailing?: ReactNode
}): React.JSX.Element {
  return (
    <li className="flex min-w-0 items-start gap-2 py-1 text-xs">
      <span className="mt-px flex shrink-0 text-muted-foreground [&_svg]:size-3.5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate" title={title}>
          {title}
        </span>
        {detail ? (
          <span className="block truncate text-2xs text-muted-foreground" title={detail}>
            {detail}
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span className="shrink-0 text-2xs text-muted-foreground tabular-nums">{trailing}</span>
      ) : null}
    </li>
  )
}

function Empty({ children }: { children: string }): React.JSX.Element {
  return <p className="py-1 text-xs text-muted-foreground">{children}</p>
}

function More({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  return count > 0 ? (
    <p className="pt-0.5 text-2xs text-muted-foreground">
      {t('tray.panel.more', '{{count}} more', { count })}
    </p>
  ) : null
}

function Machine({ machine }: { machine: TrayPanelSnapshot['machine'] }): React.JSX.Element {
  const t = useTranslate()
  if (!machine) {
    return <Empty>{t('tray.panel.machineUnavailable', 'Machine stats unavailable')}</Empty>
  }
  const used = machine.diskTotalBytes
    ? 100 - (machine.diskFreeBytes / machine.diskTotalBytes) * 100
    : 0
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <HardDrive className="size-3.5 text-muted-foreground" />
          <span className="flex-1">{t('tray.panel.disk', 'Disk')}</span>
          <span className="text-muted-foreground tabular-nums">
            {t('tray.panel.diskFree', '{{free}} GB free of {{total}} GB', {
              free: gb(machine.diskFreeBytes),
              total: gb(machine.diskTotalBytes)
            })}
          </span>
        </div>
        <Progress value={used} className="h-1.5" />
      </div>
      <div className="flex items-center gap-2">
        <MemoryStick className="size-3.5 text-muted-foreground" />
        <span className="flex-1">{t('tray.panel.memory', 'Memory')}</span>
        <span className="text-muted-foreground tabular-nums">
          {t('tray.panel.memoryAvailable', '{{mem}} GB available', {
            mem: gb(machine.availableMemoryBytes)
          })}
        </span>
      </div>
      {machine.load1 === null ? null : (
        <div className="flex items-center gap-2">
          <Cpu className="size-3.5 text-muted-foreground" />
          <span className="flex-1">{t('tray.panel.cpu', 'CPU load')}</span>
          <span className="text-muted-foreground tabular-nums">
            {t('tray.panel.cpuLoad', '{{load}} on {{cores}} cores', {
              load: machine.load1.toFixed(1),
              cores: machine.cores
            })}
          </span>
        </div>
      )}
    </div>
  )
}

function ActiveNow({ snapshot }: { snapshot: TrayPanelSnapshot }): React.JSX.Element {
  const t = useTranslate()
  const { busyWorkspaces, activeRuns, localInProgress, localBlocked } = snapshot
  if (
    busyWorkspaces.length + activeRuns.length + localInProgress.length + localBlocked.length ===
    0
  ) {
    return <Empty>{t('tray.panel.activeEmpty', 'Nothing running')}</Empty>
  }
  return (
    <ul>
      {busyWorkspaces.map((w) => (
        <Row
          key={`workspace:${w.id}`}
          icon={w.needsPermission ? <Hand /> : <LoaderCircle />}
          title={w.name}
          trailing={
            w.needsPermission
              ? t('tray.panel.needsPermission', 'Needs permission')
              : t('tray.panel.working', 'Working')
          }
        />
      ))}
      {activeRuns.map((run) => (
        <Row
          key={run.id}
          icon={<Workflow />}
          title={run.title}
          trailing={t('tray.panel.runProgress', '{{done}}/{{total}} tasks', {
            done: run.done,
            total: run.total
          })}
        />
      ))}
      {localInProgress.map((task) => (
        <Row key={task.id} icon={<CircleDashed />} title={task.title} />
      ))}
      {localBlocked.map((task) => (
        <Row
          key={task.id}
          icon={<CircleAlert />}
          title={task.title}
          detail={task.detail}
          trailing={t('tray.panel.blocked', 'Blocked')}
        />
      ))}
    </ul>
  )
}

function ItemList({
  list,
  icon,
  empty
}: {
  list: TrayPanelList
  icon: ReactNode
  empty: string
}): React.JSX.Element {
  if (list.items.length === 0) {
    return <Empty>{empty}</Empty>
  }
  return (
    <>
      <ul>
        {list.items.map((item: TrayPanelItem) => (
          <Row key={item.id} icon={icon} title={item.title} detail={item.detail} />
        ))}
      </ul>
      <More count={list.more} />
    </>
  )
}

export function TrayPanel(): React.JSX.Element {
  const t = useTranslate()
  const [snapshot, setSnapshot] = useState<TrayPanelSnapshot | null>(null)
  const content = useRef<HTMLDivElement>(null)

  useEffect(
    () =>
      installWindowVisibilityInterval({
        run: () => {
          void window.api.trayPanel
            .snapshot()
            .then((next) => next && setSnapshot(next))
            .catch(() => undefined)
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

  return (
    <div className="scrollbar-sleek h-full overflow-y-auto select-none">
      <div ref={content} className="flex flex-col gap-2 p-2.5 text-foreground">
        {snapshot ? (
          <>
            <Module>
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
                icon={<Circle />}
                empty={t('tray.panel.backlogEmpty', 'No tasks waiting')}
              />
            </Module>
          </>
        ) : null}
        <div className={cn('flex items-center gap-1', snapshot && 'pt-0.5')}>
          <Button
            variant="ghost"
            size="sm"
            className="flex-1"
            onClick={() => void window.api.trayPanel.action('open')}
          >
            {t('tray.openOrca', 'Open Orca')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="flex-1"
            onClick={() => void window.api.trayPanel.action('settings')}
          >
            {t('menu.settings', 'Settings')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="flex-1"
            onClick={() => void window.api.trayPanel.action('quit')}
          >
            {t('tray.quit', 'Quit')}
          </Button>
        </div>
      </div>
    </div>
  )
}
