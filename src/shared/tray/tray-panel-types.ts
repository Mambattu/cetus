import type { TaskProvider } from '../work-items/task-providers'

/** `orca` marks workspaces, Runs and orchestration tasks; the rest name the Tasks source. */
export type TrayPanelSource = TaskProvider | 'orca'

export type TrayPanelItem = {
  /** Opaque to the panel; main resolves it to where the item opens. */
  id: string
  title: string
  /** Blocked reason, owning run, or similar secondary line. */
  detail: string | null
  source: TrayPanelSource
  /** Shift-click opens the web page or file the item came from. */
  hasExternal: boolean
  /** 1 (highest) to 5; set on backlog rows whose source ranks them. */
  priority?: number
  blocked?: boolean
}

export type TrayPanelRun = TrayPanelItem & { done: number; total: number }

export type TrayPanelWorkspace = TrayPanelItem & { needsPermission: boolean }

/** Where an "N more" link opens: a Tasks source tab, or the workspace board for workspaces and Runs. */
export type TrayPanelMoreTarget = TaskProvider | 'workspaces'

/** A section capped for the panel; `more` counts the rows left out, by where they open. */
export type TrayPanelList<T = TrayPanelItem> = {
  items: T[]
  more: { target: TrayPanelMoreTarget; count: number }[]
}

/** A failed source leaves its sections empty (machine null) so the panel still shows the rest. */
export type TrayPanelSnapshot = {
  machine: {
    diskFreeBytes: number
    diskTotalBytes: number
    availableMemoryBytes: number
    load1: number | null
    cores: number
  } | null
  busyWorkspaces: TrayPanelList<TrayPanelWorkspace>
  activeRuns: TrayPanelList<TrayPanelRun>
  /** In progress or blocked, from every connected source. */
  activeTasks: TrayPanelList
  doneToday: TrayPanelList
  backlog: TrayPanelList
  /** Connected sources whose last read failed; their rows are left out. */
  failedSources: TaskProvider[]
}

export type TrayPanelAction = 'open' | 'settings' | 'quit'

export type TrayPanelOpenRequest = { id: string; external: boolean } | { more: TrayPanelMoreTarget }
