import { expect, it } from 'vitest'
import { jiraPriorityRank } from '../../shared/jira/jira-priority-order'
import type { JiraIssue } from '../../shared/jira/jira-types'
import { isSameLocalDay, jiraTaskRow } from './tray-panel-task-rows'

const now = new Date(2026, 11, 11, 0, 30)
const today = new Date(2026, 11, 11, 0, 1).toISOString()
const yesterday = new Date(2026, 11, 10, 23, 59).toISOString()

const done = (updatedAt: string): JiraIssue => ({
  id: '1',
  key: 'APS-1',
  title: 'Jira',
  url: 'https://example.atlassian.net/browse/APS-1',
  project: { id: 'p', key: 'APS', name: 'APS' },
  issueType: { id: 't', name: 'Task' },
  status: { id: 's', name: 'Done', categoryKey: 'done', categoryName: 'Done' },
  labels: [],
  updatedAt,
  createdAt: updatedAt
})

it('counts finished work only within the local calendar day it finished', () => {
  expect(jiraTaskRow(done(today), now)?.bucket).toBe('done')
  expect(jiraTaskRow(done(yesterday), now)).toBeNull()
  expect(isSameLocalDay('2026-12-11', now)).toBe(true)
  expect(isSameLocalDay('2026-12-10', now)).toBe(false)
})

it('ranks standard Jira priorities and leaves custom ones unranked', () => {
  expect(jiraPriorityRank('Major')).toBe(2)
  expect(jiraPriorityRank('P0')).toBeUndefined()
})
