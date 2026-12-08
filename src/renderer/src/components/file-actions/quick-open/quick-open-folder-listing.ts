import { useEffect, useMemo, useRef, useState } from 'react'
import { browseRuntimeServerDirectory } from '@/runtime/files/reads/runtime-server-directory-browser'
import {
  captureFileExplorerOperationGuard,
  getFileExplorerOperationOwner
} from '../../right-sidebar/file-explorer/navigation/file-explorer-operation-owner'
import {
  isDrivePath,
  joinHostBrowsePath
} from '../../../../../shared/file-access/host-browse-paths'
import { resolveWslRepoWorktreeBasePath } from '../../../../../shared/file-access/wsl-paths'
import { sortDirEntries } from '../../../../../shared/file-listing/file-name-sort'
import type { DirEntry } from '../../../../../shared/file-listing/directory-entry'
import {
  hideDotEntries,
  splitQuickOpenFolderQuery
} from '../../../../../shared/quick-open/quick-open-folder-query'
import {
  prepareQuickOpenFiles,
  rankQuickOpenFiles,
  QUICK_OPEN_RESULT_LIMIT
} from '../../../../../shared/quick-open/quick-open-path-search'

export type QuickOpenFolderRow = { path: string; isDirectory: boolean }

export type QuickOpenFolderListing = {
  rows: QuickOpenFolderRow[] | null
  loading: boolean
  error: string | null
  truncated: boolean
}

const IDLE: QuickOpenFolderListing = { rows: null, loading: false, error: null, truncated: false }

async function browseFolder(
  worktreeId: string,
  worktreePath: string,
  folder: string
): Promise<DirEntry[]> {
  const route = captureFileExplorerOperationGuard(
    worktreeId,
    getFileExplorerOperationOwner(worktreeId)
  ).route
  if (route.target.kind !== 'environment' && route.connectionId) {
    const listing = await window.api.ssh.browseDir({
      targetId: route.connectionId,
      dirPath: folder
    })
    return sortDirEntries(listing.entries.map((entry) => ({ isSymlink: false, ...entry })))
  }
  const dirPath =
    route.target.kind !== 'environment' && window.api.platform?.get().platform === 'win32'
      ? resolveWslRepoWorktreeBasePath(worktreePath, folder)
      : folder
  return (await browseRuntimeServerDirectory(route.target, dirPath)).entries
}

export function useQuickOpenFolderListing(
  enabled: boolean,
  worktreeId: string | null,
  worktreePath: string | null,
  query: string
): QuickOpenFolderListing {
  const split = useMemo(() => (enabled ? splitQuickOpenFolderQuery(query) : null), [enabled, query])
  const folder = split?.folder ?? null
  const [loaded, setLoaded] = useState<{
    key: string
    entries: DirEntry[] | null
    error: string | null
  } | null>(null)
  const cache = useRef(new Map<string, DirEntry[]>())
  const key = folder === null || !worktreeId ? null : `${worktreeId}\0${folder}`

  useEffect(() => {
    if (key === null || folder === null || !worktreeId || !worktreePath) {
      return
    }
    const cached = cache.current.get(key)
    if (cached) {
      setLoaded({ key, entries: cached, error: null })
      return
    }
    // Responses for a superseded folder are dropped.
    let cancelled = false
    browseFolder(worktreeId, worktreePath, folder).then(
      (entries) => {
        if (!cancelled) {
          cache.current.set(key, entries)
          setLoaded({ key, entries, error: null })
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setLoaded({
            key,
            entries: null,
            error: error instanceof Error ? error.message : String(error)
          })
        }
      }
    )
    return () => {
      cancelled = true
    }
  }, [key, folder, worktreeId, worktreePath])

  const current = loaded?.key === key ? loaded : null
  const entries = current?.entries ?? null
  const segment = split?.segment ?? ''
  const showDotEntries = segment.startsWith('.')
  const visible = useMemo(
    () => (entries ? hideDotEntries(entries, showDotEntries ? '.' : '') : null),
    [entries, showDotEntries]
  )
  const prepared = useMemo(
    () => (visible ? prepareQuickOpenFiles(visible.map((entry) => entry.name)) : null),
    [visible]
  )

  return useMemo(() => {
    if (!split || key === null) {
      return IDLE
    }
    // A typed file name keeps its single row; a bare folder must not show as an openable file.
    const pending = split.segment ? null : []
    if (!current) {
      return { ...IDLE, rows: pending, loading: true }
    }
    if (!entries || !visible || !prepared) {
      return { ...IDLE, rows: pending, error: current.error }
    }
    if (entries.some((entry) => entry.name === segment && !entry.isDirectory)) {
      return IDLE
    }
    const byName = new Map(visible.map((entry) => [entry.name, entry]))
    const names = segment
      ? rankQuickOpenFiles(segment, prepared, QUICK_OPEN_RESULT_LIMIT + 1).map(
          (result) => result.path
        )
      : visible.slice(0, QUICK_OPEN_RESULT_LIMIT + 1).map((entry) => entry.name)
    const flavor = isDrivePath(split.folder) ? 'win32' : 'posix'
    const rows = names.slice(0, QUICK_OPEN_RESULT_LIMIT).map((name) => {
      const isDirectory = byName.get(name)?.isDirectory ?? false
      const path = joinHostBrowsePath(split.folder, name, flavor)
      return { path: isDirectory ? path + split.separator : path, isDirectory }
    })
    return { rows, loading: false, error: null, truncated: names.length > rows.length }
  }, [split, key, current, entries, visible, prepared, segment])
}
