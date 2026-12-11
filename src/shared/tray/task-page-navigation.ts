import type { GitHubWorkItem } from '../github/work-items/work-item-types'
import type { GitLabWorkItem } from '../gitlab/gitlab-types'
import type { JiraIssue } from '../jira/jira-types'
import type { LinearIssue } from '../linear/issue-types'
import { isTaskProvider, type TaskProvider } from '../work-items/task-providers'

/** `ui:openTasks` payload: a Tasks source tab, with the item to open in its drawer when set. */
export type TaskPageNavigation =
  | { source: 'jira'; item?: JiraIssue }
  | { source: 'linear'; item?: LinearIssue }
  | { source: 'github'; item?: GitHubWorkItem }
  | { source: 'gitlab'; item?: GitLabWorkItem }
  | { source: 'local' }

/** The TaskPageData fields a navigation sets. */
export type TaskPageNavigationData = {
  taskSource: TaskProvider
  openJiraIssue?: JiraIssue
  openLinearIssue?: LinearIssue
  openGitHubWorkItem?: GitHubWorkItem
  openGitLabWorkItem?: GitLabWorkItem
}

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const strings = (item: Fields, keys: string[]): boolean =>
  keys.every((key) => typeof item[key] === 'string')

const isWebUrl = (value: unknown): boolean =>
  typeof value === 'string' && /^https?:\/\//i.test(value)

// The drawers read these fields first; a row missing them would crash the page.
const isJiraIssue = (item: Fields): item is JiraIssue =>
  strings(item, ['id', 'key', 'title']) && isFields(item.status)

const isLinearIssue = (item: Fields): item is LinearIssue =>
  strings(item, ['id', 'identifier', 'title']) && isFields(item.state)

const isGitHubWorkItem = (item: Fields): item is GitHubWorkItem =>
  strings(item, ['id', 'title', 'repoId']) &&
  Number.isInteger(item.number) &&
  (item.type === 'issue' || item.type === 'pr')

const isGitLabWorkItem = (item: Fields): item is GitLabWorkItem =>
  strings(item, ['id', 'title', 'repoId']) &&
  Number.isInteger(item.number) &&
  (item.type === 'issue' || item.type === 'mr')

/** Null for anything but a known source with, when present, a well-formed item of that source. */
export function readTaskPageNavigation(value: unknown): TaskPageNavigationData | null {
  if (!isFields(value) || !isTaskProvider(value.source)) {
    return null
  }
  const { source, item } = value
  if (item === undefined) {
    return { taskSource: source }
  }
  if (!isFields(item) || !isWebUrl(item.url)) {
    return null
  }
  if (source === 'jira' && isJiraIssue(item)) {
    return { taskSource: source, openJiraIssue: item }
  }
  if (source === 'linear' && isLinearIssue(item)) {
    return { taskSource: source, openLinearIssue: item }
  }
  if (source === 'github' && isGitHubWorkItem(item)) {
    return { taskSource: source, openGitHubWorkItem: item }
  }
  if (source === 'gitlab' && isGitLabWorkItem(item)) {
    return { taskSource: source, openGitLabWorkItem: item }
  }
  return null
}
