import {
  copyFileSync,
  mkdirSync,
  promises as fs,
  readFileSync,
  renameSync,
  writeFileSync
} from 'original-fs'
import path from 'node:path'
import type { ActivityEntry, InboxItem, Settings } from '../../shared/types'
import { withDefaults } from './defaults'
import type { KnownFolders } from './template'

const MAX_ACTIVITY = 20_000
const MAX_KEPT = 100_000
const MAX_LEFT = 2000

type Read<T> = { state: 'ok'; value: T } | { state: 'missing' | 'damaged' }

function readJson<T extends object>(file: string): Read<T> {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8').replace(/^\ufeff/, '')) as T | null
    return value && typeof value === 'object' ? { state: 'ok', value } : { state: 'damaged' }
  } catch (e) {
    return { state: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'damaged' }
  }
}

/** Writes to a temp file first, so a crash mid-write never leaves a broken file. */
async function writeJson(file: string, value: unknown, backup?: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  await fs.writeFile(tmp, JSON.stringify(value, null, backup ? 2 : 0), 'utf8')
  if (backup) await fs.copyFile(file, backup).catch(() => {})
  await fs.rename(tmp, file)
}

function setAside(file: string): void {
  try {
    renameSync(file, file.replace(/\.json$/, `.damaged-${Date.now()}.json`))
  } catch (e) {
    console.error('Could not set a damaged file aside', e)
  }
}

/** A path, and when the file there was made: a later file with the same name is another file. */
interface Mark {
  path: string
  born?: number
}
interface FileAt {
  path: string
  bornMs?: number
}

class Marks {
  private readonly at = new Map<string, Mark>()

  constructor(
    saved: unknown,
    private readonly max: number
  ) {
    if (!Array.isArray(saved)) return
    for (const m of saved as (string | Mark)[]) this.add(typeof m === 'string' ? { path: m } : m)
  }

  add(mark: Mark): void {
    const k = mark.path.toLowerCase()
    this.at.delete(k)
    this.at.set(k, mark)
  }

  has({ path: p, bornMs }: FileAt): boolean {
    const mark = this.at.get(p.toLowerCase())
    if (!mark) return false
    return mark.born === undefined || bornMs === undefined || mark.born === bornMs
  }

  list(): Mark[] {
    return [...this.at.values()].slice(-this.max)
  }
}

interface ActivityFile {
  entries: ActivityEntry[]
  /** Files the user moved back with Undo: Tidy leaves these alone from then on. */
  kept: (string | Mark)[]
}

interface WaitingFile {
  waiting: InboxItem[]
  /** Files the user chose to leave where they are. */
  left: Mark[]
  seenAt?: number
}

/** Settings, the activity log and the waiting files, as JSON in the app's data folder. */
export class Store {
  private settingsFile: string
  private settingsBackup: string
  private activityFile: string
  /** Each move as it happens, so a crash in the middle of a sort loses none of them. */
  private journalFile: string
  private journal = ''
  private waitingFile: string
  settings: Settings
  /** No settings file yet: Tidy has never been set up on this computer. */
  readonly firstRun: boolean
  /** What went wrong while reading the saved files, for telling the user. */
  readonly trouble: string | null
  private activity: ActivityEntry[]
  private byId: Map<string, ActivityEntry>
  private kept: Marks
  private left: Marks
  waiting: InboxItem[]
  /** When Tidy was last running. */
  seenAt?: number
  private saving: Promise<void> = Promise.resolve()

  constructor(dir: string, known: KnownFolders) {
    this.settingsFile = path.join(dir, 'settings.json')
    this.settingsBackup = path.join(dir, 'settings.backup.json')
    this.activityFile = path.join(dir, 'activity.json')
    this.journalFile = path.join(dir, 'activity.journal')
    this.waitingFile = path.join(dir, 'waiting.json')
    const trouble: string[] = []

    const saved = readJson<Partial<Settings>>(this.settingsFile)
    this.firstRun = saved.state === 'missing'
    if (saved.state === 'damaged') {
      setAside(this.settingsFile)
      const backup = readJson<Partial<Settings>>(this.settingsBackup)
      this.settings = withDefaults(backup.state === 'ok' ? backup.value : null, known)
      this.restore(backup.state === 'ok')
      trouble.push(
        backup.state === 'ok'
          ? 'Your settings were damaged. The last good copy is back'
          : 'Your settings were damaged and had to start over'
      )
    } else this.settings = withDefaults(saved.state === 'ok' ? saved.value : null, known)

    const log = readJson<ActivityFile>(this.activityFile)
    if (log.state === 'damaged') {
      setAside(this.activityFile)
      trouble.push('The list of sorted files was damaged, so older sorts cannot be put back')
    }
    const { entries, kept } = log.state === 'ok' ? log.value : { entries: [], kept: [] }
    this.activity = Array.isArray(entries) ? entries : []
    this.byId = new Map(this.activity.map((e) => [e.id, e]))
    this.kept = new Marks(kept, MAX_KEPT)
    this.readJournal()

    const held = readJson<WaitingFile>(this.waitingFile)
    this.waiting =
      held.state === 'ok' && Array.isArray(held.value.waiting) ? held.value.waiting : []
    this.seenAt = held.state === 'ok' ? held.value.seenAt : undefined
    this.left = new Marks(held.state === 'ok' ? held.value.left : [], MAX_LEFT)
    this.trouble = trouble.length ? trouble.join('. ') : null
  }

