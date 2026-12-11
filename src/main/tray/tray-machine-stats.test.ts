import { expect, it } from 'vitest'
import { trayMachineStatsMenu, type TrayWorkspace } from './tray-machine-stats'

// Over-limit menus make the macOS helper exit, so the stats block must never outgrow its room.
it('never returns more menu items than the room it is given', () => {
  for (let busy = 0; busy <= 8; busy++) {
    const workspaces: TrayWorkspace[] = Array.from({ length: busy }, (_, i) => ({
      worktreeId: `w${i}`,
      displayName: `w${i}`,
      status: i % 2 ? 'permission' : 'working'
    }))
    for (const load1 of [null, 1.5]) {
      const stats = {
        diskFreeBytes: 1e9,
        diskTotalBytes: 2e9,
        availableMemoryBytes: 1e9,
        load1,
        cores: 8,
        workspaces
      }
      for (let room = 0; room <= 16; room++) {
        expect(trayMachineStatsMenu(stats, room).length).toBeLessThanOrEqual(room)
      }
    }
  }
})
