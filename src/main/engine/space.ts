import { promises as fs } from 'original-fs'
import path from 'node:path'
import type { FileInfo, SpaceScan } from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { APP_SAVE_FOLDERS, type DriveMap, isDump } from './drive'
import { hashFile } from './execute'
import { isFinderNote } from './platform'

const DAY = 24 * 60 * 60 * 1000
const MB = 1024 * 1024

function inDump(root: string, folder: string): boolean {
  const rel = path.relative(root, folder)
  return !rel || rel.split(path.sep).some((p) => isDump(p))
}

function keepOrder(rootOf: (f: FileInfo) => string): (a: FileInfo, b: FileInfo) => number {
  const copyMark = (n: string): number => (/\(\d+\)|copy|kopie|\s-\s?copy/i.test(n) ? 1 : 0)
  return (a, b) =>
    Number(inDump(rootOf(a), a.folder)) - Number(inDump(rootOf(b), b.folder)) ||
    copyMark(a.name) - copyMark(b.name) ||
    a.name.length - b.name.length ||
    a.mtimeMs - b.mtimeMs
}

export async function findDuplicates(
  rootOf: (f: FileInfo) => string,
  files: FileInfo[],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<SpaceScan['duplicates']> {
  const bySize = new Map<number, FileInfo[]>()
  for (const f of files) {
    if (f.size < 1 || f.online) continue
    bySize.set(f.size, [...(bySize.get(f.size) ?? []), f])
  }
  const candidates = [...bySize.values()].filter((g) => g.length > 1)
  const total = candidates.reduce((n, g) => n + g.length, 0)
  let done = 0
  const groups: SpaceScan['duplicates'] = []
  for (const group of candidates) {
    const byHash = new Map<string, FileInfo[]>()
    for (const f of group) {
      signal?.throwIfAborted()
      const h = await hashFile(f.path, signal).catch(() => null)
      done++
      if (done % 20 === 0) onProgress?.(done, total)
      if (h) byHash.set(h, [...(byHash.get(h) ?? []), f])
    }
    for (const same of byHash.values()) {
      if (same.length < 2) continue
      const [keep, ...extra] = [...same].sort(keepOrder(rootOf))
      groups.push({ keep: keep.path, extra, size: keep.size })
    }
  }
  return groups.sort((a, b) => b.size * b.extra.length - a.size * a.extra.length)
}

export function versionKey(name: string): string {
  const { base, ext, suffix } = splitName(name)
  const marks =
    /([\s_-]*(\(\d+\)|\[\d+\]|copy( \d+)?|kopie|final( final)*|v\d+(\.\d+)*|version\s*\d+|rev(ised)?\s*\d*|new|latest|edited|updated|draft\s*\d*|old|\d{4}[-_.]\d{2}[-_.]\d{2}|signed))+$/i
  let b = base.trim()
  for (let i = 0; i < 4; i++) b = b.replace(marks, '').trim()
  return `${b.toLowerCase().replace(/[\s_-]+/g, ' ')}${suffix || '.' + ext}`.toLowerCase()
}

export function findVersions(files: FileInfo[], copies: Set<string>): SpaceScan['versions'] {
  const groups = new Map<string, FileInfo[]>()
  for (const f of files) {
    if (copies.has(f.path)) continue
    const kind = categoryOf(f.name, f.ext)
    if (!['pdfs', 'documents', 'slides', 'spreadsheets', 'design'].includes(kind)) continue
    if (path.basename(f.folder).toLowerCase() === 'older versions') continue
    const k = `${f.folder.toLowerCase()}|${versionKey(f.name)}`
    groups.set(k, [...(groups.get(k) ?? []), f])
  }
  const out: SpaceScan['versions'] = []
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const [keep, ...older] = [...g].sort((a, b) => b.mtimeMs - a.mtimeMs)
    out.push({ keep: keep.path, older, to: path.join(keep.folder, 'Older versions') })
  }
  return out.sort((a, b) => b.older.length - a.older.length)
}

export function findEmpty(map: DriveMap): string[] {
  const skipped = map.skipped.map((s) => s.path.toLowerCase() + path.sep)
  const keep = new Set(APP_SAVE_FOLDERS.map((n) => n.toLowerCase()))
  return map.folders
    .filter((f) => f.files === 0 && !keep.has(f.name.toLowerCase()) && !isDump(f.name))
    .filter((f) => !skipped.some((s) => s.startsWith(f.path.toLowerCase() + path.sep)))
    .sort((a, b) => b.depth - a.depth || a.path.localeCompare(b.path))
    .map((f) => f.path)
}

export function findOldInstallers(files: FileInfo[], now: number): FileInfo[] {
  return files
    .filter((f) => categoryOf(f.name, f.ext) === 'installers' && now - f.mtimeMs > 30 * DAY)
    .sort((a, b) => b.size - a.size)
}

export function findBig(rootOf: (f: FileInfo) => string, files: FileInfo[]): FileInfo[] {
  return files
    .filter((f) => f.size >= 500 * MB && inDump(rootOf(f), f.folder))
    .sort((a, b) => b.size - a.size)
    .slice(0, 30)
}

export async function stillEmpty(dir: string): Promise<boolean> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null)
  if (!entries) return false
  for (const e of entries) {
    if (e.isFile() && isFinderNote(e.name)) continue
    if (!e.isDirectory()) return false
    if (!(await stillEmpty(path.join(dir, e.name)))) return false
  }
  return true
}
