import { existsSync, promises as fs, readFileSync, watch, type FSWatcher } from 'original-fs'
import path from 'node:path'
import type { SearchHit } from '../../shared/types'
import { canRead, readText } from './content'
import { keepTogether, walkDrive } from './drive'
import { builtInSkip, fileInfo } from './plan'
import { isDrive, onlineOnly } from './platform'
import { wordsOf, type Example } from './similar'

interface Entry {
  path: string
  name: string
  size: number
  mtimeMs: number
  text: string
  online?: boolean
}

const KEEP_TEXT = 4000
/** What Tidy kept before: those files are read once more. */
const KEPT_BEFORE = 1500
// Past this, files are found by name only, or the list would fill the memory.
const ALL_TEXT = 40_000_000
const MAX_ENTRIES = 150_000
const ENOUGH = 150
const FEW = 3
const PER_FOLDER = 6
const MAX_FOLDERS = 300
const SETTLE_MS = 3000
const LOOK_AGAIN_MS = 1000
const TOO_MANY = 500
const REST_SHARE = 2
const REST_MS = 50
const MAX_REST_MS = 1000

const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\-.()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')

export class SearchIndex {
  private entries = new Map<string, Entry>()
  private file: string
  private saveTimer: NodeJS.Timeout | null = null
  private dirty = false
  private saving: Promise<void> = Promise.resolve()
  building = false
  builtAt = 0
  /** There are more files than Tidy keeps in the list. */
  full = false
  private textSize = 0
  private watchers: FSWatcher[] = []
  private watched: string | null = null
  private again: NodeJS.Timeout | null = null
  private skipped: string[] = []
  private touched = new Set<string>()
  private touchTimer: NodeJS.Timeout | null = null
  private closed = false

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'search.json')
    try {
      if (existsSync(this.file)) {
        for (const e of JSON.parse(readFileSync(this.file, 'utf8')) as Entry[]) this.put(e)
      }
    } catch {
      this.entries.clear()
      this.textSize = 0
    }
  }

  private put(e: Entry): void {
    const k = e.path.toLowerCase()
    this.textSize += e.text.length - (this.entries.get(k)?.text.length ?? 0)
    this.entries.set(k, e)
  }

  private drop(k: string): boolean {
    this.textSize -= this.entries.get(k)?.text.length ?? 0
    return this.entries.delete(k)
  }

  private upToDate(st: { mtimeMs: number; size: number }, k: string, online: boolean): boolean {
    const had = this.entries.get(k)
    return (
      !!had &&
      had.mtimeMs === st.mtimeMs &&
      had.size === st.size &&
      had.text.length !== KEPT_BEFORE &&
      (online || !had.online)
    )
  }

  /** New and changed files show up in the search a few seconds later. */
  private watch(roots: string[]): void {
    const wanted = roots.join('\n')
    if (this.closed || this.watched === wanted) return
    this.watchers.splice(0).forEach((w) => w.close())
    this.watched = wanted
    // Watching a whole drive would stop Windows from ejecting it.
    for (const root of roots.filter((r) => !isDrive(r))) {
      try {
        const w = watch(root, { recursive: true, persistent: false }, (_event, name) => {
          if (name) this.touch(root, name.toString(), roots)
        })
        w.on('error', () => {
          w.close()
          this.watched = null
        })
        this.watchers.push(w)
      } catch {
        // Not there right now: the next full read finds it.
        this.watched = null
      }
    }
    // A file that arrives just before watching starts is never reported, and on a Mac just after.
    this.again = setTimeout(() => {
      this.build(roots).catch((e) => console.error('Could not read files', e))
    }, LOOK_AGAIN_MS)
    this.again.unref()
  }

  private wanted(root: string, rel: string): boolean {
    const full = path.join(root, rel).toLowerCase()
    if (this.skipped.some((s) => full.startsWith(s))) return false
    const folders = rel.split(path.sep)
    const name = folders.pop()!
    return (
      !builtInSkip(fileInfo(name, '', 0, 0), { skipShortcuts: false }) &&
      folders.every((f) => !/^[.$]/.test(f) && !keepTogether(f, []))
    )
  }

  private touch(root: string, rel: string, roots: string[]): void {
    if (!this.wanted(root, rel) || this.touched.size > TOO_MANY) return
    this.touched.add(path.join(root, rel))
    this.touchTimer ??= setTimeout(() => {
      this.touchTimer = null
      const paths = [...this.touched]
      this.touched.clear()
      this.readAgain(paths, roots).catch((e) => console.error('Could not read new files', e))
    }, SETTLE_MS)
  }

  private async readAgain(paths: string[], roots: string[]): Promise<void> {
    if (paths.length > TOO_MANY) return this.build(roots)
    for (const p of paths) {
      if (this.closed) return
      if (await fs.stat(p).catch(() => null)) await this.add(p)
      else this.forget(p)
    }
  }

  close(): void {
    this.closed = true
    this.watchers.splice(0).forEach((w) => w.close())
    if (this.touchTimer) clearTimeout(this.touchTimer)
    if (this.again) clearTimeout(this.again)
  }

  get size(): number {
    return this.entries.size
  }

  async add(filePath: string): Promise<void> {
    const st = await fs.stat(filePath).catch(() => null)
    if (!st?.isFile()) return
    const k = filePath.toLowerCase()
    // Reading a file that is only in iCloud or OneDrive would download it.
    const online = onlineOnly(st)
    if (this.upToDate(st, k, online)) return
    if (!this.entries.has(k) && this.entries.size >= MAX_ENTRIES) {
      this.full = true
      return
    }
    const ext = path.extname(filePath).slice(1).toLowerCase()
    const readable =
      !online && canRead(ext) && st.size < 25 * 1024 * 1024 && this.textSize < ALL_TEXT
    const text = readable ? await readText(filePath, ext) : ''
    this.put({
      path: filePath,
      name: path.basename(filePath),
      size: st.size,
      mtimeMs: st.mtimeMs,
      text: text.replace(/\s+/g, ' ').trim().slice(0, KEEP_TEXT),
      ...(online && { online })
    })
    this.save()
  }

  moved(from: string, to: string): void {
    const e = this.entries.get(from.toLowerCase())
    if (!e) return void this.add(to)
    this.drop(from.toLowerCase())
    this.put({ ...e, path: to, name: path.basename(to) })
    this.save()
  }

  forget(filePath: string): void {
    if (this.drop(filePath.toLowerCase())) this.save()
  }

  async build(roots: string[], onProgress?: (done: number) => void): Promise<void> {
    if (this.building || this.closed) return
    if (this.again) clearTimeout(this.again)
    this.building = true
    try {
      const seen = new Set<string>()
      const skipped: string[] = []
      let more = false
      let owed = 0
      for (const root of roots) {
        if (this.closed) return
        const map = await walkDrive(root, { maxFiles: MAX_ENTRIES }).catch(() => null)
        if (!map) continue
        skipped.push(...map.skipped.map((s) => s.path.toLowerCase() + path.sep))
        more ||= map.partial
        let done = 0
        for (const f of map.files) {
          if (this.closed) return
          if (seen.size >= MAX_ENTRIES) {
            more = true
            break
          }
          const k = f.path.toLowerCase()
          seen.add(k)
          if (++done % 100 === 0) onProgress?.(seen.size)
          if (this.upToDate(f, k, false)) continue
          const started = performance.now()
          await this.add(f.path)
          owed += (performance.now() - started) * REST_SHARE
          if (owed < REST_MS) continue
          await new Promise((r) => setTimeout(r, Math.min(owed, MAX_REST_MS)))
          owed = 0
        }
      }
      const inRoots = (p: string): boolean =>
        roots.some((r) => p.startsWith(r.toLowerCase().replace(/[\\/]+$/, '') + path.sep))
      for (const k of [...this.entries.keys()]) {
        if (inRoots(k) && !seen.has(k)) this.dirty = this.drop(k)
      }
      this.full = more
      this.skipped = skipped
      this.builtAt = Date.now()
      this.watch(roots)
      if (this.dirty) await this.flush()
    } finally {
      this.building = false
    }
  }

  examples(homeOf: (folder: string) => string | null): Example[] {
    const byHome = new Map<string, Entry[]>()
    for (const e of this.entries.values()) {
      if (e.text.length < ENOUGH) continue
      const home = homeOf(path.dirname(e.path))
      if (!home) continue
      const list = byHome.get(home)
      if (list) list.push(e)
      else byHome.set(home, [e])
    }
    return [...byHome]
      .filter(([, list]) => list.length >= FEW)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, MAX_FOLDERS)
      .flatMap(([label, list]) =>
        list
          .sort((a, b) => b.mtimeMs - a.mtimeMs)
          .slice(0, PER_FOLDER)
          .map((e) => ({ label, words: wordsOf(e.text, 150) }))
      )
  }

  search(query: string, limit = 50): SearchHit[] {
    const words = fold(query).trim().split(' ').filter(Boolean)
    if (!words.length) return []
    const hits: (SearchHit & { score: number })[] = []
    for (const e of this.entries.values()) {
      const name = fold(e.name)
      const text = fold(e.text)
      let score = 0
      let all = true
      for (const w of words) {
        const inName = name.includes(w)
        const inText = !inName && text.includes(w)
        if (!inName && !inText) {
          all = false
          break
        }
        score += inName ? 10 : 3
      }
      if (!all) continue
      score += e.mtimeMs / 1e13
      hits.push({
        path: e.path,
        name: e.name,
        folder: path.dirname(e.path),
        size: e.size,
        mtimeMs: e.mtimeMs,
        snippet: snippet(e.text, words),
        score
      })
    }
    return hits
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((h) => ({
        path: h.path,
        name: h.name,
        folder: h.folder,
        size: h.size,
        mtimeMs: h.mtimeMs,
        snippet: h.snippet
      }))
  }

  private save(): void {
    this.dirty = true
    if (this.saveTimer) return
    this.saveTimer = setTimeout(
      () => {
        this.saveTimer = null
        this.flush().catch((e) => console.error('Could not save the search list', e))
      },
      this.building ? 60_000 : 2000
    )
  }

  // One after another: two saves at once would share one temp file.
  flush(): Promise<void> {
    const write = (): Promise<void> => this.write()
    this.saving = this.saving.then(write, write)
    return this.saving
  }

  private async write(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.dirty = false
    const tmp = `${this.file}.tmp`
    await fs.mkdir(path.dirname(this.file), { recursive: true })
    await fs.writeFile(tmp, JSON.stringify([...this.entries.values()]))
    await fs.rename(tmp, this.file)
  }
}

function snippet(text: string, words: string[]): string {
  if (!text) return ''
  const lower = fold(text)
  const at = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0), Infinity)
  if (at === Infinity) return text.slice(0, 120)
  const start = Math.max(0, at - 50)
  return (start ? '…' : '') + text.slice(start, start + 140).trim() + '…'
}
