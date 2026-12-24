import { promises as fs, type Dirent } from 'original-fs'
import path from 'node:path'
import type { SizeItem, SizeLevel, SizeProgress, SizeReport } from '../../shared/types'
import { elsewhere } from './platform'

const KEEP = 60
const BIGGEST = 100
const SMALL = 1024 * 1024
const WORTH_IT = 5 * 1024 * 1024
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

const same = (a: string, b: string): boolean =>
  process.platform === 'linux' ? a === b : a.toLowerCase() === b.toLowerCase()

const under = (outer: string, p: string): boolean => {
  const rel = path.relative(outer, p)
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

class Tally {
  private big: SizeItem[] = []
  worth: SizeItem[] = []
  private floor = 0
  private types = new Map<string, { ext: string; size: number; files: number }>()

  add(dir: string, leaf: Leaf): void {
    const ext = path.extname(leaf.name).slice(1).toLowerCase()
    const type = this.types.get(ext) ?? { ext, size: 0, files: 0 }
    type.size += leaf.size
    type.files++
    this.types.set(ext, type)
    if (leaf.size >= WORTH_IT) this.worth.push(itemOf(dir, leaf))
    if (this.big.length >= BIGGEST * 2) this.trim()
    if (leaf.size > this.floor) this.big.push(itemOf(dir, leaf))
  }

  private trim(): void {
    this.big = this.big.sort((a, b) => b.size - a.size).slice(0, BIGGEST)
    this.floor = this.big[BIGGEST - 1]?.size ?? 0
  }

  drop(gone: Tally, target: string): void {
    this.big = this.big.filter((i) => !under(target, i.path))
    this.worth = this.worth.filter((i) => !under(target, i.path))
    for (const [ext, less] of gone.types) {
      const type = this.types.get(ext)
      if (!type) continue
      type.size = Math.max(0, type.size - less.size)
      type.files = Math.max(0, type.files - less.files)
      if (!type.files) this.types.delete(ext)
    }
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

const take = (total: { size: number; length: number; files: number }, x: Node | Leaf): void => {
  total.size = Math.max(0, total.size - x.size)
  total.length = Math.max(0, total.length - x.length)
  total.files = Math.max(0, total.files - (isNode(x) ? x.files : 1))
}

/** Add up a folder without following links, so nothing is counted twice or outside it. */
export async function measure(
  root: string,
  onProgress: (p: SizeProgress) => void = () => {},
  signal?: AbortSignal,
  tally?: Tally,
  locked: (folder: string) => boolean = () => false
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
      return entries.filter((e) => {
        if (!e.isDirectory() || elsewhere(path.join(dir, e.name))) return false
        if (!locked(path.join(dir, e.name))) return true
        node.blocked++
        return false
      })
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

export class Sizes {
  private measured = new Map<string, Node>()
  private tallies = new Map<string, Tally>()
  private job: AbortController | null = null
  private locked: (folder: string) => boolean = () => false

  /** `locked` folders are counted as such, and never opened. */
  async scan(
    root: string,
    onProgress?: (p: SizeProgress) => void,
    locked: (folder: string) => boolean = () => false
  ): Promise<SizeLevel> {
    this.locked = locked
    this.job?.abort()
    const job = (this.job = new AbortController())
    try {
      const tally = new Tally()
      this.measured.set(root, await measure(root, onProgress, job.signal, tally, locked))
      this.tallies.set(root, tally)
    } finally {
      if (this.job === job) this.job = null
    }
    return (await this.open(root, root))!
  }

  report(root: string): SizeReport | null {
    return this.tallies.get(root)?.report() ?? null
  }

  worth(root: string): SizeItem[] {
    return this.tallies.get(root)?.worth ?? []
  }

  covers(target: string): boolean {
    return [...this.measured.keys()].some((root) => !same(root, target) && under(root, target))
  }

  /** Call before the item is removed. The function it returns takes the item off every total. */
  async weigh(target: string): Promise<{ size: number; forget: () => void }> {
    const s = await fs.lstat(target)
    const gone = new Tally()
    const name = path.basename(target)
    const fresh = s.isDirectory()
      ? await measure(target, undefined, undefined, gone, this.locked)
      : { name, size: onDisk(s), length: s.size, mtimeMs: s.mtimeMs }
    if (!isNode(fresh)) gone.add(path.dirname(target), fresh)
    const forget = (): void => {
      for (const [root, top] of this.measured) {
        if (same(root, target) || !under(root, target)) continue
        const chain = [top]
        for (const part of path.relative(root, path.dirname(target)).split(path.sep)) {
          const next = chain
            .at(-1)!
            .items?.filter(isNode)
            .find((n) => same(n.name, part))
          if (!next) break
          chain.push(next)
        }
        const parent = chain.at(-1)!
        const known = parent.items?.find((x) => same(x.name, name))
        const was = known ?? fresh
        if (known) parent.items = parent.items!.filter((x) => x !== known)
        else if (parent.items) take(parent.rest, was)
        for (const node of chain) {
          take(node, was)
          if (isNode(was)) node.folders = Math.max(0, node.folders - was.folders - 1)
        }
        this.tallies.get(root)?.drop(gone, target)
      }
    }
    return { size: fresh.size, forget }
  }

  private again(folder: string): Promise<Node> {
    return measure(folder, undefined, undefined, undefined, this.locked)
  }

  stop(): void {
    this.job?.abort()
  }

  /** One folder of a drive that was scanned, or null when it was not. */
  async open(folder: string, from?: string): Promise<SizeLevel | null> {
    for (const [root, top] of this.measured) {
      if (from && !same(from, root)) continue
      const rel = path.relative(root, folder)
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue
      let node: Node | undefined = top
      let at = root
      for (const part of rel.split(path.sep).filter(Boolean)) {
        at = path.join(at, part)
        node = node.items?.filter(isNode).find((n) => same(n.name, part)) ?? (await this.again(at))
      }
      if (!node.items) node = await this.again(at)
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
