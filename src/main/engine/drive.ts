import { promises as fs } from 'original-fs'
import path from 'node:path'
import type { DriveSkip, FileInfo, Plan, WordList } from '../../shared/types'
import { CATEGORY_LABELS, categoryOf } from '../../shared/classify'
import { canRead, classify, nameHas, readText } from './content'
import { fileInfo } from './plan'
import { isFinderNote, onlineOnly } from './platform'
import { BUILT_IN } from '../../shared/planIds'

/**
 * Sorting a whole drive (or any big folder) into the folders that already exist on it.
 *
 * - Programs, games and code projects are never entered: moving one file out of them breaks them.
 * - Folder names on the drive become topics, so a networking lab found in D:\Downloads goes to
 *   the D:\School\Y4\Networking folder that is already there (into a Labs folder inside it).
 * - Files already inside a folder for their topic stay where they are.
 * - Stray copies of a folder (D:\Downloads\Networking) are gathered into its real home.
 */

/** Folders chat and other apps save into, inside Downloads or Documents. */
export const APP_SAVE_FOLDERS = [
  'Telegram Desktop',
  'Telegram',
  'WhatsApp',
  'WhatsApp Documents',
  'Zalo Received Files',
  'Messenger',
  'Discord',
  'Signal',
  'Viber Downloads',
  'LINE',
  'Microsoft Teams Chat Files',
  'Slack'
]

// ---------------------------------------------------------------- what to leave alone

const CODE_MARKERS = [
  '.git',
  'package.json',
  'pubspec.yaml',
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'cargo.toml',
  'go.mod',
  'pyproject.toml',
  'setup.py',
  'requirements.txt',
  'composer.json',
  'gemfile',
  'cmakelists.txt',
  'makefile',
  'pom.xml',
  'node_modules',
  '.idea',
  '.vscode',
  'project.godot',
  'assets.meta'
]
const CODE_EXTS = ['.sln', '.csproj', '.vcxproj', '.xcodeproj', '.uproject', '.unity']
const APP_MARKERS = [
  'unins000.exe',
  'uninstall.exe',
  'steam.dll',
  'steamapps',
  'platform-tools',
  'build-tools',
  'source.properties',
  'riotclientservices.exe',
  'binaries',
  'resources.pak',
  'electron.exe',
  'app.asar',
  'bin',
  'lib',
  'jbr'
]
/** Folders that are never entered, whatever is inside. */
const NEVER = new Set([
  '$recycle.bin',
  'system volume information',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'appdata',
  'recovery',
  'steamapps',
  'steamlibrary',
  'riot games',
  'epic games',
  'node_modules',
  'msocache',
  'perflogs',
  'config.msi',
  'windowsapps',
  'xboxgames',
  'games'
])

/** Files that Finder shows as one, but which are folders on the disk. */
const MAC_PACKAGES =
  'app|bundle|framework|plugin|kext|appex|xpc|prefpane|saver|component|vst|vst3|photoslibrary|aplibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|fcpproject|theater|band|logicx|garageband|rtfd|pages|numbers|key|epub|download|pkg|mpkg|sparsebundle|backupbundle|workflow|action|scptd|xcodeproj|xcworkspace|xcarchive|playground|dsym|oo3|ooutline|graffle|scriv|pvm|vmwarevm|utm'
const PACKAGE = new RegExp(`\\.(${MAC_PACKAGES})$`, 'i')
export const inPackage = new RegExp(`\\.(${MAC_PACKAGES})/`, 'i')

