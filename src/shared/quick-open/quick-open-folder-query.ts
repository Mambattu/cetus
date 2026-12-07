import { isDrivePath, isDriveRoot } from '../file-access/host-browse-paths'

export type QuickOpenFolderQuery = { folder: string; segment: string; separator: string }

export function splitQuickOpenFolderQuery(query: string): QuickOpenFolderQuery | null {
  const drive = isDrivePath(query)
  const index = Math.max(query.lastIndexOf('/'), drive ? query.lastIndexOf('\\') : -1)
  if (index < 0) {
    return null
  }
  const head = query.slice(0, index + 1)
  const isRoot = head === '/' || (drive && isDriveRoot(head))
  return {
    folder: isRoot ? head : head.slice(0, -1),
    segment: query.slice(index + 1),
    separator: query[index]
  }
}

export function hideDotEntries<T extends { name: string }>(entries: T[], segment: string): T[] {
  return segment.startsWith('.') ? entries : entries.filter((entry) => !entry.name.startsWith('.'))
}
