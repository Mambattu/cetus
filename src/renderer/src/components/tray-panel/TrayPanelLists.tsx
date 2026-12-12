import type { MouseEvent, ReactNode } from 'react'
import { CircleAlert, CircleCheck, CircleDashed, Hand, Layers, Workflow } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { getSourceOptions } from '@/components/task-page/task-page-localized-options'
import type {
  TrayPanelItem,
  TrayPanelList,
  TrayPanelOpenRequest,
  TrayPanelSnapshot,
  TrayPanelSource
} from '../../../../shared/tray/tray-panel-types'
import type { TaskProvider } from '../../../../shared/work-items/task-providers'

const open = (request: TrayPanelOpenRequest): void => void window.api.trayPanel.open(request)

export const sourceOption = (
  source: TaskProvider
): ReturnType<typeof getSourceOptions>[number] | undefined =>
  getSourceOptions().find((option) => option.id === source)

export function Note({
  children,
  role
}: {
  children: string
  role?: 'alert' | 'status'
}): React.JSX.Element {
  return (
    <p role={role} className="py-1 text-[13px] text-muted-foreground">
      {children}
    </p>
  )
}

/** Click opens the item in Orca; shift-click, or its source icon, opens its page or file. */
function Row({
  item,
  icon,
  detail,
  trailing
}: {
  item: TrayPanelItem
  icon: ReactNode
  detail?: string | null
  trailing?: string
}): React.JSX.Element {
  const t = useTranslate()
  const detailLine = detail ?? item.detail
  const source = item.source === 'orca' ? undefined : sourceOption(item.source)
  const externalLabel =
    item.source === 'local'
      ? t('tray.panel.openFile', 'Open file')
      : t('tray.panel.openSource', 'Open in {{source}}', { source: source?.label ?? '' })
  return (
    <li className="flex min-w-0 items-start gap-0.5">
      <button
        type="button"
        aria-description={t('tray.panel.opensInOrca', 'Opens in Orca')}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-md px-1 py-1 text-left text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={(event: MouseEvent) =>
          open({ id: item.id, external: event.shiftKey && item.hasExternal })
        }
      >
        <span className="flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5">
          {icon}
        </span>
        <span className="min-w-0 flex-1 leading-5">
          <span className="block truncate" title={item.title}>
            {item.title}
          </span>
          {detailLine ? (
            <span className="block truncate text-xs text-muted-foreground" title={detailLine}>
              {detailLine}
            </span>
          ) : null}
          {source ? <span className="sr-only">{source.label}</span> : null}
        </span>
        {trailing ? (
          <span className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
            {trailing}
          </span>
        ) : null}
      </button>
      {source && item.hasExternal ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost-muted-inset"
              size="icon-xs"
              aria-label={externalLabel}
              onClick={() => open({ id: item.id, external: true })}
            >
              <source.Icon className="size-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left" sideOffset={4}>
            {externalLabel}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </li>
  )
}

/** The panel lists only the top of each section; each link opens where the rest are. */
function More({ lists }: { lists: TrayPanelList<TrayPanelItem>[] }): React.JSX.Element | null {
  const t = useTranslate()
  const counts = new Map<TrayPanelSource, number>()
  for (const list of lists) {
    for (const { target, count } of list.more) {
      counts.set(target, (counts.get(target) ?? 0) + count)
    }
  }
  if (counts.size === 0) {
    return null
  }
  return (
    <div className="flex flex-wrap gap-x-3">
      {[...counts].map(([target, count]) => (
        <Button
          key={target}
          variant="ghost-muted"
          size="inlineText"
          onClick={() => open({ more: target })}
        >
          {target === 'orca'
            ? t('tray.panel.moreInOrca', '{{count}} more in Orca', { count })
            : t('tray.panel.moreInSource', '{{count}} more in {{source}}', {
                count,
                source: sourceOption(target)?.label ?? target
              })}
        </Button>
      ))}
    </div>
  )
}

export function ActiveNow({ snapshot }: { snapshot: TrayPanelSnapshot }): React.JSX.Element {
  const t = useTranslate()
  const { busyWorkspaces, activeRuns, activeTasks } = snapshot
  const lists = [busyWorkspaces, activeRuns, activeTasks]
  if (lists.every((list) => list.items.length === 0)) {
    return <Note>{t('tray.panel.activeEmpty', 'Nothing running')}</Note>
  }
  return (
    <>
      <ul>
        {busyWorkspaces.items.map((w) => (
          <Row
            key={w.id}
            item={w}
            icon={w.needsPermission ? <Hand /> : <Layers />}
            trailing={
              w.needsPermission ? t('tray.panel.needsPermission', 'Needs permission') : undefined
            }
          />
        ))}
        {activeRuns.items.map((item) => (
          <Row
            key={item.id}
            item={item}
            icon={<Workflow />}
            trailing={t('tray.panel.runProgress', '{{done}}/{{count}} tasks', {
              done: item.done,
              count: item.total,
              defaultValue_one: '{{done}}/{{count}} task'
            })}
          />
        ))}
        {activeTasks.items.map((item) => (
          <Row
            key={item.id}
            item={item}
            icon={item.blocked ? <CircleAlert /> : <CircleDashed />}
            detail={
              item.blocked
                ? item.detail
                  ? t('tray.panel.blockedDetail', 'Blocked · {{detail}}', { detail: item.detail })
                  : t('tray.panel.blocked', 'Blocked')
                : undefined
            }
          />
        ))}
      </ul>
      <More lists={lists} />
    </>
  )
}

export function ItemList({
  list,
  done,
  empty
}: {
  list: TrayPanelList
  done?: boolean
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
            item={item}
            icon={
              done ? (
                <CircleCheck />
              ) : item.priority === undefined ? null : (
                <span className="text-2xs font-medium tabular-nums">
                  {t('tray.panel.priority', 'P{{priority}}', { priority: item.priority })}
                </span>
              )
            }
          />
        ))}
      </ul>
      <More lists={[list]} />
    </>
  )
}
