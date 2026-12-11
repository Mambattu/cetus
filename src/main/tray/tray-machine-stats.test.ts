import { describe, expect, it, vi } from 'vitest'

vi.mock('../i18n/main-i18n', () => ({
  translateMain: (_key: string, fallback: string, values: Record<string, unknown> = {}) =>
    fallback.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(values[name]))
}))

const { trayMachineStatsMenu, trayMachineStatsTitle } = await import('./tray-machine-stats')

const base = {
  diskFreeBytes: 62e9,
  diskTotalBytes: 994e9,
  load1: 3.24,
  cores: 10,
  memFreeBytes: 8e9,
  memTotalBytes: 64e9
}

describe('tray machine stats', () => {
  it('shows free disk in the title and only busy workspaces, capped with an overflow row', () => {
    const stats = {
      ...base,
      workspaces: [
        { displayName: 'idle', status: 'inactive' as const },
        { displayName: 'a', status: 'working' as const },
        { displayName: 'b', status: 'permission' as const },
        { displayName: 'c', status: 'working' as const },
        { displayName: 'd', status: 'working' as const }
      ]
    }
    expect(trayMachineStatsTitle(stats)).toBe('62G')
    expect(trayMachineStatsMenu(stats).map((item) => item.label ?? item.type)).toEqual([
      'Disk: 62 GB free of 994 GB',
      'Load 3.2 on 10 cores · 8 GB memory free',
      'Active workspaces: 4',
      '● a',
      '◐ b',
      '+2 more',
      'separator'
    ])
  })

  it('shows every busy workspace when they fit', () => {
    const menu = trayMachineStatsMenu({
      ...base,
      workspaces: [{ displayName: 'a', status: 'working' }]
    })
    expect(menu.map((item) => item.label ?? item.type).slice(2)).toEqual([
      'Active workspaces: 1',
      '● a',
      'separator'
    ])
  })
})
