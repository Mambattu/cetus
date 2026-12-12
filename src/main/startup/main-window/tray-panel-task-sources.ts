import { mapSettledWithConcurrency } from '../../../shared/concurrency/map-with-concurrency'
import { isRepoOnCatalogHost } from '../../../shared/execution-host/execution-host'
import { searchJiraIssuesByInput } from '../../../shared/jira/jira-issue-input-search'
import { normalizeJiraQuickFilterState } from '../../../shared/jira/jira-quick-filters'
import { isGitRepoKind } from '../../../shared/repository/repo-kind'
import type { Repo } from '../../../shared/repository/repo-types'
import { getGitHubLandingQuery } from '../../../shared/work-items/task-github-search'
import { isTaskViewPresetId } from '../../../shared/work-items/task-preset-query'
import { PER_REPO_FETCH_LIMIT } from '../../../shared/work-items/work-item-pagination'
import {
  normalizeVisibleTaskProviders,
  type TaskProvider
} from '../../../shared/work-items/task-providers'
import { listWorkItems as listGitHubWorkItems } from '../../github/client/list/list-work-items'
import { listWorkItems as listGitLabWorkItems } from '../../gitlab/work-items/work-item-queries'
import {
  getGitHubLocalGitOptionArgs,
  getGitHubRepoConnectionId,
  readGitHubRepoUnlessWslStopped
} from '../../ipc/source-control/github-repo-routing'
import { localGitOptionArgs, repoConnectionId } from '../../ipc/source-control/gitlab-repo-access'
import { getStatus as getJiraStatus } from '../../jira/client'
import {
  listIssues as listJiraIssues,
  searchIssues as searchJiraIssues
} from '../../jira/jira-issue-search'
import { getStatus as getLinearStatus } from '../../linear/accounts/linear-account-client'
import { listIssues as listLinearIssues } from '../../linear/issues/linear-issue-listing'
import { searchIssues as searchLinearIssues } from '../../linear/issues/linear-issue-lookups'
import type { Store } from '../../persistence/loading-store/store'
import { runPreflightCheck } from '../../preflight/agent-detection'
import {
  gitHubTaskRow,
  gitLabTaskRow,
  jiraTaskRow,
  linearTaskRow,
  type TrayTaskRow
} from '../../tray/tray-panel-task-rows'

type RemoteSource = Exclude<TaskProvider, 'local'>

const REPO_CONCURRENCY = 4
// Opening the panel refreshes at most this often; reopening it in between shows the cached rows.
const REFRESH_AFTER_MS = 60_000

type SourceState = { rows: TrayTaskRow[]; failed: boolean; readAt: number; reading: boolean }

const sources = new Map<RemoteSource, SourceState>()

/** Null when the source is not connected: it shows nothing rather than a failure. */
type SourceReader = (store: Store, now: Date) => Promise<TrayTaskRow[] | null>

const compact = <T>(rows: (T | null)[]): T[] => rows.filter((r): r is T => r !== null)

const readJira: SourceReader = async (store, now) => {
  if (!(await getJiraStatus()).connected) {
    return null
  }
  const ui = store.getUI()
  const query = ui.taskResumeState?.jiraQuery?.trim()
  const { statuses } = normalizeJiraQuickFilterState(ui.jiraQuickFilterState)
  const issues = query
    ? (await searchJiraIssuesByInput(query, (jql) => searchJiraIssues(jql, PER_REPO_FETCH_LIMIT)))
        .issues
    : await listJiraIssues(
        ui.taskResumeState?.jiraPreset ?? 'assigned',
        PER_REPO_FETCH_LIMIT,
        undefined,
        false,
        statuses.length > 0 ? { statuses } : undefined
      )
  return compact(issues.map((issue) => jiraTaskRow(issue, now)))
}

const readLinear: SourceReader = async (store, now) => {
  if (!(await getLinearStatus()).connected) {
    return null
  }
  const query = store.getUI().taskResumeState?.linearQuery?.trim()
  const issues = query
    ? await searchLinearIssues(query, PER_REPO_FETCH_LIMIT)
    : (await listLinearIssues('all', PER_REPO_FETCH_LIMIT)).items
  return compact(issues.map((issue) => linearTaskRow(issue, now)))
}

