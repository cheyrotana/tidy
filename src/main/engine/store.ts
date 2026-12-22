import { readFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ActivityEntry, Settings } from '../../shared/types'
import { withDefaults } from './defaults'
import type { KnownFolders } from './template'

const MAX_ACTIVITY = 2000
const MAX_KEPT = 1000

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T
  } catch {
    return null
  }
}

/** Writes to a temp file first, so a crash mid-write never leaves a broken file. */
async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp'
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

interface ActivityFile {
  entries: ActivityEntry[]
  /** Paths the user moved back with Undo: Tidy leaves these alone from then on. */
  kept: string[]
}

/** Settings and the activity log, as JSON in the app's data folder. */
export class Store {
  private settingsFile: string
  private activityFile: string
  settings: Settings
  /** No settings file yet: Tidy has never been set up on this computer. */
  readonly firstRun: boolean
  private activity: ActivityFile
  private kept: Set<string>
  private saving: Promise<void> = Promise.resolve()

  constructor(dir: string, known: KnownFolders) {
    this.settingsFile = path.join(dir, 'settings.json')
    this.activityFile = path.join(dir, 'activity.json')
    const saved = readJson<Partial<Settings>>(this.settingsFile)
    this.firstRun = saved === null
    this.settings = withDefaults(saved, known)
    const a = readJson<ActivityFile>(this.activityFile)
    this.activity = {
      entries: Array.isArray(a?.entries) ? a.entries : [],
      kept: Array.isArray(a?.kept) ? a.kept : []
    }
    this.kept = new Set(this.activity.kept.map((p) => p.toLowerCase()))
  }

  // Saves run one after another so an older write never lands after a newer one.
  private queue(fn: () => Promise<void>): Promise<void> {
    this.saving = this.saving.then(fn, fn)
    return this.saving
  }

  saveSettings(next: Settings): Promise<void> {
    this.settings = next
    return this.queue(() => writeJson(this.settingsFile, this.settings))
  }

  private saveActivity(): Promise<void> {
    this.activity.entries = this.activity.entries.slice(-MAX_ACTIVITY)
    this.activity.kept = [...this.kept].slice(-MAX_KEPT)
    return this.queue(() => writeJson(this.activityFile, this.activity))
  }

  entries(limit = 200): ActivityEntry[] {
    return this.activity.entries.slice(-limit).reverse()
  }

  entry(id: string): ActivityEntry | undefined {
    return this.activity.entries.find((e) => e.id === id)
  }

  add(entries: ActivityEntry[]): Promise<void> {
    if (!entries.length) return Promise.resolve()
    this.activity.entries.push(...entries)
    return this.saveActivity()
  }

  replace(entry: ActivityEntry): Promise<void> {
    const i = this.activity.entries.findIndex((e) => e.id === entry.id)
    if (i >= 0) this.activity.entries[i] = entry
    return this.saveActivity()
  }

  keep(filePath: string): Promise<void> {
    this.kept.add(filePath.toLowerCase())
    return this.saveActivity()
  }

  isKept(filePath: string): boolean {
    return this.kept.has(filePath.toLowerCase())
  }

  flush(): Promise<void> {
    return this.saving
  }
}