/** Why a folder must be left as it is, or null if Tidy may sort inside it. */
export function keepTogether(name: string, entries: string[]): DriveSkip['why'] | null {
  const n = name.toLowerCase()
  // Moving a file out of a Mac app, a Pages document or a film library breaks it.
  if (PACKAGE.test(n)) return 'app'
  if (NEVER.has(n)) return n === 'node_modules' ? 'code' : 'app'
  // App data and caches: programs keep their own files there.
  if (/appdata|(^|[ _-])cache$|^localcache$|^\.?config$/.test(n)) return 'app'
  // Downloads and other dump folders are what needs sorting, whatever is lying in them.
  if (isDump(name)) return null
  const lower = entries.map((e) => e.toLowerCase())
  const set = new Set(lower)
  if (
    CODE_MARKERS.some((m) => set.has(m)) ||
    lower.some((e) => CODE_EXTS.some((x) => e.endsWith(x)))
  )
    return 'code'
  const exe = lower.some((e) => e.endsWith('.exe'))
  const dll = lower.some((e) => e.endsWith('.dll'))
  // An installed program: its .exe sits with its .dll files, or with bin/lib folders.
  if ((exe && dll) || (exe && APP_MARKERS.some((m) => set.has(m)))) return 'app'
  const STANDALONE = [
    'platform-tools',
    'build-tools',
    'source.properties',
    'steam.dll',
    'app.asar',
    'binaries',
    'product-info.json'
  ]
  if (STANDALONE.some((m) => set.has(m))) return 'app'
  // A program's own layout: bin next to lib, jbr or plugins.
  if (set.has('bin') && (set.has('lib') || set.has('jbr') || set.has('plugins'))) return 'app'
  if (lower.some((e) => e.startsWith('appmanifest_') || e.endsWith('.pak'))) return 'app'
  return null
}

// ---------------------------------------------------------------- folder names

/** Folders where things are dumped rather than kept: everything in them is sorted. */
const DUMP =
  /^(downloads?|desktop|useless|new folder( \(\d+\))?|misc|temp|tmp|unsorted|stuff|inbox|others?|random|to sort|sort)$/
/** Names that say nothing about what a folder holds, so they are not topics. */
const GENERIC = new Set([
  'documents',
  'docs',
  'document',
  'files',
  'file',
  'media',
  'me',
  'my files',
  'pub',
  'public',
  'data',
  'backup',
  'backups',
  'old',
  'new',
  'folder',
  'images',
  'image',
  'pictures',
  'photos',
  'videos',
  'video',
  'music',
  'audio',
  'pdf',
  'pdfs',
  'archives',
  'installers',
  'screenshots',
  'slides',
  'spreadsheets',
  'ebooks',
  'code',
  'fonts',
  'design',
  'other files',
  'assets',
  'src',
  'resources',
  'output',
  'export',
  'exports',
  'final',
  'draft',
  'drafts',
  'copy',
  'shared',
  'android',
  'games',
  'apps',
  'programs',
  'software',
  'tools',
  'projects',
  'work',
  'settings',
  'config',
  'logs',
  'log',
  'cache',
  'roaming',
  'local',
  'locallow',
  'microsoft'
])
/** "Week 3", "Lab 2", "2024", "Y4": parts of a series, not topics of their own. */
const SERIES =
  /^(week|wk|lab|lecture|lec|chapter|ch|unit|part|assignment|hw|exercise|tutorial|tut|lesson|session|module|day|term|semester|sem|year|y|grade|class|section|q|quarter)\s*[-_ ]?\d+\w?$|^[a-z]?\d+[a-z]?$|^\d{4}([-_ .]\d{1,2}){0,2}$/

const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ')
/** "CVs" and "CV", "Invoices" and "Invoice" are the same folder name. */
const one = (s: string): string => {
  const n = norm(s)
  return n.length >= 3 && n.endsWith('s') ? n.slice(0, -1) : n
}
const GENERIC_ONE = new Set([...GENERIC].map((g) => one(g)))

export const isDump = (name: string): boolean => DUMP.test(norm(name))

function isTopicName(name: string, typeNames: Set<string>): boolean {
  const n = norm(name)
  if (n.length < 3 || n.startsWith('.') || n.startsWith('$')) return false
  return !DUMP.test(n) && !GENERIC_ONE.has(one(n)) && !SERIES.test(n) && !typeNames.has(one(n))
}

// ---------------------------------------------------------------- walking the drive

export interface FolderNode {
  path: string
  name: string
  depth: number
  /** Files anywhere inside it (that Tidy can see). */
  files: number
  /** Documents, pictures, media and archives inside it: things a person keeps. */
  docs: number
  newest: number
  /** True when it sits inside a dump folder (D:\Downloads\Networking). */
  inDump: boolean
}

export interface DriveMap {
  root: string
  files: FileInfo[]
  folders: FolderNode[]
  skipped: DriveSkip[]
  /** True when the walk stopped at the file limit. */
  partial: boolean
}

