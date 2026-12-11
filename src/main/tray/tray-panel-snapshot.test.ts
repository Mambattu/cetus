import { afterEach, expect, it } from 'vitest'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { isSameLocalDay, readOrchestrationActivity } from './tray-panel-snapshot'

const now = new Date(2026, 11, 11, 0, 30)
let db: OrchestrationDb | undefined

afterEach(() => {
  db?.close()
  db = undefined
})

it('counts a stamp as today only within the local calendar day', () => {
  expect(isSameLocalDay(new Date(2026, 11, 11, 0, 1).toISOString(), now)).toBe(true)
  expect(isSameLocalDay(new Date(2026, 11, 10, 23, 59).toISOString(), now)).toBe(false)
  expect(isSameLocalDay('2026-12-11', now)).toBe(true)
  expect(isSameLocalDay('2026-12-10', now)).toBe(false)
  expect(isSameLocalDay(null, now)).toBe(false)
})

it('lists recent Runs with open tasks and tasks finished today, not abandoned Runs', () => {
  db = new OrchestrationDb(':memory:')
  const sql = db.db
  const at = (d: Date): string => d.toISOString().slice(0, 19).replace('T', ' ')
  const live = db.createRun({
    objective: 'Ship the panel',
    coordinatorHandle: null,
    coordinatorPaneKey: null
  })
  const stale = db.createRun({
    objective: 'Abandoned spike',
    coordinatorHandle: null,
    coordinatorPaneKey: null
  })
  sql.prepare('UPDATE runs SET created_at = ? WHERE id = ?').run(at(now), live.id)
  sql
    .prepare('UPDATE runs SET created_at = ? WHERE id = ?')
    .run(at(new Date(2026, 11, 1)), stale.id)
  const done = db.createTask({ runId: live.id, spec: 'a', displayName: 'Write snapshot' })
  const early = db.createTask({ runId: live.id, spec: 'b', displayName: 'Old work' })
  db.createTask({ runId: live.id, spec: 'c' })
  db.createTask({ runId: stale.id, spec: 'd' })
  const complete = sql.prepare(
    "UPDATE tasks SET status = 'completed', completed_at = ? WHERE id = ?"
  )
  complete.run(new Date(2026, 11, 11, 0, 5).toISOString(), done.id)
  complete.run(at(new Date(2026, 11, 10, 23, 50)), early.id)

  const activity = readOrchestrationActivity(db, now)
  expect(activity.activeRuns).toEqual([{ id: live.id, title: 'Ship the panel', done: 2, total: 3 }])
  expect(activity.doneToday.map((task) => task.title)).toEqual(['Write snapshot'])
})
