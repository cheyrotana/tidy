import { existsSync, promises as fs, readFileSync } from 'original-fs'
import path from 'node:path'
import type { SearchHit } from '../../shared/types'
import { canRead, readText } from './content'
import { walkDrive } from './drive'
import { onlineOnly } from './platform'

interface Entry {
  path: string
  name: string
  size: number
  mtimeMs: number
  text: string
  online?: boolean
}

const KEEP_TEXT = 1500
const MAX_ENTRIES = 60_000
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

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'search.json')
    try {
      if (existsSync(this.file)) {
        for (const e of JSON.parse(readFileSync(this.file, 'utf8')) as Entry[])
          this.entries.set(e.path.toLowerCase(), e)
      }
    } catch {
      this.entries.clear()
    }
  }

  get size(): number {
    return this.entries.size
  }

  async add(filePath: string): Promise<void> {
    const st = await fs.stat(filePath).catch(() => null)
    if (!st?.isFile()) return
    const k = filePath.toLowerCase()
    const had = this.entries.get(k)
    // Reading a file that is only in iCloud or OneDrive would download it.
    const online = onlineOnly(st)
    if (had && had.mtimeMs === st.mtimeMs && had.size === st.size && (online || !had.online)) return
    const ext = path.extname(filePath).slice(1).toLowerCase()
    const readable = !online && canRead(ext) && st.size < 25 * 1024 * 1024
    const text = readable ? await readText(filePath, ext) : ''
    this.entries.set(k, {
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
    this.entries.delete(from.toLowerCase())
    this.entries.set(to.toLowerCase(), { ...e, path: to, name: path.basename(to) })
    this.save()
  }

  forget(filePath: string): void {
    if (this.entries.delete(filePath.toLowerCase())) this.save()
  }

  async build(roots: string[], onProgress?: (done: number) => void): Promise<void> {
    if (this.building) return
    this.building = true
    try {
      const seen = new Set<string>()
      let owed = 0
      for (const root of roots) {
        const map = await walkDrive(root).catch(() => null)
        if (!map) continue
        let done = 0
        for (const f of map.files) {
          if (seen.size >= MAX_ENTRIES) break
          const k = f.path.toLowerCase()
          seen.add(k)
          if (++done % 100 === 0) onProgress?.(seen.size)
          const had = this.entries.get(k)
          if (had && !had.online && had.mtimeMs === f.mtimeMs && had.size === f.size) continue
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
        if (inRoots(k) && !seen.has(k)) this.dirty = this.entries.delete(k)
      }
      if (this.dirty) await this.flush()
    } finally {
      this.building = false
    }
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
