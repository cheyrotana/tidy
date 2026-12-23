import { promises as fs, type Dirent } from 'node:fs'
import path from 'node:path'
import type { SizeItem, SizeLevel, SizeProgress } from '../../shared/types'

const KEEP = 60
const SMALL = 1024 * 1024
const AT_ONCE = 24
const REPORT_MS = 150

interface Node {
  name: string
  size: number
  files: number
  blocked: number
  /** Missing when the folder is small: its contents are read again if it is opened. */
  items?: (Node | Leaf)[]
  rest: { size: number; files: number }
}
interface Leaf {
  name: string
  size: number
}
const isNode = (x: Node | Leaf): x is Node => 'files' in x

/** Space really taken on the disk, so an online-only cloud file counts as nothing. */
const onDisk = (s: { size: number; blocks?: number }): number =>
  s.blocks === undefined ? s.size : s.blocks * 512

/** Add up a folder without following links, so nothing is counted twice or outside it. */
export async function measure(
  root: string,
  onProgress: (p: SizeProgress) => void = () => {},
  signal?: AbortSignal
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
    const node: Node = { name, size: 0, files: 0, blocked: 0, rest: { size: 0, files: 0 } }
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
            found.push({ name: e.name, size })
            node.size += size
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
      node.files += child.files
      node.blocked += child.blocked
    }
    if (node.size >= SMALL || dir === root) {
      found.sort((a, b) => b.size - a.size)
      node.items = found.slice(0, KEEP)
      for (const x of found.slice(KEEP)) {
        node.rest.size += x.size
        node.rest.files += isNode(x) ? x.files : 1
      }
    }
    return node
  }
  return walk(root, root)
}

const same = (a: string, b: string): boolean =>
  process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase()

export class Sizes {
  private measured = new Map<string, Node>()
  private job: AbortController | null = null

  async scan(root: string, onProgress?: (p: SizeProgress) => void): Promise<SizeLevel> {
    this.job?.abort()
    const job = (this.job = new AbortController())
    try {
      this.measured.set(root, await measure(root, onProgress, job.signal))
    } finally {
      if (this.job === job) this.job = null
    }
    return (await this.open(root))!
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
        files: node.files,
        blocked: node.blocked,
        rest: node.rest,
        items: (node.items ?? []).map((x): SizeItem => ({
          name: x.name,
          path: path.join(at, x.name),
          size: x.size,
          files: isNode(x) ? x.files : 1,
          folder: isNode(x)
        }))
      }
    }
    return null
  }
}