const MAX_FILES = 1_000_000

/** Walk a drive or folder, all the way down, without entering programs, games or code. */
export async function walkDrive(
  root: string,
  opts: {
    files?: boolean
    maxDepth?: number
    until?: number
    maxFiles?: number
    signal?: AbortSignal
    onProgress?: (seen: number, folder: string) => void
  } = {}
): Promise<DriveMap> {
  const map: DriveMap = {
    root: path.resolve(root),
    files: [],
    folders: [],
    skipped: [],
    partial: false
  }
  const nodes = new Map<string, FolderNode>()
  let seen = 0
  let lastReport = 0

  const visit = async (dir: string, depth: number, inDump: boolean): Promise<void> => {
    opts.signal?.throwIfAborted()
    if (opts.until && Date.now() > opts.until) map.partial = true
    if (map.partial || depth > (opts.maxDepth ?? Infinity)) return
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null)
    if (!entries) return
    const parents: FolderNode[] = []
    for (let p = dir; nodes.has(p.toLowerCase()); p = path.dirname(p))
      parents.push(nodes.get(p.toLowerCase())!)
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        if (e.name.startsWith('.') || e.name.startsWith('$')) continue
        let names: string[]
        try {
          names = await fs.readdir(full)
        } catch {
          continue // no permission
        }
        const why = keepTogether(e.name, names)
        if (why) {
          map.skipped.push({ path: full, why })
          continue
        }
        const node: FolderNode = {
          path: full,
          name: e.name,
          depth: depth + 1,
          files: 0,
          docs: 0,
          newest:
            opts.files === false ? ((await fs.stat(full).catch(() => null))?.mtimeMs ?? 0) : 0,
          inDump
        }
        nodes.set(full.toLowerCase(), node)
        map.folders.push(node)
        await visit(full, depth + 1, inDump || isDump(e.name))
      } else if (e.isFile()) {
        if (isFinderNote(e.name)) continue
        seen++
        if (seen > (opts.maxFiles ?? MAX_FILES) && opts.maxDepth === undefined) {
          map.partial = true
          return
        }
        let mtime = 0
        if (opts.files !== false) {
          const st = await fs.stat(full).catch(() => null)
          if (!st) continue
          mtime = st.mtimeMs
          map.files.push({
            ...fileInfo(full, dir, st.size, mtime, st.birthtimeMs),
            ...(onlineOnly(st) && { online: true })
          })
        }
        const kind = categoryOf(e.name, path.extname(e.name).slice(1).toLowerCase())
        const personal = kind !== 'other' && kind !== 'code' && kind !== 'fonts'
        for (const p of parents) {
          p.files++
          if (personal) p.docs++
          if (mtime > p.newest) p.newest = mtime
        }
        if (opts.onProgress && seen - lastReport >= 250) {
          lastReport = seen
          opts.onProgress(seen, dir)
        }
      }
    }
  }
  await visit(map.root, 0, false)
  foldUpApps(map)
  opts.onProgress?.(seen, map.root)
  return map
}

/**
 * A folder that holds nothing but programs is a program too: DataGrip\bin is caught first, but
 * DataGrip itself is what must be left alone (and not mistaken for a topic).
 */
function foldUpApps(map: DriveMap): void {
  const skippedIn = new Map<string, DriveSkip[]>()
  for (const s of map.skipped) {
    const parent = path.dirname(s.path).toLowerCase()
    skippedIn.set(parent, [...(skippedIn.get(parent) ?? []), s])
  }
  const childFolders = new Map<string, number>()
  for (const f of map.folders) {
    const parent = path.dirname(f.path).toLowerCase()
    childFolders.set(parent, (childFolders.get(parent) ?? 0) + 1)
  }
  const gone = new Set<string>()
  for (const f of [...map.folders].sort((a, b) => b.depth - a.depth)) {
    const k = f.path.toLowerCase()
    const inside = skippedIn.get(k) ?? []
    // Programs inside, and nothing a person keeps (only settings, logs, caches).
    if (inside.length === 0 || f.docs > 0) continue
    const why = inside.every((s) => s.why === 'code') ? 'code' : 'app'
    // Replace the children with the folder itself, one level up.
    map.skipped = map.skipped.filter((s) => !inside.includes(s))
    const entry: DriveSkip = { path: f.path, why }
    map.skipped.push(entry)
    const parent = path.dirname(f.path).toLowerCase()
    skippedIn.set(parent, [...(skippedIn.get(parent) ?? []), entry])
    childFolders.set(parent, (childFolders.get(parent) ?? 1) - 1)
    gone.add(k)
  }
  const under = (p: string): boolean => {
    for (let q = p.toLowerCase(); ;) {
      if (gone.has(q)) return true
      const up = path.dirname(q)
      if (up === q) return false
      q = up
    }
  }
  map.folders = map.folders.filter((f) => !under(f.path))
  map.files = map.files.filter((f) => !under(f.folder))
  map.skipped = map.skipped.filter((s) => !under(path.dirname(s.path)))
}

