import type { ActivityEntry } from '../../shared/types'
import { baseName, BIN, folderOf } from './lib'

export interface SortedFile {
  name: string
  path: string
  /** The old name, when it got a new one. */
  was?: string
}

export interface SortedFolder {
  name: string
  /** Empty for the Recycle Bin. */
  path: string
  count: number
  folders: SortedFolder[]
  files: SortedFile[]
}

const plain = (name: string): string => name.toLowerCase().replace(/[\s_-]+/g, ' ')

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true })

/** The folders the files went into, as a tree. `partsOf` splits a folder into the names to show. */
export function sortedTree(
  entries: ActivityEntry[],
  partsOf: (folder: string) => string[]
): SortedFolder[] {
  const root: SortedFolder = { name: '', path: '', count: 0, folders: [], files: [] }
  const bin: SortedFile[] = []
  for (const e of entries) {
    const from = baseName(e.from)
    if (e.kind === 'trashed' || e.kind === 'duplicate') bin.push({ name: from, path: '' })
    if (e.kind !== 'moved' || !e.to) continue
    const dir = folderOf(e.to)
    const parts = partsOf(dir)
    let at = root
    parts.forEach((name, i) => {
      let next = at.folders.find((f) => f.name.toLowerCase() === name.toLowerCase())
      if (!next) {
        let path = dir
        for (let up = parts.length - 1 - i; up > 0; up--) path = folderOf(path)
        next = { name, path, count: 0, folders: [], files: [] }
        at.folders.push(next)
      }
      next.count++
      at = next
    })
    const name = baseName(e.to)
    at.files.push({ name, path: e.to, ...(plain(name) !== plain(from) && { was: from }) })
  }
  const tidy = (f: SortedFolder): SortedFolder => {
    if (f.folders.length === 1 && !f.files.length) {
      const only = f.folders[0]
      return tidy({ ...only, name: `${f.name} › ${only.name}` })
    }
    return { ...f, folders: f.folders.map(tidy).sort(byName), files: [...f.files].sort(byName) }
  }
  const tree = root.folders.map(tidy).sort(byName)
  if (root.files.length)
    tree.push({
      name: baseName(folderOf(root.files[0].path)),
      path: folderOf(root.files[0].path),
      count: root.files.length,
      folders: [],
      files: root.files.sort(byName)
    })
  if (bin.length)
    tree.push({ name: BIN, path: '', count: bin.length, folders: [], files: bin.sort(byName) })
  return tree
}