  private restore(fromBackup: boolean): void {
    try {
      mkdirSync(path.dirname(this.settingsFile), { recursive: true })
      if (fromBackup) copyFileSync(this.settingsBackup, this.settingsFile)
      else writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2), 'utf8')
    } catch (e) {
      console.error('Could not restore the settings', e)
    }
  }

  // Saves run one after another so an older write never lands after a newer one.
  private queue(fn: () => Promise<void>): Promise<void> {
    this.saving = this.saving.then(fn, fn)
    return this.saving
  }

  saveSettings(next: Settings): Promise<void> {
    this.settings = next
    return this.queue(() => writeJson(this.settingsFile, this.settings, this.settingsBackup))
  }

  // Only whole sorts are dropped, so putting one back always brings back all of it.
  private trim(): void {
    let from = this.activity.length - MAX_ACTIVITY
    if (from <= 0) return
    const { batch } = this.activity[from]
    while (batch && from > 0 && this.activity[from - 1].batch === batch) from--
    for (const e of this.activity.splice(0, from)) this.byId.delete(e.id)
  }

  saveActivity(): Promise<void> {
    this.trim()
    return this.queue(async () => {
      await writeJson(this.activityFile, { entries: this.activity, kept: this.kept.list() })
      await fs.rm(this.journalFile, { force: true })
    })
  }

  private readJournal(): void {
    let text: string
    try {
      text = readFileSync(this.journalFile, 'utf8')
    } catch {
      return
    }
    for (const line of text.split('\n').filter(Boolean)) {
      try {
        const { entry, kept } = JSON.parse(line) as { entry: ActivityEntry; kept?: Mark }
        const had = this.byId.get(entry.id)
        if (!had) this.push(entry)
        else if (entry.undoneAt || !had.undoneAt) Object.assign(had, entry)
        if (kept) this.kept.add(kept)
      } catch {
        // The last line can be cut short when the power goes.
      }
    }
  }

  private note(entry: ActivityEntry, kept?: Mark): void {
    const idle = !this.journal
    this.journal += JSON.stringify({ entry, kept }) + '\n'
    if (!idle) return
    this.queue(async () => {
      const lines = this.journal
      this.journal = ''
      await fs.mkdir(path.dirname(this.journalFile), { recursive: true })
      const file = await fs.open(this.journalFile, 'a')
      try {
        await file.appendFile(lines)
        await file.datasync()
      } finally {
        await file.close()
      }
    }).catch((e) => console.error('Could not note a move', e))
  }

  private push(entry: ActivityEntry): void {
    this.activity.push(entry)
    this.byId.set(entry.id, entry)
  }

  /** One file of a sort that is still going. Call `saveActivity` at the end of it. */
  log(entry: ActivityEntry): void {
    this.push(entry)
    this.note(entry)
  }

  private saveWaiting(): Promise<void> {
    return this.queue(() =>
      writeJson(this.waitingFile, {
        waiting: this.waiting,
        left: this.left.list(),
        seenAt: this.seenAt
      })
    )
  }

  setWaiting(items: InboxItem[]): Promise<void> {
    this.waiting = items
    return this.saveWaiting()
  }

  seen(at: number): Promise<void> {
    this.seenAt = at
    return this.saveWaiting()
  }

  leave(files: FileAt[]): Promise<void> {
    for (const f of files) this.left.add({ path: f.path, born: f.bornMs })
    return this.saveWaiting()
  }

  isLeft(file: FileAt): boolean {
    return this.left.has(file)
  }

  leftAlone(): Mark[] {
    return this.left.list()
  }

  entries(limit = 200): ActivityEntry[] {
    return this.activity.slice(-limit).reverse()
  }

  entry(id: string): ActivityEntry | undefined {
    return this.byId.get(id)
  }

  add(entries: ActivityEntry[]): Promise<void> {
    if (!entries.length) return Promise.resolve()
    entries.forEach((e) => this.push(e))
    return this.saveActivity()
  }

  /** Notes that a file went back, to be left alone there. Call `saveActivity` afterwards. */
  wentBack(entry: ActivityEntry, born?: number): void {
    const had = this.byId.get(entry.id)
    if (had) Object.assign(had, entry)
    const mark = { path: entry.from, born }
    this.kept.add(mark)
    this.note(entry, mark)
  }

  isKept(file: FileAt): boolean {
    return this.kept.has(file)
  }

  flush(): Promise<void> {
    return this.saving
  }
}