// ---------------------------------------------------------------- deciding

export interface DriveIndex {
  root: string
  /** Topics learned from folder names, plus the user's own. */
  topics: WordList[]
  /** Where each topic lives: its best existing folder, by lower-case name. */
  homes: Map<string, string>
  /** Every folder by lower-case name, for finding a Labs folder inside a topic or a type folder. */
  byName: Map<string, FolderNode[]>
  /** The user's own topics (with their words); the rest were learned from folder names. */
  mine: Set<string>
  /** Folders that mostly hold code projects: nothing inside them is moved. */
  projectAreas: string[]
  /** Where files of a type with no folder yet go: the drive's Documents folder, or its top. */
  docsBase: string
}

/** School work types: with no subject known, they go beside the subjects. */
const SCHOOL_TYPES = new Set(['exam', 'assignment', 'lab', 'exercise', 'lesson'])

/** Folder names that are file extensions ("jpg", "png"), not topics. */
const EXTENSION_WORDS = new Set(
  'jpg jpeg png gif webp heic svg pdf doc docx ppt pptx xls xlsx csv txt zip rar 7z mp4 mkv mov mp3 wav exe msi apk iso json xml html'.split(
    ' '
  )
)

/** Learn the drive's own folders: which names are topics and where each one lives. */
export function indexDrive(map: DriveMap, userTopics: WordList[], types: WordList[]): DriveIndex {
  const typeNames = new Set(types.map((t) => one(t.name)))
  const byName = new Map<string, FolderNode[]>()
  for (const f of map.folders) {
    const k = norm(f.name)
    byName.set(k, [...(byName.get(k) ?? []), f])
  }
  // Folders that mostly hold code projects or programs (D:\Projects\Mobile-Development):
  // not a place to put documents.
  const kids = new Map<string, { all: number; skipped: number }>()
  const count = (p: string, skipped: boolean): void => {
    const k = path.dirname(p).toLowerCase()
    const c = kids.get(k) ?? { all: 0, skipped: 0 }
    c.all++
    if (skipped) c.skipped++
    kids.set(k, c)
  }
  map.folders.forEach((f) => count(f.path, false))
  map.skipped.forEach((s) => count(s.path, true))
  const holdsProjects = (f: FolderNode): boolean => {
    const c = kids.get(f.path.toLowerCase())
    return !!c && c.skipped > 0 && c.skipped * 2 >= c.all
  }
  const homes = new Map<string, string>()
  const topics = new Map<string, WordList>()
  for (const [k, list] of byName) {
    if (!isTopicName(k, typeNames) || k.length < 4 || EXTENSION_WORDS.has(k)) continue
    // Its home: a folder near the top, outside the dump areas, the most recently used one first.
    const home = list
      .filter(
        (f) => !f.inDump && !isDump(f.name) && f.depth <= 3 && f.docs > 0 && !holdsProjects(f)
      )
      .sort((a, b) => b.newest - a.newest || b.files - a.files)[0]
    if (!home) continue
    homes.set(k, home.path)
    topics.set(k, { name: home.name, keywords: [] })
  }
  for (const t of userTopics) {
    const k = norm(t.name)
    const had = topics.get(k)
    topics.set(k, {
      name: had?.name ?? t.name,
      keywords: [...(had?.keywords ?? []), ...t.keywords]
    })
  }
  return {
    root: map.root,
    topics: [...topics.values()].slice(0, 3000),
    homes,
    byName,
    mine: new Set(userTopics.map((t) => norm(t.name))),
    projectAreas: map.folders.filter(holdsProjects).map((f) => f.path.toLowerCase() + path.sep),
    docsBase:
      map.folders.find((f) => f.depth === 1 && /^(documents|docs|my documents)$/.test(norm(f.name)))
        ?.path ?? map.root
  }
}

