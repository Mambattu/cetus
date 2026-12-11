import { expect, it } from 'vitest'
import { readTaskPageNavigation } from './task-page-navigation'

const pr = {
  id: 'g',
  type: 'pr',
  number: 7,
  title: 'Fix',
  state: 'open',
  url: 'https://github.com/o/r/pull/7',
  repoId: 'repo'
}

it('accepts only a known source with a well-formed item of that source', () => {
  expect(readTaskPageNavigation({ source: 'local' })).toEqual({ taskSource: 'local' })
  expect(readTaskPageNavigation({ source: 'github', item: pr })).toEqual({
    taskSource: 'github',
    openGitHubWorkItem: pr
  })
  expect(readTaskPageNavigation({ source: 'trello' })).toBeNull()
  expect(readTaskPageNavigation({ source: 'jira', item: pr })).toBeNull()
  expect(readTaskPageNavigation({ source: 'local', item: pr })).toBeNull()
  expect(readTaskPageNavigation({ source: 'github', item: { ...pr, number: '7' } })).toBeNull()
  expect(
    readTaskPageNavigation({ source: 'github', item: { ...pr, url: 'javascript:alert(1)' } })
  ).toBeNull()
  expect(readTaskPageNavigation(null)).toBeNull()
})
