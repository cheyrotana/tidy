import { randomUUID } from 'node:crypto'
import { promises as fs, statSync } from 'original-fs'
import path from 'node:path'
import type {
  ActivityEntry,
  Category,
  DriveProgress,
  Undone,
  DriveScan,
  FileInfo,
  SearchHit,
  SpaceScan,
  InboxItem,
  Plan,
  Rule,
  RuleTestResult,
  Settings,
  Shelf,
  Status
} from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { BUILT_IN, isBuiltIn } from '../../shared/planIds'
import { Executor } from './execute'
import { builtInSkip, fileInfo, planFile } from './plan'
import { betterName, canRead, classify, readText, unclearName } from './content'
import {
  APP_SAVE_FOLDERS,
  indexDrive,
  isDump,
  keepTogether,
  planDrive,
  planOnDrive,
  walkDrive,
  type DriveIndex
} from './drive'
import {
  findBig,
  findDuplicates,
  findEmpty,
  findOldInstallers,
  findVersions,
  stillEmpty
} from './space'
import { setOcr } from './ocr'
import { existingFolders, type Existing } from './existing'
import { learn, recall } from './learn'
import { smartName } from './naming'
import {
  allTypes,
  fitsBeside,
  organize,
  plainFolder,
  plainWords,
  STANDALONE,
  sureBeside,
  type Doc
} from './organize'
import { takenAt } from './dates'
import { BIN, isDrive, isMac, onlineOnly } from './platform'
import { trainer, wordsOf, type Example } from './similar'
import { SearchIndex } from './search'
import { Store } from './store'
import { destinationFolder, type KnownFolders } from './template'
import { FolderWatcher } from './watcher'

const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const MB = 1024 * 1024
const LOOK_FOR = 20_000
const REFRESH = 10 * MINUTE

export interface TidyDeps {
  known: KnownFolders
  dataDir: string
  sortTo?: string
  drives?(): Promise<string[]>
  /** False on a Mac that would ask the user about each folder Tidy opens. */
  fullAccess?(): Promise<boolean>
  trash(filePath: string): Promise<void>
  notify(title: string, body: string): void
  /** Something the window shows has changed. */
  changed(): void
  setRunAtLogin(enabled: boolean): void
}

const TAKEN = new Set<Category>(['images', 'screenshots', 'videos'])

const key = (p: string): string => path.resolve(p).toLowerCase()