/** The folder of this name that sits inside `parent`, if there is one. */
function childNamed(index: DriveIndex, parent: string, name: string): string | null {
  const p = parent.toLowerCase() + path.sep
  const hit = [
    ...(index.byName.get(norm(name)) ?? []),
    ...(index.byName.get(one(name)) ?? [])
  ].find((f) => f.path.toLowerCase().startsWith(p))
  return hit?.path ?? null
}

/** Lower-case names of the folders between the drive root and the file. */
function ancestors(root: string, folder: string): string[] {
  const rel = path.relative(root, folder)
  return rel && !rel.startsWith('..') ? rel.split(path.sep).map(norm) : []
}

/**
 * Where one file on the drive should go, or null to leave it. Files in dump folders (and at the
 * top of the drive) are always sorted. Files in folders named after a topic are left alone. Files
 * in folders with plain names (Documents, Media) move only when their topic or type is clear.
 */
export async function planOnDrive(
  file: FileInfo,
  index: DriveIndex,
  types: WordList[],
  readContent = true
): Promise<Plan | null> {
  const parts = ancestors(index.root, file.folder)
  const loose = parts.length === 0 || parts.some((p) => DUMP.test(p))
  const typeNames = new Set(types.map((t) => one(t.name)))
  if (!loose && parts.some((p) => index.homes.has(p) || typeNames.has(one(p)))) return null
  const where = file.folder.toLowerCase() + path.sep
  if (index.projectAreas.some((a) => where.startsWith(a))) return null

  const text =
    readContent && canRead(file.ext) && file.size < 25 * 1024 * 1024
      ? await readText(file.path, file.ext)
      : ''
  const guess = classify(file.name, text, index.topics, types)
  // A short one-word folder name ("School") is too common in text: it must be in the file name.
  if (
    guess.topic &&
    !index.mine.has(norm(guess.topic)) &&
    !/\s/.test(guess.topic.trim()) &&
    guess.topic.length < 8 &&
    !nameHas(file.name, guess.topic)
  ) {
    guess.topic = null
  }
  let folder: string | null = null
  let label = ''
  let subject: string | null = null
  let type: string | null = null
  // A topic learned from a folder name must be clear; the user's own topics may be a best guess.
  if (guess.topic && (guess.sure || (loose && index.mine.has(norm(guess.topic))))) {
    const home = index.homes.get(norm(guess.topic)) ?? path.join(index.root, guess.topic)
    folder = guess.type
      ? (childNamed(index, home, guess.type) ?? path.join(home, guess.type))
      : home
    subject = guess.topic
    type = guess.type
    label = [subject, type].filter(Boolean).join(' · ')
  } else if (guess.type && loose) {
    // Organised folders only give up a file when its topic is clear, never by type alone.
    folder = typeHome(index, guess.type)
    type = guess.type
    label = type
  } else if (loose) {
    // Nothing about what it is: by kind, into a folder of that name if the drive has one.
    const kind = categoryOf(file.name, file.ext)
    if (kind === 'other') return null
    const category = CATEGORY_LABELS[kind]
    const existing = (index.byName.get(norm(category)) ?? []).find(
      (f) => !f.inDump && f.depth === 1
    )
    // Telegram Desktop's files are filed like the Downloads it sits in.
    const appDir = APP_SAVE_FOLDERS.some((n) => norm(n) === norm(path.basename(file.folder)))
    folder = existing?.path ?? path.join(appDir ? path.dirname(file.folder) : file.folder, category)
    label = category
  }
  if (!folder) return null
  const to = path.join(folder, file.name)
  if (to.toLowerCase() === file.path.toLowerCase()) return null
  const unsure = !!subject && !guess.sure
  return {
    kind: 'move',
    file,
    to,
    subject,
    type,
    unsure,
    ruleId: BUILT_IN.drive,
    ruleName: label + (unsure ? ' (best guess)' : '')
  }
}

