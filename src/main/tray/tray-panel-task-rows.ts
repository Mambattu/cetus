import type { GitHubWorkItem } from '../../shared/github/work-items/work-item-types'
import type { GitLabWorkItem } from '../../shared/gitlab/gitlab-types'
import { normalizeExternalBrowserUrl } from '../../shared/browser/navigation/browser-url'
import { JIRA_PRIORITY_ORDER } from '../../shared/jira/jira-priority-order'
import type { JiraIssue } from '../../shared/jira/jira-types'
import type { LinearIssue } from '../../shared/linear/issue-types'
import type { LocalTask } from '../../shared/local-tasks/local-task-types'
import type { TaskPageNavigation } from '../../shared/tray/task-page-navigation'
import type { TrayPanelItem } from '../../shared/tray/tray-panel-types'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { formatLocalDay } from '../usage/reporting/range-query/usage-calendar-range'

export type TrayPanelTarget = {
  orca:
    | { kind: 'worktree'; worktreeId: string }
    | { kind: 'run'; runId: string }
    | { kind: 'tasks'; navigation: TaskPageNavigation }
  external: { kind: 'url'; url: string } | { kind: 'file'; path: string } | null
}

export type TrayTaskBucket = 'active' | 'blocked' | 'done' | 'todo'

export type TrayTaskRow = {
  item: TrayPanelItem
  bucket: TrayTaskBucket
  updatedAt: string | null
  target: TrayPanelTarget
}

/** Date-only stamps (`updated: 2026-12-11`) are local days; Date.parse would read them as UTC midnight. */
export function isSameLocalDay(timestamp: string | null, now: Date): boolean {
  if (!timestamp) {
    return false
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
    return timestamp === formatLocalDay(now)
  }
  const ms = Date.parse(exposeUtcTimestamp(timestamp) ?? timestamp)
  return Number.isFinite(ms) && formatLocalDay(new Date(ms)) === formatLocalDay(now)
}

// Finished work counts only on the day it finished; older finished rows are dropped.
const finished = (updatedAt: string | null, now: Date): TrayTaskBucket | null =>
  isSameLocalDay(updatedAt, now) ? 'done' : null

function row(
  bucket: TrayTaskBucket | null,
  item: Omit<TrayPanelItem, 'hasExternal' | 'blocked'>,
  updatedAt: string | null,
  target: TrayPanelTarget
): TrayTaskRow | null {
  return bucket
    ? {
        item: {
          ...item,
          hasExternal: target.external !== null,
          ...(bucket === 'blocked' ? { blocked: true } : {})
        },
        bucket,
        updatedAt,
        target
      }
    : null
}

// Provider pages open only as http(s); anything else drops the row's external link.
const webPage = (url: string): TrayPanelTarget['external'] => {
  const normalized = normalizeExternalBrowserUrl(url)
  return normalized ? { kind: 'url', url: normalized } : null
}

// Jira's priority tiers by weight; custom schemes leave the rank unset.
const JIRA_RANK: Record<number, number> = { 99: 1, 75: 2, 50: 3, 25: 4, 1: 5 }

export function jiraTaskRow(issue: JiraIssue, now: Date): TrayTaskRow | null {
  const category = issue.status.categoryKey
  const bucket =
    category === 'done'
      ? finished(issue.updatedAt, now)
      : category === 'indeterminate'
        ? /block/i.test(issue.status.name)
          ? 'blocked'
          : 'active'
        : 'todo'
  return row(
    bucket,
    {
      id: `jira:${issue.siteId ?? ''}:${issue.key}`,
      title: `${issue.key} ${issue.title}`,
      detail: bucket === 'blocked' ? issue.status.name : null,
      source: 'jira',
      priority: JIRA_RANK[JIRA_PRIORITY_ORDER[issue.priority?.name.toLowerCase() ?? '']]
    },
    issue.updatedAt,
    {
      orca: { kind: 'tasks', navigation: { source: 'jira', item: issue } },
      external: webPage(issue.url)
    }
  )
}

export function linearTaskRow(issue: LinearIssue, now: Date): TrayTaskRow | null {
  const type = issue.state.type
  const bucket =
    type === 'completed'
      ? finished(issue.updatedAt, now)
      : type === 'canceled'
        ? null
        : type === 'started'
          ? 'active'
          : 'todo'
  return row(
    bucket,
    {
      id: `linear:${issue.id}`,
      title: `${issue.identifier} ${issue.title}`,
      detail: null,
      source: 'linear',
      // Linear ranks 1 (urgent) to 4 (low); 0 is no priority.
      priority: issue.priority > 0 ? issue.priority : undefined
    },
    issue.updatedAt,
    {
      orca: { kind: 'tasks', navigation: { source: 'linear', item: issue } },
      external: webPage(issue.url)
    }
  )
}

// The Tasks filters list open items only: open PRs are work in progress and open issues are waiting.
export function gitHubTaskRow(item: GitHubWorkItem): TrayTaskRow | null {
  const open = item.state === 'open' || item.state === 'draft'
  return row(
    open ? (item.type === 'pr' ? 'active' : 'todo') : null,
    {
      id: `github:${item.repoId}:${item.type}:${item.number}`,
      title: `#${item.number} ${item.title}`,
      detail: null,
      source: 'github'
    },
    item.updatedAt,
    { orca: { kind: 'tasks', navigation: { source: 'github', item } }, external: webPage(item.url) }
  )
}

export function gitLabTaskRow(item: GitLabWorkItem): TrayTaskRow | null {
  const open = item.state === 'opened' || item.state === 'draft' || item.state === 'locked'
  return row(
    open ? (item.type === 'mr' ? 'active' : 'todo') : null,
    {
      id: `gitlab:${item.repoId}:${item.type}:${item.number}`,
      title: `${item.type === 'mr' ? '!' : '#'}${item.number} ${item.title}`,
      detail: null,
      source: 'gitlab'
    },
    item.updatedAt,
    { orca: { kind: 'tasks', navigation: { source: 'gitlab', item } }, external: webPage(item.url) }
  )
}

const LOCAL_BUCKET = { 'in-progress': 'active', blocked: 'blocked', todo: 'todo' } as const

export function localTaskRow(task: LocalTask, now: Date): TrayTaskRow | null {
  const bucket =
    task.statusCategory === 'done'
      ? finished(task.updatedAt, now)
      : LOCAL_BUCKET[task.statusCategory]
  return row(
    bucket,
    {
      id: `local:${task.id}`,
      title: task.title,
      detail: task.blockedReason,
      source: 'local',
      priority: task.priority
    },
    task.updatedAt,
    {
      orca: { kind: 'tasks', navigation: { source: 'local' } },
      external: { kind: 'file', path: task.filePath }
    }
  )
}