/** Folders Tidy refuses to watch: sorting them would do real damage. */
export function unsafeFolder(folder: string, known: KnownFolders): string | null {
  const p = path.resolve(folder)
  if (path.dirname(p) === p) {
    // Other drives are fine (programs and code on them are left alone); the Windows drive is not.
    return key(p) === key(path.parse(known.home).root)
      ? 'Tidy will not sort the whole system drive. Pick a folder on it, or another drive.'
      : null
  }
  if (key(p) === key(known.home))
    return 'Tidy will not sort your whole user folder. Pick Downloads or Desktop instead.'
  const lower = p.toLowerCase()
  if (/^[a-z]:\\(windows|program files|program files \(x86\)|programdata)(\\|$)/.test(lower)) {
    return 'Tidy will not sort system folders.'
  }
  // App data is off limits, except the temp folder (nothing there depends on its layout).
  const appData =
    /[\\/]appdata([\\/]|$)/.test(lower) && !/[\\/]appdata[\\/]local[\\/]temp([\\/]|$)/.test(lower)
  // iCloud Drive and other cloud folders live inside a Mac's Library, but hold the user's own files.
  // A home folder can also be on another disk.
  const home = key(known.home) + '/library'
  const inLibrary =
    /^\/users\/[^/]+\/library(\/.*)?$/.exec(lower) ??
    (path.sep === '/' && (lower + '/').startsWith(home + '/')
      ? [lower, lower.slice(home.length)]
      : null)
  const macLibrary =
    !!inLibrary && !/^\/(mobile documents|cloudstorage)\/./.test(inLibrary[1] ?? '')
  const macSystem =
    /^\/(usr|bin|sbin|etc|opt|dev|private|system|library|applications|var)(\/|$)/.test(lower) ||
    /^\/(users|volumes)$/.test(lower)
  if (appData || macLibrary || macSystem) {
    return 'Tidy will not sort app or system folders.'
  }
  return null
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

const listsOf = (s: Settings): string => JSON.stringify([s.topics, s.types])

/** Everything that decides where a file goes. */
const sortingOf = (s: Settings): string =>
  JSON.stringify([
    s.rules,
    s.topics,
    s.types,
    s.learned,
    s.folders,
    s.contentSort,
    s.contentFolder,
    s.sortTo,
    s.betterNames,
    s.readScans,
    s.skipShortcuts
  ])

function startOfDay(now: number): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Reports each finished file, but not more often than a window can show. */
function counter(total: number, progress: (p: DriveProgress) => void): () => void {
  let count = 0
  let last = 0
  if (total) progress({ stage: 'reading', count, total })
  return () => {
    count++
    if (count < total && Date.now() - last < 50) return
    last = Date.now()
    progress({ stage: 'reading', count, total })
  }
}

export class Tidy {
  readonly store: Store
  private executor: Executor
  private watcher: FolderWatcher
  private inboxItems = new Map<string, InboxItem>()
  private problems = new Map<string, string>()
  /** Files Tidy itself just put somewhere: their watcher events are ignored. */
  private placed = new Map<string, number>()
  private working = new Set<string>()
  /** Moves run one after another, so sorting and putting back never touch the same files. */
  private turn: Promise<unknown> = Promise.resolve()
  private replans = 0
  private notes: string[] = []
  private noteTimer: NodeJS.Timeout | null = null
  private sweepTimers: NodeJS.Timeout[] = []
  /** What each sorted drive looks like, for filing new files into its folders. */
  private drives = new Map<string, { index: DriveIndex; at: number }>()
  private layouts = new Map<string, { index: DriveIndex; at: number }>()
  /** App save folder -> the watched folder it sits in. */
  private appParent = new Map<string, string>()
  private ready: boolean
  private stopped = false
  private shelf: { at: number; built: number; examples: Example[] } | null = null
  readonly search: SearchIndex

  constructor(
    private readonly deps: TidyDeps,
    private readonly now: () => number = Date.now
  ) {
    this.store = new Store(deps.dataDir, deps.known)
    this.ready = !this.store.firstRun
    for (const item of this.store.waiting) this.inboxItems.set(key(item.plan.file.path), item)
    this.search = new SearchIndex(deps.dataDir)
    this.executor = new Executor(
      { trash: deps.trash, now, id: randomUUID },
      () => this.store.settings
    )
    this.watcher = new FolderWatcher(
      (file, folder) => void this.arrived(file, folder),
      (folder, error) => {
        if (error) this.problems.set(folder, error)
        else this.problems.delete(folder)
        deps.changed()
      }
    )
  }

  get settings(): Settings {
    return this.store.settings
  }

  /** False until the user has finished the welcome screen: nothing is touched before that. */
  get isSetUp(): boolean {
    return this.ready
  }

  start(): void {
    this.configure()
    if (this.store.trouble) this.deps.notify('Tidy', this.store.trouble)
    void this.dropMissing()
      .then(() => this.offerArrived(this.store.seenAt))
      .catch((e) => console.error('Could not look for new files', e))
      .finally(() => this.seen())
    // Rules with "older than N days" are checked a minute after start, then hourly.
    const sweep = (): void => void this.sweepAgeRules()
    const read = (): void => {
      if (this.ready) void this.readForSearch()
    }
    this.sweepTimers = [
      setTimeout(sweep, 60_000),
      setInterval(sweep, HOUR),
      setInterval(() => this.seen(), 5 * MINUTE),
      setTimeout(read, this.search.size ? 30_000 : 2_000),
      setInterval(read, 6 * HOUR)
    ]
  }

  private seen(): void {
    if (this.stopped) return
    this.store.seen(this.now()).catch((e) => console.error('Could not save the time', e))
  }

  /** Files that landed in a watched folder while Tidy was closed wait for a yes. */
  private async offerArrived(since: number | undefined): Promise<void> {
    if (!since || !this.sorting()) return
    let found = 0
    for (const { dir, home } of this.waitingIn()) {
      for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
        const full = path.join(dir, name)
        const st = await fs.stat(full).catch(() => null)
        if (!st?.isFile() || Math.max(st.birthtimeMs, st.ctimeMs) <= since) continue
        const file = await this.infoFor(full, home)
        if (!file || this.inboxItems.has(key(full)) || this.store.isLeft(file)) continue
        const plan = await this.decide(file, 'new')
        if (plan.kind === 'none' || this.working.has(key(full))) continue
        this.inboxItems.set(key(full), { plan, addedAt: this.now(), origin: 'new' })
        found++
      }
    }
    if (!found) return
    this.saveInbox()
    if (this.settings.notify)
      this.deps.notify(
        'Tidy',
        `${found} file${found === 1 ? '' : 's'} arrived while Tidy was closed`
      )
    this.deps.changed()
  }

  private async readForSearch(): Promise<void> {
    await this.search.build(this.searchRoots(await this.mayLookAround()))
    if (!this.stopped) this.watcher.lookAgain()
  }

  private async mayLookAround(): Promise<boolean> {
    return (await this.deps.fullAccess?.()) ?? true
  }

  /** With `around` false: only the folders the user has sorted. */
  searchRoots(around = true): string[] {
    const sorted = this.sortTo()
    const used = around || this.undoable().length > 0
    const drives = this.settings.folders.filter((f) => f.enabled && f.drive).map((f) => f.drive!)
    const all = [
      ...drives,
      ...this.watchedFolders(),
      ...(around ? [this.deps.known.documents, this.deps.known.desktop] : []),
      ...(isDrive(sorted) || !used ? [] : [sorted])
    ]
    const unique = [...new Map(all.map((r) => [key(r), r])).values()]
    return unique.filter(
      (r) => !unique.some((o) => o !== r && (key(r) + path.sep).startsWith(key(o) + path.sep))
    )
  }

  find(query: string): { hits: SearchHit[]; indexed: number; building: boolean; full: boolean } {
    if (this.ready && this.now() - this.search.builtAt > REFRESH)
      void this.readForSearch().catch((e) => console.error('Could not read files', e))
    return {
      full: this.search.full,
      hits: this.search.search(query),
      indexed: this.search.size,
      building: this.search.building
    }
  }

  async stop(): Promise<void> {
    if (this.stopped) return
    this.watcher.close()
    this.sweepTimers.forEach(clearTimeout)
    if (this.noteTimer) clearTimeout(this.noteTimer)
    this.search.close()
    await this.turn
    this.seen()
    this.stopped = true
    await Promise.all([this.store.flush(), this.search.flush()])
  }

  private inTurn<T>(job: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(job)
    this.turn = mine.catch(() => {})
    return mine
  }

  private configure(): void {
    const s = this.settings
    const folders = this.watchedFolders()
    setOcr(s.readScans)
    // Telegram and the like save into their own folder inside Downloads: watch that too.
    this.appParent.clear()
    if (s.watchAppFolders) {
      for (const folder of folders) {
        for (const name of APP_SAVE_FOLDERS) {
          const sub = path.join(folder, name)
          if (!this.appParent.has(key(sub)) && isDir(sub)) this.appParent.set(key(sub), folder)
        }
      }
    }
    const apps = [...this.appParent.keys()].map((k) => this.appPath(k))
    this.watcher.set(this.sorting() ? [...folders, ...apps] : [], s.settleSeconds * 1000)
    if (this.ready) this.deps.setRunAtLogin(s.runAtLogin)
  }

  async saveSettings(next: Settings): Promise<Settings> {
    const seen = new Set<string>()
    const folders = next.folders
      .map((f) => ({ ...f, path: path.resolve(f.path) }))
      .filter((f) => !seen.has(key(f.path)) && seen.add(key(f.path)))
    for (const f of folders) {
      const why = f.enabled && unsafeFolder(f.path, this.deps.known)
      if (why) throw new Error(why)
    }
    if (next.sortTo) this.checkTarget(next.sortTo)
    const ids = new Set<string>()
    const rules = next.rules.map((r) => {
      const id = !r.id || ids.has(r.id) || isBuiltIn(r.id) ? randomUUID() : r.id
      ids.add(id)
      return { ...r, id, name: r.name.trim() || 'Untitled rule' }
    })
    const settings: Settings = {
      ...next,
      folders,
      rules,
      settleSeconds: Math.min(120, Math.max(1, Math.round(next.settleSeconds) || 3))
    }
    const before = this.settings
    await this.store.saveSettings(settings)
    if (listsOf(before) !== listsOf(settings)) {
      this.drives.clear()
      this.layouts.clear()
    }
    if (!this.ready) {
      this.ready = true
      this.sweepTimers.push(setTimeout(() => void this.readForSearch(), 2_000))
    }
    this.configure()
    if (sortingOf(before) !== sortingOf(settings))
      void this.replanInbox().catch((e) => console.error('Could not plan again', e))
    this.deps.changed()
    return settings
  }

  private checkTarget(folder: string): void {
    const wholeDrive = !isMac && path.dirname(folder) === folder
    const why = !wholeDrive && unsafeFolder(folder, this.deps.known)
    if (why) throw new Error(why)
  }

  /** The real spelling of an app folder, from its lower-case key. */
  private appPath(k: string): string {
    const parent = this.appParent.get(k)!
    return path.join(
      parent,
      APP_SAVE_FOLDERS.find((n) => key(path.join(parent, n)) === k)!
    )
  }

  private sortTo(): string {
    return this.settings.sortTo || this.deps.sortTo || this.deps.known.documents
  }

  private sorting(): boolean {
    return this.ready && this.settings.autoSort && !this.settings.paused
  }

  private watchedFolders(): string[] {
    return this.settings.folders.filter((f) => f.enabled).map((f) => f.path)
  }

  private plan(
    file: Parameters<typeof planFile>[0],
    onlyAge = false,
    rules?: Rule[],
    includeKept = false
  ): Plan {
    if (!includeKept && this.store.isKept(file))
      return { kind: 'none', file, reason: 'You moved this back, so Tidy leaves it' }
    return planFile(
      file,
      rules ? { ...this.settings, rules } : this.settings,
      this.deps.known,
      this.now(),
      onlyAge ? (r) => r.when.olderThanDays != null : undefined
    )
  }

  /** A sorted drive's folders, learned again at most once an hour. */
  private async driveIndex(root: string): Promise<DriveIndex> {
    const had = this.drives.get(key(root))
    if (had && this.now() - had.at < HOUR) return had.index
    const { topics, types } = this.settings
    const map = await walkDrive(root, { files: false })
    const index = indexDrive(map, topics, types)
    if (topics === this.settings.topics && types === this.settings.types)
      this.drives.set(key(root), { index, at: this.now() })
    return index
  }

  private async existing(
    maxAge: number,
    onProgress?: (seen: number, folder: string) => void,
    into = this.sortTo()
  ): Promise<Existing> {
    const { documents, desktop, pictures, videos, music } = this.deps.known
    const drives = (await this.deps.drives?.()) ?? []
    const around = [...drives, documents, desktop, pictures, videos, music]
    const roots = [into, ...((await this.mayLookAround()) ? around : [])]
      .filter((r) => !unsafeFolder(r, this.deps.known))
      .map((r) => path.resolve(r))
    const own = this.settings.types
    const types = allTypes(own)
    const until = Date.now() + LOOK_FOR
    const seen = new Map<string, number>()
    const indexes = await Promise.all(
      [...new Map(roots.map((r) => [key(r), r])).values()].map(async (root) => {
        const had = this.layouts.get(key(root))
        if (had && this.now() - had.at < maxAge) return had.index
        const map = await walkDrive(root, {
          files: false,
          maxDepth: 5,
          until,
          onProgress: (count, folder) => {
            seen.set(root, count)
            onProgress?.(
              [...seen.values()].reduce((a, b) => a + b, 0),
              folder
            )
          }
        })
        const index = indexDrive(map, [], types)
        if (own === this.settings.types) this.layouts.set(key(root), { index, at: this.now() })
        return index
      })
    )
    return existingFolders(indexes, into, types, plainFolder)
  }

  private async namesToSort(folder: string): Promise<string[]> {
    const why = unsafeFolder(folder, this.deps.known)
    if (why) throw new Error(why)
    const names = await fs.readdir(folder).catch(() => {
      throw new Error(`Tidy can't open ${path.basename(folder) || folder}`)
    })
    if (!isDrive(folder) && keepTogether(path.basename(folder), names)) {
      throw new Error(
        'That folder is a program or a code project, so its files must stay as they are.'
      )
    }
    return names
  }

  /** Look through a whole drive and say where everything on it would go. Moves nothing. */
  async scanDrive(
    root: string,
    progress: (p: DriveProgress) => void = () => {},
    signal?: AbortSignal
  ): Promise<DriveScan> {
    root = path.resolve(root)
    await this.namesToSort(root)
    const map = await walkDrive(root, {
      signal,
      onProgress: (count, folder) => progress({ stage: 'looking', count, folder })
    })
    const index = indexDrive(map, this.settings.topics, this.settings.types)
    this.drives.set(key(root), { index, at: this.now() })
    const plans = await planDrive(
      map,
      index,
      this.settings.types,
      (f) => this.store.isKept(f) || builtInSkip(f, this.settings) !== null,
      (count, total) => progress({ stage: 'reading', count, total }),
      signal
    )
    for (let i = 0; i < plans.length; i++) {
      signal?.throwIfAborted()
      plans[i] = await this.renamed(plans[i])
    }
    const watch = [
      root,
      ...map.folders.filter((f) => f.depth === 1 && isDump(f.name)).map((f) => f.path)
    ]
    return {
      root,
      plans,
      skipped: map.skipped,
      files: map.files.length,
      partial: map.partial,
      watch
    }
  }

  /** Find space to free: in the watched folders (root null), or a drive or folder. */
  async scanSpace(
    root: string | null,
    progress: (p: DriveProgress) => void = () => {},
    signal?: AbortSignal
  ): Promise<SpaceScan> {
    const all = root ? [path.resolve(root)] : this.watchedFolders()
    const roots = all.filter(
      (r) => !all.some((o) => o !== r && (key(r) + path.sep).startsWith(key(o) + path.sep))
    )
    for (const r of roots) {
      const why = unsafeFolder(r, this.deps.known)
      if (why) throw new Error(why)
    }
    const files: FileInfo[] = []
    const empty: string[] = []
    const rootByFile = new Map<string, string>()
    for (const r of roots) {
      const map = await walkDrive(r, {
        signal,
        onProgress: (count, folder) => progress({ stage: 'looking', count, folder })
      })
      for (const f of map.files) {
        if (rootByFile.has(f.path) || this.store.isKept(f) || builtInSkip(f, this.settings))
          continue
        files.push(f)
        rootByFile.set(f.path, r)
      }
      empty.push(...findEmpty(map))
    }
    const rootOf = (f: FileInfo): string => rootByFile.get(f.path) ?? roots[0]
    const duplicates = await findDuplicates(
      rootOf,
      files,
      (count, total) => progress({ stage: 'comparing', count, total }),
      signal
    )
    const copies = new Set(duplicates.flatMap((d) => d.extra.map((f) => f.path)))
    return {
      roots,
      files: files.length,
      duplicates,
      versions: findVersions(files, copies),
      empty,
      installers: findOldInstallers(files, this.now()).filter((f) => !copies.has(f.path)),
      big: findBig(rootOf, files).filter((f) => !copies.has(f.path))
    }
  }

  remove(target: string, size: number): Promise<void> {
    return this.inTurn(() => this.bin(target, size))
  }

  private async bin(target: string, size: number): Promise<void> {
    try {
      await this.deps.trash(target)
    } catch {
      throw new Error(`It may be open, or too big for the ${BIN}`)
    }
    this.search.forget(target)
    await this.store.add([
      { id: randomUUID(), at: this.now(), kind: 'trashed', from: target, size }
    ])
    this.deps.changed()
  }

  /** Empty folders to the Recycle Bin, each checked again first. */
  removeFolders(paths: string[]): Promise<number> {
    return this.inTurn(() => this.binEmpty(paths))
  }

  private async binEmpty(paths: string[]): Promise<number> {
    let gone = 0
    for (const p of paths) {
      const why = unsafeFolder(p, this.deps.known)
      if (why || isDrive(p) || !(await stillEmpty(p))) continue
      try {
        await this.deps.trash(p)
        gone++
      } catch {
        // In use, or already gone: leave it.
      }
    }
    this.deps.changed()
    return gone
  }

  private async renamed(plan: Plan): Promise<Plan> {
    if (!this.settings.betterNames || plan.kind !== 'move') return plan
    const f = plan.file
    const dot = f.name.lastIndexOf('.')
    if (!unclearName(dot > 0 ? f.name.slice(0, dot) : f.name) || !canRead(f.ext)) return plan
    const name = betterName(f.name, await readText(f.path, f.ext), plan.type ?? null, f.mtimeMs)
    if (!name || name === f.name) return plan
    return {
      ...plan,
      to: path.join(path.dirname(plan.to), name),
      ruleName: `${plan.ruleName} · named “${name}”`
    }
  }

  /** Where a file goes by what it is about. Null when no topic or type fits. */
  private async contentPlan(file: FileInfo): Promise<Plan | null> {
    const { contentSort, topics, types, contentFolder } = this.settings
    const kept = this.store.isKept(file)
    const known = recall(this.settings.learned, file.name)
    if (known && !kept && key(known.folder) !== key(file.folder)) {
      return {
        kind: 'move',
        file,
        to: path.join(known.folder, file.name),
        ruleId: BUILT_IN.learned,
        ruleName: `Like files you put in ${path.basename(known.folder)}`
      }
    }
    // A folder on a sorted drive: new files go into that drive's own folders, or stay.
    const drive = this.settings.folders.find(
      (f) => f.drive && key(f.path) === key(file.folder)
    )?.drive
    if (drive) {
      if (kept || builtInSkip(file, this.settings)) return null
      return (
        (await planOnDrive(file, await this.driveIndex(drive), types)) ?? {
          kind: 'none',
          file,
          reason: 'Nothing on the drive fits it'
        }
      )
    }
    if (!contentSort || (!topics.length && !types.length)) return null
    if (kept || builtInSkip(file, this.settings)) return null
    const text = canRead(file.ext) ? await readText(file.path, file.ext) : ''
    const guess = classify(file.name, text, topics, types)
    const alone = !!guess.type && STANDALONE.has(guess.type.toLowerCase())
    if (!guess.topic && !alone && text.length >= 150) {
      const shelved = this.shelved()
      const kin = trainer(
        shelved,
        shelved.map((s) => s.words)
      )(wordsOf(text))
      if (kin && fitsBeside(kin) && key(kin.label) !== key(file.folder))
        return {
          kind: 'move',
          file,
          to: path.join(kin.label, file.name),
          subject: path.basename(kin.label),
          unsure: !sureBeside(kin),
          ruleId: BUILT_IN.learned,
          ruleName: `Reads like the files in ${path.basename(kin.label)}`
        }
    }
    if (!guess.topic && !guess.type) return null
    const existing = await this.existing(HOUR)
    const folderFor = (topic: string | null): string =>
      existing.place(topic, guess.type) ??
      destinationFolder([contentFolder, topic, guess.type].filter(Boolean).join('/'), {
        known: this.deps.known,
        source: file.folder,
        base: splitName(file.name).base,
        ext: file.ext,
        category: categoryOf(file.name, file.ext),
        date: new Date(file.dateMs ?? file.mtimeMs)
      })
    const to = path.join(folderFor(guess.topic), file.name)
    if (key(to) === key(file.path)) return null
    const unsure = !!guess.topic && !guess.sure
    const label = [guess.topic, guess.type].filter(Boolean).join(' · ')
    return {
      kind: 'move',
      file,
      to,
      subject: guess.topic,
      type: guess.type,
      unsure,
      ...(unsure &&
        guess.others[0] && {
          other: { label: guess.others[0], folder: folderFor(guess.others[0]) }
        }),
      ruleId: BUILT_IN.content,
      ruleName: `${label}${unsure ? ' (best guess)' : ''}`
    }
  }

  /** What the file is about comes first; the rules handle everything else. */
  private async decide(file: FileInfo, origin: InboxItem['origin']): Promise<Plan> {
    const byContent = origin === 'age' ? null : await this.contentPlan(file)
    return this.renamed(byContent ?? this.plan(file, origin === 'age'))
  }

  private shelved(): Example[] {
    const built = this.search.builtAt
    if (this.shelf?.built === built && this.now() - this.shelf.at < REFRESH)
      return this.shelf.examples
    const general = new Set(Object.values(this.deps.known).map(key))
    const homes = new Map<string, string | null>()
    const homeOf = (folder: string): string | null => {
      const k = key(folder)
      const had = homes.get(k)
      if (had !== undefined) return had
      const name = path.basename(folder)
      const none = general.has(k) || isDrive(folder) || isDump(name)
      const home = none
        ? null
        : plainFolder(name)
          ? homeOf(path.dirname(folder))
          : unsafeFolder(folder, this.deps.known)
            ? null
            : folder
      homes.set(k, home)
      return home
    }
    this.shelf = { at: this.now(), built, examples: this.search.examples(homeOf) }
    return this.shelf.examples
  }

  private async infoFor(
    filePath: string,
    folder: string
  ): Promise<Parameters<typeof planFile>[0] | null> {
    const st = await fs.stat(filePath).catch(() => null)
    if (!st?.isFile()) return null
    const file = fileInfo(filePath, folder, st.size, st.mtimeMs, st.birthtimeMs)
    if (onlineOnly(st) || !TAKEN.has(categoryOf(file.name, file.ext))) return file
    const taken = await takenAt(filePath, file.name, file.ext)
    return taken === null ? file : { ...file, dateMs: taken }
  }

  // A new or changed file in a watched folder.
  private async arrived(filePath: string, folder: string): Promise<void> {
    if (!this.sorting()) return
    const k = key(filePath)
    const placedAt = this.placed.get(k)
    if (placedAt && this.now() - placedAt < this.placedFor()) return
    if (this.working.has(k)) return
    // A file in Telegram Desktop is filed as if it had landed in the Downloads it sits in.
    const file = await this.infoFor(filePath, this.appParent.get(key(folder)) ?? folder)
    if (!file) return
    const plan = await this.decide(file, 'new')
    if (plan.kind === 'none') return
    const unsure = plan.kind === 'move' && plan.unsure
    // Unsure of the subject: wait for a yes with the best guess, even in auto mode.
    if (this.settings.mode === 'ask' || unsure) {
      this.inboxItems.set(k, { plan, addedAt: this.now(), origin: 'new' })
      this.saveInbox()
      this.note(
        unsure
          ? `${file.name}: is it ${plan.subject}? Check it in Tidy`
          : `${file.name} is waiting in the inbox`
      )
      this.deps.changed()
      return
    }
    await this.apply([plan], true)
  }

  private async sweepAgeRules(): Promise<void> {
    if (
      !this.sorting() ||
      !this.settings.rules.some((r) => r.enabled && r.when.olderThanDays != null)
    )
      return
    const plans = (await this.scan(true)).filter((p) => p.kind !== 'none')
    if (!plans.length) return
    if (this.settings.mode === 'ask') {
      for (const plan of plans)
        this.inboxItems.set(key(plan.file.path), { plan, addedAt: this.now(), origin: 'age' })
      this.saveInbox()
      this.deps.changed()
    } else {
      await this.apply(plans, true)
    }
  }

  private async organizeFolder(
    dir: string,
    names: string[],
    progress: (p: DriveProgress) => void,
    into = this.sortTo(),
    skipKept = false
  ): Promise<Plan[]> {
    const plans: Plan[] = []
    const docs: Doc[] = []
    let looked: DriveProgress = { stage: 'looking', count: 0 }
    let reading = true
    const looking = this.existing(
      MINUTE,
      (count, folder) => {
        looked = { stage: 'looking', count, folder }
        if (!reading) progress(looked)
      },
      into
    )
    const read = async (file: FileInfo): Promise<void> => {
      const skip = builtInSkip(file, this.settings)
      const ruled = this.plan(file, false, undefined, true)
      if (skip || (ruled.kind === 'none' && ruled.reason === 'Left in place')) {
        plans.push(ruled)
        return
      }
      const known = recall(this.settings.learned, file.name)
      if (known && key(known.folder) !== key(dir)) {
        plans.push({
          kind: 'move',
          file,
          to: path.join(known.folder, file.name),
          ruleId: BUILT_IN.learned,
          ruleName: `Like files you put in ${path.basename(known.folder)}`
        })
        return
      }
      const small = file.size < 25 * MB
      docs.push({
        file,
        text: small && canRead(file.ext) ? await readText(file.path, file.ext) : ''
      })
    }
    const queue = (
      await Promise.all(names.map((name) => this.infoFor(path.join(dir, name), dir)))
    ).filter((f) => f !== null && !(skipKept && this.store.isKept(f))) as FileInfo[]
    const step = counter(queue.length, progress)
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
          await read(file)
          step()
        }
      })
    )
    reading = false
    if (looked.count) progress(looked)
    docs.sort((a, b) => a.file.name.localeCompare(b.file.name))
    const { topics, types } = this.settings
    const taught = this.settings.learned
      .filter((l) => key(l.folder) !== key(dir))
      .map((l) => ({ folder: l.folder, words: l.text ?? [] }))
    const existing = await looking
    const shelved = this.shelved().filter((s) => key(s.label) !== key(dir))
    for (const plan of organize(docs, into, topics, types, taught, existing, shelved).values())
      plans.push(plan)
    return this.settings.betterNames ? this.named(plans, docs) : plans
  }

  private named(plans: Plan[], docs: Doc[]): Plan[] {
    const texts = new Map(docs.map((d) => [d.file.path, d.text]))
    const plain = plainWords(allTypes(this.settings.types))
    return plans.map((plan) => {
      if (
        plan.kind !== 'move' ||
        ![BUILT_IN.organize, BUILT_IN.learned].some((id) => id === plan.ruleId)
      )
        return plan
      const { name, ext, path: from, mtimeMs } = plan.file
      const about = {
        kind: categoryOf(name, ext),
        text: texts.get(from) ?? '',
        subject: plan.subject ?? null,
        type: plan.type ?? null,
        mtimeMs
      }
      return { ...plan, to: path.join(path.dirname(plan.to), smartName(name, about, plain)) }
    })
  }

  /** The watched folders, and the folders in them where apps save files. */
  private waitingIn(): { dir: string; home: string }[] {
    const apps = [...this.appParent.keys()].map((k) => ({
      dir: this.appPath(k),
      home: this.appParent.get(k)!
    }))
    return [...this.watchedFolders().map((f) => ({ dir: f, home: f })), ...apps]
  }

  private async scanInto(into: string, progress: (p: DriveProgress) => void): Promise<Plan[]> {
    this.checkTarget(into)
    const plans: Plan[] = []
    for (const { dir } of this.waitingIn()) {
      const names = await fs.readdir(dir).catch(() => [] as string[])
      plans.push(...(await this.organizeFolder(dir, names, progress, into, true)))
    }
    return plans.filter((p) => p.kind !== 'move' || key(p.to) !== key(p.file.path))
  }

  private async scan(
    onlyAge = false,
    progress: (p: DriveProgress) => void = () => {}
  ): Promise<Plan[]> {
    const plans: Plan[] = []
    const found: FileInfo[] = []
    for (const { dir, home } of this.waitingIn()) {
      const names = await fs.readdir(dir).catch(() => [] as string[])
      for (const name of names) {
        const file = await this.infoFor(path.join(dir, name), home)
        if (file) found.push(file)
      }
    }
    const step = counter(found.length, progress)
    for (const file of found) {
      plans.push(await this.decide(file, onlyAge ? 'age' : 'new'))
      step()
    }
    return plans
  }

  async preview(
    folder?: string,
    progress: (p: DriveProgress) => void = () => {},
    /** Where the waiting files go, when that is not up to the rules. */
    into?: string
  ): Promise<Plan[]> {
    const dir = folder && path.resolve(folder)
    const plans = dir
      ? await this.organizeFolder(dir, await this.namesToSort(dir), progress)
      : into
        ? await this.scanInto(path.resolve(into), progress)
        : await this.scan(false, progress)
    const order = { move: 0, trash: 1, none: 2 }
    return plans.sort(
      (a, b) => order[a.kind] - order[b.kind] || a.file.name.localeCompare(b.file.name)
    )
  }

  apply(
    plans: Plan[],
    automatic = false,
    onProgress?: (done: number) => void
  ): Promise<ActivityEntry[]> {
    return this.inTurn(() => this.carryOut(plans, automatic, onProgress))
  }

  private async carryOut(
    plans: Plan[],
    automatic: boolean,
    onProgress?: (done: number) => void
  ): Promise<ActivityEntry[]> {
    const done: ActivityEntry[] = []
    const batch = randomUUID()
    let wasWaiting = false
    for (const [i, plan] of plans.entries()) {
      const k = key(plan.file.path)
      if (this.working.has(k)) continue
      this.working.add(k)
      try {
        const entry = await this.executor.run(plan)
        if (!entry) continue
        entry.batch = batch
        if (entry.to) this.placed.set(key(entry.to), this.now())
        if (entry.kind === 'moved' && entry.to) this.search.moved(entry.from, entry.to)
        if (entry.kind === 'trashed' || entry.kind === 'duplicate') this.search.forget(entry.from)
        // New folders on a drive: learn its layout again next time.
        if (plan.ruleId === BUILT_IN.drive || plan.ruleId === BUILT_IN.gather) this.drives.clear()
        if (this.inboxItems.delete(k)) wasWaiting = true
        done.push(entry)
        this.store.log(entry)
      } finally {
        this.working.delete(k)
        onProgress?.(i + 1)
      }
    }
    if (done.length) await this.store.saveActivity()
    if (wasWaiting) this.saveInbox()
    const chosen = plans.filter(
      (p) =>
        p.kind === 'move' &&
        p.ruleId === BUILT_IN.chosen &&
        done.some((d) => d.from === p.file.path && d.kind === 'moved')
    )
    if (chosen.length) {
      let learned = this.settings.learned
      for (const p of chosen)
        if (p.kind === 'move') {
          const at = done.find((d) => d.from === p.file.path)?.to
          const small = p.file.size < 25 * MB && canRead(p.file.ext)
          const text = at && small ? await readText(at, p.file.ext) : ''
          const words = [...wordsOf(text, 60).keys()]
          learned = learn(learned, p.file.name, path.dirname(p.to), this.now(), words)
        }
      await this.store.saveSettings({ ...this.settings, learned })
    }
    if (automatic) for (const e of done) this.note(describe(e))
    this.prunePlaced()
    if (done.length) this.deps.changed()
    return done
  }

  undo(id: string): Promise<ActivityEntry> {
    return this.inTurn(() => this.undoOne(id))
  }

  private async putBack(entry: ActivityEntry): Promise<ActivityEntry> {
    const { to } = entry
    const undone = await this.executor.undo(entry)
    this.placed.set(key(undone.from), this.now())
    if (entry.kind === 'duplicate') void this.search.add(undone.from)
    else if (to) this.search.moved(to, undone.from)
    const st = await fs.stat(undone.from).catch(() => null)
    this.store.wentBack(undone, st?.birthtimeMs)
    return undone
  }

  private async undoOne(id: string): Promise<ActivityEntry> {
    const entry = this.store.entry(id)
    if (!entry) throw new Error('That activity is no longer in the log.')
    const undone = await this.putBack(entry)
    await this.store.saveActivity()
    this.deps.changed()
    return undone
  }

  async refile(entryId: string, folder: string): Promise<ActivityEntry> {
    const entry = this.store.entry(entryId)
    if (!entry || entry.kind !== 'moved' || !entry.to || entry.undoneAt)
      throw new Error('Only a file Tidy moved can be put somewhere else.')
    const file = await this.infoFor(entry.to, path.dirname(entry.to))
    if (!file) throw new Error('The file is no longer where Tidy put it.')
    const why = unsafeFolder(folder, this.deps.known)
    if (why && path.dirname(path.resolve(folder)) !== path.resolve(folder)) throw new Error(why)
    const [moved] = await this.apply([
      {
        kind: 'move',
        file,
        to: path.join(folder, file.name),
        ruleId: BUILT_IN.chosen,
        ruleName: 'Where you put it'
      }
    ])
    if (!moved || moved.kind !== 'moved') throw new Error(moved?.error ?? 'Tidy could not move it.')
    return moved
  }

  /** Undo everything filed together, newest first. Files moved since then are skipped. */
  undoBatch(batch: string, onProgress?: (done: number) => void): Promise<Undone> {
    return this.inTurn(() =>
      this.undoEntries(
        this.undoable().filter((e) => e.batch === batch),
        onProgress
      )
    )
  }

  undoAll(onProgress?: (done: number) => void): Promise<Undone> {
    return this.inTurn(() => this.undoEntries(this.undoable(), onProgress))
  }

  private undoable(): ActivityEntry[] {
    return this.store
      .entries(Infinity)
      .filter((e) => (e.kind === 'moved' || e.kind === 'duplicate') && !e.undoneAt)
  }

  private async undoEntries(
    entries: ActivityEntry[],
    onProgress?: (done: number) => void
  ): Promise<Undone> {
    const back: ActivityEntry[] = []
    let failed = 0
    for (const entry of entries) {
      try {
        back.push(await this.putBack(entry))
      } catch {
        failed++
      }
      onProgress?.(back.length + failed)
    }
    if (back.length) await this.store.saveActivity()
    // A folder made for one file can be empty only once the files after it are back too.
    for (const e of back) if (e.made) await this.executor.clearEmpty(e)
    this.deps.changed()
    // Moved twice: only where it ended up counts.
    const left = new Set(back.filter((e) => e.kind === 'moved').map((e) => key(e.to ?? '')))
    return { undone: back.length, failed, back: back.filter((e) => !left.has(key(e.from))) }
  }

  /** The folders Tidy has filed into. Date folders ("Screenshots/2026-12") count as their parent. */
  async shelves(): Promise<Shelf[]> {
    const map = new Map<string, Shelf>()
    for (const e of this.store.entries(Infinity)) {
      if (e.kind !== 'moved' || !e.to || e.undoneAt) continue
      const folder = shelfOf(e.to)
      const k = key(folder)
      const s = map.get(k)
      if (s) {
        s.filed++
        s.lastAt = Math.max(s.lastAt, e.at)
      } else {
        map.set(k, { path: folder, name: path.basename(folder), files: 0, filed: 1, lastAt: e.at })
      }
    }
    const shelves = [...map.values()]
    await Promise.all(shelves.map(async (s) => (s.files = await countFiles(s.path))))
    return shelves
      .filter((s) => s.files > 0)
      .sort((a, b) => b.filed - a.filed || b.lastAt - a.lastAt)
  }

  inbox(): InboxItem[] {
    return [...this.inboxItems.values()].sort((a, b) => b.addedAt - a.addedAt)
  }

  dismiss(paths: string[]): void {
    const files: FileInfo[] = []
    for (const p of paths) {
      const item = this.inboxItems.get(key(p))
      if (!item) continue
      files.push(item.plan.file)
      this.inboxItems.delete(key(p))
    }
    this.store.leave(files).catch((e) => console.error('Could not save what was left', e))
    this.saveInbox()
    this.deps.changed()
  }

  /** Files the user chose to leave, as long as the same files are still there. */
  async leftAlone(): Promise<string[]> {
    const here = await Promise.all(
      this.store.leftAlone().map(async ({ path: p, born }) => {
        const st = await fs.stat(p).catch(() => null)
        return st && (born === undefined || born === st.birthtimeMs) ? p : null
      })
    )
    return here.filter((p) => p !== null)
  }

  private saveInbox(): void {
    void this.store
      .setWaiting([...this.inboxItems.values()])
      .catch((e) => console.error('Could not save the waiting files', e))
  }

  /** Files that went away while Tidy was closed no longer wait. */
  private async dropMissing(): Promise<void> {
    let gone = false
    for (const [k, { plan }] of [...this.inboxItems])
      if (!(await this.infoFor(plan.file.path, plan.file.folder)))
        gone = this.inboxItems.delete(k) || gone
    if (!gone) return
    this.saveInbox()
    this.deps.changed()
  }

  // After rules change, inbox items are planned again; ones that no longer move are dropped.
  private async replanInbox(): Promise<void> {
    const mine = ++this.replans
    if (!this.inboxItems.size) return
    for (const [k, item] of [...this.inboxItems]) {
      const { file } = item.plan
      const now = await this.infoFor(file.path, file.folder)
      const plan = now && (await this.decide(now, item.origin))
      if (mine !== this.replans) return
      // Sorted or left alone in the meantime.
      if (this.inboxItems.get(k) !== item) continue
      if (!plan || plan.kind === 'none') this.inboxItems.delete(k)
      else this.inboxItems.set(k, { ...item, plan })
    }
    this.saveInbox()
    this.deps.changed()
  }

  testRule(
    name: string,
    folder: string,
    sizeMB: number,
    ageDays: number,
    rules?: Rule[]
  ): RuleTestResult {
    const src = folder || this.watchedFolders()[0] || this.deps.known.downloads
    const file = fileInfo(
      path.join(src, name),
      src,
      Math.max(0, sizeMB) * MB,
      this.now() - Math.max(0, ageDays) * DAY
    )
    return { plan: this.plan(file, false, rules), category: categoryOf(file.name, file.ext) }
  }

  status(): Status {
    const today = startOfDay(this.now())
    const week = this.now() - 7 * DAY
    const tally = (since: number): Status['today'] => {
      let files = 0
      let duplicateBytes = 0
      for (const e of this.store.entries(Infinity)) {
        if (e.at < since) break
        if (e.kind === 'failed' || e.undoneAt) continue
        files++
        if (e.kind === 'duplicate') duplicateBytes += e.size
      }
      return { files, duplicateBytes }
    }
    return {
      watching: this.sorting() ? this.watchedFolders() : [],
      autoSort: this.settings.autoSort,
      sortTo: this.sortTo(),
      paused: this.settings.paused,
      mode: this.settings.mode,
      inbox: this.inboxItems.size,
      undoable: this.undoable().length,
      today: tally(today),
      week: tally(week),
      problems: [...this.problems].map(([folder, error]) => ({ folder, error })),
      apps: this.sorting() ? [...this.appParent.keys()].map((k) => this.appPath(k)) : []
    }
  }

  // Several files arriving together become one notification.
  private note(line: string): void {
    if (!this.settings.notify) return
    this.notes.push(line)
    if (this.noteTimer) return
    this.noteTimer = setTimeout(() => {
      this.noteTimer = null
      const lines = this.notes.splice(0)
      if (lines.length === 1) this.deps.notify('Tidy', lines[0])
      else
        this.deps.notify(
          `Tidy sorted ${lines.length} files`,
          lines.slice(0, 3).join('\n') + (lines.length > 3 ? '\n…' : '')
        )
    }, 4000)
  }

  /** Longer than the watcher waits, or Tidy would take its own move for a new file. */
  private placedFor(): number {
    return MINUTE + this.settings.settleSeconds * 1000
  }

  private prunePlaced(): void {
    const cutoff = this.now() - this.placedFor()
    for (const [k, at] of this.placed) if (at < cutoff) this.placed.delete(k)
  }
}

const DATE_FOLDER =
  /^(\d{4}(-\d{2}){0,2}|\d{2}|january|february|march|april|may|june|july|august|september|october|november|december)$/i

export function shelfOf(filePath: string): string {
  let dir = path.dirname(filePath)
  while (DATE_FOLDER.test(path.basename(dir)) && path.dirname(dir) !== dir) dir = path.dirname(dir)
  return dir
}

async function countFiles(folder: string): Promise<number> {
  try {
    const all = await fs.readdir(folder, { recursive: true, withFileTypes: true })
    return Math.min(9999, all.filter((d) => d.isFile()).length)
  } catch {
    return 0
  }
}

export function describe(e: ActivityEntry): string {
  const name = path.basename(e.from)
  switch (e.kind) {
    case 'moved':
      return `${name} → ${path.basename(path.dirname(e.to!))}`
    case 'duplicate':
      return `${name} was a copy of ${path.basename(e.to!)}, sent to the ${BIN}`
    case 'trashed':
      return `${name} sent to the ${BIN}`
    case 'failed':
      return `${name}: ${e.error}`
    default:
      return name
  }
}
