import { expect, it } from 'vitest'
import type { LocalTask } from '../../shared/local-tasks/local-task-types'
import { isSameLocalDay, readTrayPanelSnapshot } from './tray-panel-snapshot'

const now = new Date(2026, 11, 11, 0, 30)

it('counts a stamp as today only within the local calendar day', () => {
  expect(isSameLocalDay(new Date(2026, 11, 11, 0, 1).toISOString(), now)).toBe(true)
  expect(isSameLocalDay(new Date(2026, 11, 10, 23, 59).toISOString(), now)).toBe(false)
  expect(isSameLocalDay('2026-12-11', now)).toBe(true)
  expect(isSameLocalDay('2026-12-10', now)).toBe(false)
  expect(isSameLocalDay(null, now)).toBe(false)
})

it('keeps the other sections when one source fails', async () => {
  const task = (id: string, statusCategory: LocalTask['statusCategory']): LocalTask => ({
    id,
    title: id,
    status: statusCategory,
    statusCategory,
    labels: [],
    url: null,
    dependsOn: [],
    priority: 3,
    claimedBy: null,
    claimedAt: null,
    blockedReason: null,
    updatedAt: '2026-12-11',
    filePath: `/tasks/${id}.md`,
    fields: {}
  })
  const snapshot = await readTrayPanelSnapshot(
    {
      readStats: () => Promise.reject(new Error('statfs failed')),
      orchestrationDb: () => {
        throw new Error('database locked')
      },
      readLocalTasks: async () => [task('a', 'in-progress'), task('b', 'done')]
    },
    now
  )
  expect(snapshot.machine).toBeNull()
  expect(snapshot.activeRuns).toEqual([])
  expect(snapshot.localInProgress.map((t) => t.title)).toEqual(['a'])
  expect(snapshot.doneToday.items.map((t) => t.title)).toEqual(['b'])
})