/**
 * Where a file of a known type but no known topic goes. A folder of that name that belongs to
 * no topic (D:\Documents\CV) is used as it is. Labs folders that each sit in a subject
 * (School\Year-4\IR\Lab) are not: the file goes beside the subjects (School\Year-4\Labs),
 * since which subject it belongs to is not known.
 */
function typeHome(index: DriveIndex, type: string): string {
  const homes = [...index.homes.values()].map((h) => h.toLowerCase() + path.sep)
  const inTopic = (p: string): boolean =>
    homes.some((h) => (p.toLowerCase() + path.sep).startsWith(h))
  const named = (t: string): FolderNode[] =>
    [...(index.byName.get(norm(t)) ?? []), ...(index.byName.get(one(t)) ?? [])].filter(
      (f) =>
        !f.inDump &&
        !index.projectAreas.some((a) => (f.path.toLowerCase() + path.sep).startsWith(a))
    )
  // A folder of that name that belongs to no topic: D:\Documents\CV.
  const free = named(type).find((f) => f.depth <= 3 && !inTopic(f.path))
  if (free) return free.path
  if (SCHOOL_TYPES.has(one(type))) {
    // School work of unknown subject: beside the subjects that have Labs, Lessons… folders.
    const found = [...SCHOOL_TYPES]
      .flatMap((t) => named(t))
      .filter((f) => inTopic(f.path) || f.depth > 3)
    if (found.length) {
      const subjects = found.map((f) => path.dirname(f.path))
      let common = subjects[0]
      for (const p of subjects) {
        while (!(p.toLowerCase() + path.sep).startsWith(common.toLowerCase() + path.sep))
          common = path.dirname(common)
      }
      if (subjects.every((p) => p.toLowerCase() === common.toLowerCase()))
        common = path.dirname(common)
      if (common.toLowerCase() !== index.root.toLowerCase()) return path.join(common, type)
    }
  }
  return path.join(index.docsBase, type)
}

/** Stray copies of a topic folder, inside dump folders, gathered into the topic's home. */
export function gatherPlans(index: DriveIndex): Map<string, string> {
  const moves = new Map<string, string>() // stray folder -> home
  for (const [k, home] of index.homes) {
    for (const f of index.byName.get(k) ?? []) {
      if (f.path === home || !(f.inDump || isDump(path.basename(path.dirname(f.path))))) continue
      const h = home.toLowerCase() + path.sep
      const s = f.path.toLowerCase() + path.sep
      if (h.startsWith(s) || s.startsWith(h)) continue
      moves.set(f.path, home)
    }
  }
  return moves
}

/** Every move for a whole drive: gathered strays first, then each loose or misplaced file. */
export async function planDrive(
  map: DriveMap,
  index: DriveIndex,
  types: WordList[],
  skip: (f: FileInfo) => boolean,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<Plan[]> {
  const strays = gatherPlans(index)
  const plans: Plan[] = []
  const strayOf = (f: FileInfo): [string, string] | null => {
    for (const [from, home] of strays) {
      if (f.path.toLowerCase().startsWith(from.toLowerCase() + path.sep)) return [from, home]
    }
    return null
  }
  let done = 0
  const queue = map.files.filter((f) => !skip(f))
  const work = async (f: FileInfo): Promise<void> => {
    const stray = strayOf(f)
    if (stray) {
      const [from, home] = stray
      plans.push({
        kind: 'move',
        file: f,
        to: path.join(home, path.relative(from, f.path)),
        ruleId: BUILT_IN.gather,
        ruleName: `Gathered into ${path.basename(home)}`
      })
    } else {
      const p = await planOnDrive(f, index, types)
      if (p) plans.push(p)
    }
    if (++done % 50 === 0) onProgress?.(done, queue.length)
  }
  // A few at a time: reading PDFs is the slow part.
  let i = 0
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < queue.length) {
        signal?.throwIfAborted()
        await work(queue[i++])
      }
    })
  )
  onProgress?.(queue.length, queue.length)
  return plans.sort((a, b) =>
    a.kind === 'move' && b.kind === 'move' ? a.to.localeCompare(b.to) : 0
  )
}
