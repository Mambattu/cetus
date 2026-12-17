import type { GitHubWorkItem } from '../github/work-items/work-item-types'
import type { GitLabWorkItem } from '../gitlab/gitlab-types'
import type { JiraIssue } from '../jira/jira-types'
import type { LinearIssue } from '../linear/issue-types'
import type { TaskProvider } from '../work-items/task-providers'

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

export function taskPageNavigationData(navigation: TaskPageNavigation): TaskPageNavigationData {
  switch (navigation.source) {
    case 'jira':
      return { taskSource: 'jira', openJiraIssue: navigation.item }
    case 'linear':
      return { taskSource: 'linear', openLinearIssue: navigation.item }
    case 'github':
      return { taskSource: 'github', openGitHubWorkItem: navigation.item }
    case 'gitlab':
      return { taskSource: 'gitlab', openGitLabWorkItem: navigation.item }
    case 'local':
      return { taskSource: 'local' }
  }
}
