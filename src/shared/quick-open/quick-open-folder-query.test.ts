import { describe, expect, it } from 'vitest'
import { hideDotEntries, splitQuickOpenFolderQuery } from './quick-open-folder-query'

describe('splitQuickOpenFolderQuery', () => {
  it('splits POSIX folder and partial segment', () => {
    expect(splitQuickOpenFolderQuery('/a/b/')).toEqual({
      folder: '/a/b',
      segment: '',
      separator: '/'
    })
    expect(splitQuickOpenFolderQuery('/a/b/fo')).toEqual({
      folder: '/a/b',
      segment: 'fo',
      separator: '/'
    })
    expect(splitQuickOpenFolderQuery('/a/b/.en')).toEqual({
      folder: '/a/b',
      segment: '.en',
      separator: '/'
    })
    expect(splitQuickOpenFolderQuery('/')).toEqual({ folder: '/', segment: '', separator: '/' })
    expect(splitQuickOpenFolderQuery('/etc')).toEqual({
      folder: '/',
      segment: 'etc',
      separator: '/'
    })
  })

  it('splits Windows drive paths on either separator', () => {
    expect(splitQuickOpenFolderQuery('C:\\')).toEqual({
      folder: 'C:\\',
      segment: '',
      separator: '\\'
    })
    expect(splitQuickOpenFolderQuery('C:\\Users\\')).toEqual({
      folder: 'C:\\Users',
      segment: '',
      separator: '\\'
    })
    expect(splitQuickOpenFolderQuery('C:\\Users\\ab')).toEqual({
      folder: 'C:\\Users',
      segment: 'ab',
      separator: '\\'
    })
    expect(splitQuickOpenFolderQuery('C:/Users/ab')).toEqual({
      folder: 'C:/Users',
      segment: 'ab',
      separator: '/'
    })
  })
})

describe('hideDotEntries', () => {
  const entries = [{ name: '.git' }, { name: 'src' }]
  it('hides dotfiles unless the segment starts with a dot', () => {
    expect(hideDotEntries(entries, '')).toEqual([{ name: 'src' }])
    expect(hideDotEntries(entries, 's')).toEqual([{ name: 'src' }])
    expect(hideDotEntries(entries, '.')).toEqual(entries)
  })
})
