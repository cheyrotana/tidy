import path from 'node:path'
import type { WordList } from '../../shared/types'
import type { DriveIndex, FolderNode } from './drive'

export interface Existing {
  topics: WordList[]
  topicHome(topic: string): string | null
  place(topic: string | null, type: string | null): string | null
  kindHome(names: string[]): string | null
}

const MAX_DEPTH = 4

export function sameName(name: string): string {
  const n = name
    .normalize('NFC')
    .toLowerCase()
    .replace(/^\s*\d+[\s.)_-]+(?=\p{L})/u, '')
    .replace(/[\s_-]+/g, '')
  return n.length >= 3 && n.endsWith('s') ? n.slice(0, -1) : n
}

export function initials(name: string): string | null {
  const words = name
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w !== 'and' && w !== 'of')
  return words.length > 1 ? words.map((w) => w[0]).join('') : null
}

const within = (parent: string, p: string): boolean =>
  (p.toLowerCase() + path.sep).startsWith(
    parent.toLowerCase() + (parent.endsWith(path.sep) ? '' : path.sep)
  )

export function existingFolders(
  indexes: DriveIndex[],
  sortTo: string,
  types: WordList[],
  plain: (name: string) => boolean
): Existing {
  const typeNames = new Set(types.map((t) => sameName(t.name)))
  const preferred = (p: string): number => (within(sortTo, p) ? 0 : 1)
  const byName = new Map<string, FolderNode[]>()
  const children = new Map<string, FolderNode[]>()
  const topicFolders = new Set<string>()
  const topics = new Map<string, WordList>()
  for (const index of indexes) {
    for (const home of index.homes.values())
      if (!plain(path.basename(home))) topicFolders.add(home.toLowerCase())
    for (const t of index.topics) {
      const k = sameName(t.name)
      if (!plain(t.name) && !typeNames.has(k) && !topics.has(k)) topics.set(k, t)
    }
    for (const f of [...index.byName.values()].flat()) {
      if (f.inDump || index.projectAreas.some((a) => within(a, f.path))) continue
      const parent = path.dirname(f.path).toLowerCase()
      children.set(parent, [...(children.get(parent) ?? []), f])
      if (f.depth > MAX_DEPTH) continue
      const k = sameName(f.name)
      byName.set(k, [...(byName.get(k) ?? []), f])
    }
  }
  for (const list of byName.values())
    list.sort(
      (a, b) =>
        preferred(a.path) - preferred(b.path) ||
        Number(b.docs > 0) - Number(a.docs > 0) ||
        a.depth - b.depth ||
        b.newest - a.newest
    )

  const topicHome = (topic: string): string | null => {
    const short = initials(topic)
    const hit =
      byName.get(sameName(topic))?.[0] ?? (short ? byName.get(sameName(short))?.[0] : undefined)
    return hit?.path ?? null
  }

  const inTopic = (p: string): boolean => {
    for (let q = path.dirname(p); ; q = path.dirname(q)) {
      if (topicFolders.has(q.toLowerCase())) return true
      if (path.dirname(q) === q) return false
    }
  }

  const place = (topic: string | null, type: string | null): string | null => {
    if (!topic) {
      const words = types.find((t) => t.name === type)?.keywords ?? []
      const folders = (type ? [type, ...words] : []).flatMap((n) => byName.get(sameName(n)) ?? [])
      return folders.find((f) => !inTopic(f.path))?.path ?? null
    }
    const home = topicHome(topic)
    if (!home || !type) return home
    const kids = children.get(home.toLowerCase()) ?? []
    const child = kids.find((f) => sameName(f.name) === sameName(type))
    if (child) return child.path
    return kids.some((f) => typeNames.has(sameName(f.name))) ? path.join(home, type) : home
  }

  const top = path.resolve(sortTo).toLowerCase()
  const kindHome = (names: string[]): string | null =>
    names
      .flatMap((n) => byName.get(sameName(n)) ?? [])
      .find((f) => path.dirname(f.path).toLowerCase() === top)?.path ?? null

  return { topics: [...topics.values()], topicHome, place, kindHome }
}
