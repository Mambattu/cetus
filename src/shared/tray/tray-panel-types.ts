export type TrayPanelItem = {
  id: string
  title: string
  /** Blocked reason, owning run, or similar secondary line. */
  detail: string | null
  /** Local task priority, 1 (highest) to 5; set on backlog rows. */
  priority?: number
}

export type TrayPanelRun = { id: string; title: string; done: number; total: number }

/** A section capped for the panel; `more` counts the rows left out. */
export type TrayPanelList<T = TrayPanelItem> = { items: T[]; more: number }

/** A failed source leaves its sections empty (machine null) so the panel still shows the rest. */
export type TrayPanelSnapshot = {
  machine: {
    diskFreeBytes: number
    diskTotalBytes: number
    availableMemoryBytes: number
    load1: number | null
    cores: number
  } | null
  busyWorkspaces: { id: string; name: string; needsPermission: boolean }[]
  activeRuns: TrayPanelList<TrayPanelRun>
  localInProgress: TrayPanelList
  localBlocked: TrayPanelList
  doneToday: TrayPanelList
  backlog: TrayPanelList
}

export type TrayPanelAction = 'open' | 'settings' | 'quit'