/** The repos the Tasks page lists by default; remote-host repos are skipped. */
function taskRepos(store: Store): Repo[] {
  const repos = store.getRepos().filter((repo) => isGitRepoKind(repo) && isRepoOnCatalogHost(repo))
  const chosen = store.getSettings().defaultRepoSelection
  const selected = chosen ? repos.filter((repo) => chosen.includes(repo.id)) : []
  return selected.length > 0 ? selected : repos
}

/** Rows from every repo that answered; the source fails only when every repo did. */
async function readRepos(
  repos: Repo[],
  read: (repo: Repo) => Promise<TrayTaskRow[]>
): Promise<TrayTaskRow[]> {
  const results = await mapSettledWithConcurrency(repos, REPO_CONCURRENCY, read)
  const first = results[0]
  if (first?.status === 'rejected' && results.every((result) => result.status === 'rejected')) {
    throw first.reason
  }
  return results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
}

const readGitHub: SourceReader = async (store) => {
  if (!(await runPreflightCheck()).gh.authenticated) {
    return null
  }
  const preset = store.getSettings().defaultTaskViewPreset
  // With no saved or chosen filter the panel lists the user's own PRs, not every open PR.
  const query = getGitHubLandingQuery(
    store.getUI().taskResumeState,
    isTaskViewPresetId(preset) && preset !== 'all' ? preset : 'my-prs'
  )
  return readRepos(taskRepos(store), async (repo) => {
    const result = await readGitHubRepoUnlessWslStopped(store, repo, () =>
      listGitHubWorkItems(
        repo.path,
        PER_REPO_FETCH_LIMIT,
        query,
        1,
        repo.issueSourcePreference,
        getGitHubRepoConnectionId(repo),
        false,
        ...getGitHubLocalGitOptionArgs(store, repo)
      )
    )
    return compact(result.items.map((item) => gitHubTaskRow({ ...item, repoId: repo.id })))
  })
}

// The GitLab tab keeps no saved filter; it opens on open items.
const readGitLab: SourceReader = async (store) => {
  if (!(await runPreflightCheck()).glab?.authenticated) {
    return null
  }
  return readRepos(taskRepos(store), async (repo) => {
    const result = await listGitLabWorkItems(
      repo.path,
      'opened',
      1,
      PER_REPO_FETCH_LIMIT,
      repo.issueSourcePreference,
      undefined,
      repoConnectionId(repo),
      ...localGitOptionArgs(store, repo)
    )
    return compact(result.items.map((item) => gitLabTaskRow({ ...item, repoId: repo.id })))
  })
}

const READERS: Record<RemoteSource, SourceReader> = {
  jira: readJira,
  linear: readLinear,
  github: readGitHub,
  gitlab: readGitLab
}

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: READERS is keyed by exactly RemoteSource.
const REMOTE_SOURCES = Object.keys(READERS) as RemoteSource[]

function refresh(source: RemoteSource, store: Store, onUpdate: () => void): void {
  const previous = sources.get(source)
  if (previous?.reading || (previous && Date.now() - previous.readAt < REFRESH_AFTER_MS)) {
    return
  }
  const state: SourceState = {
    rows: previous?.rows ?? [],
    failed: previous?.failed ?? false,
    readAt: Date.now(),
    reading: true
  }
  sources.set(source, state)
  void READERS[source](store, new Date())
    .then((rows) => {
      sources.set(source, { ...state, rows: rows ?? [], failed: false, reading: false })
    })
    .catch((error: unknown) => {
      console.warn(`[system-tray] ${source} tasks unavailable`, error)
      sources.set(source, { ...state, failed: true, reading: false })
    })
    .finally(onUpdate)
}

/**
 * Cached rows from each connected source shown in the Tasks page; stale ones refresh in the
 * background and `onUpdate` fires when each lands, so a panel read never waits on the network.
 */
export function readTrayTaskSources(
  store: Store,
  onUpdate: () => void
): { rows: TrayTaskRow[]; failed: TaskProvider[] } {
  const visible = new Set(normalizeVisibleTaskProviders(store.getSettings().visibleTaskProviders))
  const rows: TrayTaskRow[] = []
  const failed: TaskProvider[] = []
  for (const source of REMOTE_SOURCES) {
    if (!visible.has(source)) {
      continue
    }
    refresh(source, store, onUpdate)
    const state = sources.get(source)
    rows.push(...(state?.rows ?? []))
    if (state?.failed) {
      failed.push(source)
    }
  }
  return { rows, failed }
}
