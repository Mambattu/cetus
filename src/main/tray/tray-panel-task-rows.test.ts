import { expect, it } from 'vitest'
import type { GitHubWorkItem } from '../../shared/github/work-items/work-item-types'
import type { GitLabWorkItem } from '../../shared/gitlab/gitlab-types'
import type { JiraIssue } from '../../shared/jira/jira-types'
import type { LinearIssue } from '../../shared/linear/issue-types'
import {
  gitHubTaskRow,
  gitLabTaskRow,
  isSameLocalDay,
  jiraTaskRow,
  linearTaskRow
} from './tray-panel-task-rows'

const now = new Date(2026, 11, 11, 0, 30)
const today = new Date(2026, 11, 11, 0, 1).toISOString()
const yesterday = new Date(2026, 11, 10, 23, 59).toISOString()

it('counts a stamp as today only within the local calendar day', () => {
  expect(isSameLocalDay(today, now)).toBe(true)
  expect(isSameLocalDay(yesterday, now)).toBe(false)
  expect(isSameLocalDay('2026-12-11', now)).toBe(true)
  expect(isSameLocalDay('2026-12-10', now)).toBe(false)
  expect(isSameLocalDay(null, now)).toBe(false)
})

const jira = (categoryKey: string, name: string, updatedAt: string): JiraIssue => ({
  id: '1',
  key: 'APS-1',
  title: 'Jira',
  url: 'https://example.atlassian.net/browse/APS-1',
  project: { id: 'p', key: 'APS', name: 'APS' },
  issueType: { id: 't', name: 'Task' },
  status: { id: 's', name, categoryKey, categoryName: name },
  labels: [],
  priority: { id: '2', name: 'High' },
  updatedAt,
  createdAt: updatedAt
})

const linear = (type: string, updatedAt: string): LinearIssue => ({
  id: 'l',
  identifier: 'ENG-1',
  title: 'Linear',
  url: 'https://linear.app/x/issue/ENG-1',
  state: { name: type, type, color: '#000' },
  team: { id: 't', name: 'Eng', key: 'ENG' },
  labels: [],
  labelIds: [],
  priority: 0,
  updatedAt
})

const github = (
  type: GitHubWorkItem['type'],
  state: GitHubWorkItem['state'],
  updatedAt: string
): GitHubWorkItem => ({
  id: 'g',
  type,
  number: 7,
  title: 'GitHub',
  state,
  url: 'https://github.com/o/r/pull/7',
  labels: [],
  updatedAt,
  author: null,
  repoId: 'repo'
})

const gitlab = (
  type: GitLabWorkItem['type'],
  state: GitLabWorkItem['state'],
  updatedAt: string
): GitLabWorkItem => ({
  id: 'gl',
  type,
  number: 9,
  title: 'GitLab',
  state,
  url: 'https://gitlab.com/o/r/-/merge_requests/9',
  labels: [],
  updatedAt,
  author: null,
  repoId: 'repo'
})

it('buckets each provider by status category, keeping finished work only on its day', () => {
  const buckets = [
    jiraTaskRow(jira('indeterminate', 'In Progress', yesterday), now),
    jiraTaskRow(jira('indeterminate', 'Blocked', yesterday), now),
    jiraTaskRow(jira('new', 'To Do', yesterday), now),
    jiraTaskRow(jira('done', 'Done', today), now),
    jiraTaskRow(jira('done', 'Done', yesterday), now),
    linearTaskRow(linear('started', yesterday), now),
    linearTaskRow(linear('backlog', yesterday), now),
    linearTaskRow(linear('completed', today), now),
    linearTaskRow(linear('canceled', today), now),
    gitHubTaskRow(github('pr', 'draft', yesterday), now),
    gitHubTaskRow(github('issue', 'open', yesterday), now),
    gitHubTaskRow(github('pr', 'merged', today), now),
    gitHubTaskRow(github('pr', 'closed', today), now),
    gitHubTaskRow(github('issue', 'closed', today), now),
    gitLabTaskRow(gitlab('mr', 'opened', yesterday), now),
    gitLabTaskRow(gitlab('issue', 'opened', yesterday), now),
    gitLabTaskRow(gitlab('mr', 'merged', yesterday), now),
    gitLabTaskRow(gitlab('mr', 'closed', today), now)
  ].map((row) => row?.bucket ?? null)
  expect(buckets).toEqual([
    'active',
    'blocked',
    'todo',
    'done',
    null,
    'active',
    'todo',
    'done',
    null,
    'active',
    'todo',
    'done',
    null,
    'done',
    'active',
    'todo',
    null,
    null
  ])
  expect(jiraTaskRow(jira('new', 'To Do', today), now)?.item.priority).toBe(2)
  expect(linearTaskRow(linear('backlog', today), now)?.item.priority).toBeUndefined()
})
