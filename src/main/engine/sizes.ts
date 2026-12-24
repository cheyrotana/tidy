import { promises as fs, type Dirent } from 'node:fs'
import path from 'node:path'
import type { SizeItem, SizeLevel, SizeProgress, SizeReport } from '../../shared/types'

const KEEP = 60
const BIGGEST = 100
const SMALL = 1024 * 1024
const AT_ONCE = 24
const REPORT_MS = 150

interface Node {
  name: string
  size: number
  length: number
  files: number
  folders: number
  mtimeMs: number
  blocked: number
  /** Missing when the folder is small: its contents are read again if it is opened. */
  items?: (Node | Leaf)[]
  rest: SizeLevel['rest']
}
interface Leaf {
  name: string
  size: number
  length: number
  mtimeMs: number
}
const isNode = (x: Node | Leaf): x is Node => 'files' in x

const LARGEST_CLUSTER = 2 * 1024 * 1024

// An online-only cloud file takes no space. For tiny files kept in its own index, Windows can
// report a random number of blocks, so an impossible one is not believed.
export function onDisk(s: { size: number; blocks?: number }): number {
  if (s.blocks === undefined) return s.size
  const taken = s.blocks * 512
  return taken > s.size + LARGEST_CLUSTER ? s.size : taken
}

class Tally {
  private big: SizeItem[] = []
  private floor = 0
  private types = new Map<string, { ext: string; size: number; files: number }>()

  add(dir: string, leaf: Leaf): void {
    const ext = path.extname(leaf.name).slice(1).toLowerCase()
    const type = this.types.get(ext) ?? { ext, size: 0, files: 0 }
    type.size += leaf.size
    type.files++
    this.types.set(ext, type)
    if (this.big.length >= BIGGEST * 2) this.trim()
    if (leaf.size > this.floor) this.big.push(itemOf(dir, leaf))
  }

  private trim(): void {
    this.big = this.big.sort((a, b) => b.size - a.size).slice(0, BIGGEST)
    this.floor = this.big[BIGGEST - 1]?.size ?? 0
  }

  report(): SizeReport {
    this.trim()
    return { biggest: this.big, types: [...this.types.values()].sort((a, b) => b.size - a.size) }
  }
}

const itemOf = (dir: string, x: Node | Leaf): SizeItem => ({
  name: x.name,
  path: path.join(dir, x.name),
  size: x.size,
  length: x.length,
  files: isNode(x) ? x.files : 1,
  folders: isNode(x) ? x.folders : 0,
  mtimeMs: x.mtimeMs,
  folder: isNode(x)
})

/** Add up a folder without following links, so nothing is counted twice or outside it. */
export async function measure(
  root: string,
  onProgress: (p: SizeProgress) => void = () => {},
  signal?: AbortSignal,
  tally?: Tally
): Promise<Node> {
  let running = 0
  // Last in, first out: finishes folders it has started, which keeps memory low on big drives.
  const queue: (() => void)[] = []
  const slot = async <T>(job: () => Promise<T>): Promise<T> => {
    if (running >= AT_ONCE) await new Promise<void>((r) => queue.push(r))
    else running++
    try {
      return await job()
    } finally {
      const next = queue.pop()
      if (next) next()
      else running--
    }
  }
  let files = 0
  let bytes = 0
  let told = 0

  const walk = async (dir: string, name: string): Promise<Node> => {
    const node: Node = {
      name,
      size: 0,
      length: 0,
      files: 0,
      folders: 0,
      mtimeMs: 0,
      blocked: 0,
      rest: { size: 0, length: 0, files: 0 }
    }
    const found: (Node | Leaf)[] = []
    const dirs = await slot(async () => {
      signal?.throwIfAborted()
      let entries: Dirent[]
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        node.blocked = 1
        return []
      }
      const plain = entries.filter((e) => e.isFile())
      for (let i = 0; i < plain.length; i += 64) {
        signal?.throwIfAborted()
        await Promise.all(
          plain.slice(i, i + 64).map(async (e) => {
            const s = await fs.lstat(path.join(dir, e.name)).catch(() => null)
            if (!s) return
            const size = onDisk(s)
            const leaf = { name: e.name, size, length: s.size, mtimeMs: s.mtimeMs }
            found.push(leaf)
            tally?.add(dir, leaf)
            node.size += size
            node.length += s.size
            node.mtimeMs = Math.max(node.mtimeMs, s.mtimeMs)
            node.files++
            files++
            bytes += size
          })
        )
      }
      if (Date.now() - told > REPORT_MS) {
        told = Date.now()
        onProgress({ root, files, bytes, folder: dir })
      }
      return entries.filter((e) => e.isDirectory())
    })
    for (const child of await Promise.all(dirs.map((e) => walk(path.join(dir, e.name), e.name)))) {
      found.push(child)
      node.size += child.size
      node.length += child.length
      node.files += child.files
      node.folders += child.folders + 1
      node.mtimeMs = Math.max(node.mtimeMs, child.mtimeMs)
      node.blocked += child.blocked
    }
    if (node.size >= SMALL || dir === root) {
      found.sort((a, b) => b.size - a.size)
      let kept = 0
      node.items = found.filter((x) => {
        if (isNode(x) || kept++ < KEEP) return true
        node.rest.size += x.size
        node.rest.length += x.length
        node.rest.files++
        return false
      })
    }
    return node
  }
  return walk(root, root)
}

const same = (a: string, b: string): boolean =>
  process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase()

export class Sizes {
  private measured = new Map<string, Node>()
  private reports = new Map<string, SizeReport>()
  private job: AbortController | null = null

  async scan(root: string, onProgress?: (p: SizeProgress) => void): Promise<SizeLevel> {
    this.job?.abort()
    const job = (this.job = new AbortController())
    try {
      const tally = new Tally()
      this.measured.set(root, await measure(root, onProgress, job.signal, tally))
      this.reports.set(root, tally.report())
    } finally {
      if (this.job === job) this.job = null
    }
    return (await this.open(root))!
  }

  report(root: string): SizeReport | null {
    return this.reports.get(root) ?? null
  }

  stop(): void {
    this.job?.abort()
  }

  /** One folder of a drive that was scanned, or null when it was not. */
  async open(folder: string): Promise<SizeLevel | null> {
    for (const [root, top] of this.measured) {
      const rel = path.relative(root, folder)
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue
      let node: Node | undefined = top
      let at = root
      for (const part of rel.split(path.sep).filter(Boolean)) {
        at = path.join(at, part)
        node = node.items?.filter(isNode).find((n) => same(n.name, part)) ?? (await measure(at))
      }
      if (!node.items) node = await measure(at)
      return {
        root,
        path: at,
        size: node.size,
        length: node.length,
        files: node.files,
        folders: node.folders,
        mtimeMs: node.mtimeMs,
        blocked: node.blocked,
        rest: node.rest,
        items: (node.items ?? []).map((x) => itemOf(at, x))
      }
    }
    return null
  }
}
