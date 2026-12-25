// Types shared by the main process (engine) and the window (UI).

export const CATEGORIES = [
  'screenshots',
  'images',
  'pdfs',
  'documents',
  'slides',
  'spreadsheets',
  'ebooks',
  'archives',
  'installers',
  'videos',
  'audio',
  'code',
  'fonts',
  'design',
  'other'
] as const

export type Category = (typeof CATEGORIES)[number]

/** All the conditions a rule sets must match. An empty condition matches every file. */
export interface Condition {
  categories?: Category[]
  /** Without the dot, lower case: ['pdf', 'docx']. */
  extensions?: string[]
  /** Matches when the file name contains any of these (case ignored). */
  nameContains?: string[]
  /** A JavaScript regular expression, tested against the file name (case ignored). */
  namePattern?: string
  minSizeMB?: number
  maxSizeMB?: number
  /** Only files last changed more than this many days ago. Such rules are also checked every hour. */
  olderThanDays?: number
  /** Only files in this watched folder (its path). Empty = any watched folder. */
  fromFolder?: string
}

export type Action =
  /** `to` and `rename` are templates, see TEMPLATE_TOKENS. */
  { type: 'move'; to: string; rename?: string } | { type: 'trash' } | { type: 'leave' }

export interface Rule {
  id: string
  name: string
  enabled: boolean
  when: Condition
  action: Action
}

/** A named list of words: a topic (Networking, Car, Bank…) or a document type (Invoices, Labs…). */
export interface WordList {
  name: string
  keywords: string[]
}

export interface Learned {
  folder: string
  words: string[]
  text?: string[]
  count: number
  at: number
}

export interface WatchedFolder {
  path: string
  enabled: boolean
  /** Set for folders on a sorted drive: new files go into that drive's own folders. */
  drive?: string
}

/** A folder a drive sort left alone, and why. */
export interface DriveSkip {
  path: string
  why: 'app' | 'code'
}

export interface SearchHit {
  path: string
  name: string
  folder: string
  size: number
  mtimeMs: number
  snippet: string
}

/** What could go to free up space. Nothing has been changed yet. */
export interface SpaceScan {
  roots: string[]
  files: number
  /** Identical files: one is kept, the extra copies can go to the Recycle Bin. */
  duplicates: { keep: string; extra: FileInfo[]; size: number }[]
  /** Versions of one document in one folder: the newest stays, the rest can move to `to`. */
  versions: { keep: string; older: FileInfo[]; to: string }[]
  empty: string[]
  installers: FileInfo[]
  big: FileInfo[]
}

/** What a file looks like: a picture of it, or else its first words. */
export interface FileLook {
  image: string | null
  text: string
  size: number
  mtimeMs: number
}

export interface BrowseItem {
  name: string
  path: string
  folder: boolean
  size: number
  mtimeMs: number
}

export interface BrowseLevel {
  folder: string
  /** Every folder from the drive down to this one. */
  trail: string[]
  /** The file that was asked for. */
  at: string | null
  items: BrowseItem[]
}

export interface DriveProgress {
  stage: 'looking' | 'reading' | 'comparing'
  count: number
  total?: number
  folder?: string
}

export interface Suggestion extends SizeItem {
  why: 'cache' | 'temp' | 'crash' | 'partial' | 'copy' | 'installed' | 'installer' | 'old'
  /** For a copy: the one that stays. */
  keep?: { path: string; mtimeMs: number }
  effect?: string
  /** For a cache: a file that exists while its app is open. */
  lock?: string
}

export interface DriveSpace {
  path: string
  total: number
  free: number
}
export interface SizeProgress {
  root: string
  files: number
  bytes: number
  folder: string
}
export interface SizeItem {
  name: string
  path: string
  /** Space taken on the disk. `length` is what the files hold, which is more for cloud files. */
  size: number
  length: number
  files: number
  folders: number
  mtimeMs: number
  folder: boolean
}
export interface SizeReport {
  biggest: SizeItem[]
  types: { ext: string; size: number; files: number }[]
}
export interface SizeLevel {
  root: string
  path: string
  size: number
  length: number
  files: number
  folders: number
  mtimeMs: number
  /** Folders Windows would not let Tidy look into. */
  blocked: number
  items: SizeItem[]
  /** Everything too small to list. */
  rest: { size: number; length: number; files: number }
}

/** What sorting a whole drive would do. */
export interface DriveScan {
  root: string
  plans: Plan[]
  skipped: DriveSkip[]
  /** Files looked at. */
  files: number
  /** True when the drive held more files than Tidy looks at in one go. */
  partial: boolean
  /** The folders to keep watching afterwards: the drive's top level and its dump folders. */
  watch: string[]
}

export interface Settings {
  folders: WatchedFolder[]
  /** In order: the first enabled rule that matches decides. */
  rules: Rule[]
  autoSort: boolean
  sortTo: string
  /** 'auto': tidy new files as they arrive. 'ask': hold them in the inbox for review. */
  mode: 'auto' | 'ask'
  /** Wait until a file has not changed for this long before touching it. */
  settleSeconds: number
  /** When the same file (same bytes) is already at the destination. */
  duplicates: 'trash' | 'keep-both'
  /** Leave shortcuts (.lnk, .url) where they are. */
  skipShortcuts: boolean
  notify: boolean
  runAtLogin: boolean
  paused: boolean
  /**
   * Sort by what a file is about: it goes to <contentFolder>/<Topic>/<Type>, or
   * <contentFolder>/<Type> when no topic fits. Read from the name and the first pages.
   */
  /** Also watch the folders chat apps save into, inside a watched folder (Telegram Desktop…). */
  watchAppFolders: boolean
  /** Name files like scan0042.pdf from what is written in them. */
  betterNames: boolean
  /** Read the text in pictures and scanned PDFs (Windows' own text recognition, offline). */
  readScans: boolean
  learned: Learned[]
  contentSort: boolean
  topics: WordList[]
  types: WordList[]
  /** A folder template, like the rules' "to". */
  contentFolder: string
}

export interface FileInfo {
  path: string
  name: string
  /** Lower case, without the dot. '' if none. */
  ext: string
  size: number
  mtimeMs: number
  /** The watched folder the file is in. */
  folder: string
  dateMs?: number
  /** When it was made. Unknown for a made-up file. */
  bornMs?: number
  /** Only in the cloud: reading it would download it. */
  online?: boolean
}

export type Plan =
  | {
      kind: 'move'
      file: FileInfo
      to: string
      ruleId: string
      ruleName: string
      subject?: string | null
      type?: string | null
      /** The subject is a best guess, so it waits for a yes. */
      unsure?: boolean
      other?: { label: string; folder: string }
    }
  | { kind: 'trash'; file: FileInfo; ruleId: string; ruleName: string; reason: string }
  | { kind: 'none'; file: FileInfo; reason: string; ruleId?: string; ruleName?: string }

export interface ActivityEntry {
  id: string
  at: number
  kind: 'moved' | 'trashed' | 'duplicate' | 'failed' | 'undone'
  from: string
  /** Where it ended up: for 'duplicate', the identical file that was kept. */
  to?: string
  size: number
  ruleName?: string
  error?: string
  /** For moved entries: set when the move was undone. */
  undoneAt?: number
  /** The topmost folder that had to be made for it, so undoing can take it away again. */
  made?: string
  /** Everything filed by one press of File (or one clean-up) shares this, for undoing it all. */
  batch?: string
}

export interface Undone {
  undone: number
  failed: number
  /** The files that went back: `from` is where each one is now. */
  back: ActivityEntry[]
}

export interface InboxItem {
  plan: Plan
  addedAt: number
  /** A new file, or one that got old enough for a rule. */
  origin: 'new' | 'age'
}

export interface Status {
  watching: string[]
  autoSort: boolean
  sortTo: string
  paused: boolean
  mode: Settings['mode']
  inbox: number
  undoable: number
  today: { files: number; duplicateBytes: number }
  week: { files: number; duplicateBytes: number }
  problems: { folder: string; error: string }[]
  /** Chat apps' save folders (Telegram Desktop…) watched along with the folder they are in. */
  apps: string[]
}

/** A folder Tidy files things into, as shown on Home. */
export interface Shelf {
  path: string
  name: string
  /** Files in it now, subfolders included (counted up to 9999). */
  files: number
  /** How many Tidy put there (not undone), and when it last did. */
  filed: number
  lastAt: number
}

export interface RuleTestResult {
  plan: Plan
  category: Category
}

export interface Update {
  version: string
  how: 'restart' | 'download'
}

export type KindCounts = Partial<Record<Category, number>>

/** Everything the window can ask the main process. */
export interface TidyApi {
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<Settings>
  status(): Promise<Status>
  activity(limit?: number): Promise<ActivityEntry[]>
  undo(entryId: string): Promise<ActivityEntry>
  /** Undo everything filed together: one press of File, or a whole drive clean-up. */
  undoBatch(batch: string, onProgress?: (done: number) => void): Promise<Undone>
  undoAll(onProgress?: (done: number) => void): Promise<Undone>
  /** Move a file Tidy filed into another folder, and remember files like it go there. */
  refile(entryId: string, folder: string): Promise<ActivityEntry>
  preview(folder?: string, into?: string, onProgress?: (p: DriveProgress) => void): Promise<Plan[]>
  /** Carry out these plans (as returned by preview or inbox). */
  apply(plans: Plan[], onProgress?: (done: number) => void): Promise<ActivityEntry[]>
  /** The folders Tidy has filed into, most used first. */
  shelves(): Promise<Shelf[]>
  inbox(): Promise<InboxItem[]>
  dismissInbox(paths: string[]): Promise<void>
  /** Files the user chose to leave where they are. */
  leftAlone(): Promise<string[]>
  /**
   * Which rule would handle a file with this name, without touching anything.
   * Pass `rules` to test unsaved edits.
   */
  testRule(
    name: string,
    folder: string,
    sizeMB: number,
    ageDays: number,
    rules?: Rule[]
  ): Promise<RuleTestResult>
  /** The system's own folder window. */
  pickFolder(): Promise<string | null>
  pickPlaces(): Promise<{ places: string[]; system: boolean }>
  /** The folder picked in Tidy's own window. */
  choose(folder: string): Promise<string>
  makeFolder(parent: string, name: string): Promise<string>
  drives(): Promise<string[]>
  driveSpace(): Promise<DriveSpace[]>
  /** False on a Mac where Tidy may not open every folder. */
  fullAccess(): Promise<boolean>
  /** Opens the Mac setting that lets Tidy read every folder. */
  allowAll(): Promise<void>
  /** Add up everything on a drive. Only looks, never changes a file. */
  scanSizes(root: string): Promise<SizeLevel>
  stopSizes(): Promise<void>
  openSize(folder: string, root: string): Promise<SizeLevel | null>
  /** Why something from a scan may not be deleted, or null. */
  keepReason(path: string): Promise<string | null>
  /** What stops working, or changes elsewhere, when this is deleted. */
  deleteEffects(path: string): Promise<string[]>
  /** Send something from a scan to the Recycle Bin. */
  removeSize(path: string): Promise<void>
  suggestSizes(root: string): Promise<Suggestion[]>
  /** Only takes paths that suggestSizes gave, and only while they have not changed. */
  removeSuggested(root: string, paths: string[]): Promise<{ gone: string[]; freed: number }>
  /** Bytes the Recycle Bin of this drive still holds. 0 for a folder. */
  binSize(root: string): Promise<number>
  openBin(): Promise<void>
  sizeMenu(path: string): Promise<'show' | 'delete' | null>
  exportSizes(name: string, csv: string): Promise<boolean>
  sizeReport(root: string): Promise<SizeReport | null>
  search(query: string): Promise<{
    hits: SearchHit[]
    indexed: number
    building: boolean
    /** There are more files than Tidy keeps in the list. */
    full: boolean
  }>
  openFile(path: string): Promise<void>
  /** Find space to free in the watched folders (root null) or in a drive or folder. */
  scanSpace(root: string | null, onProgress?: (p: DriveProgress) => void): Promise<SpaceScan | null>
  /** Send empty folders to the Recycle Bin (each checked again first). Returns how many went. */
  removeFolders(paths: string[]): Promise<number>
  /** Look through a whole drive (or big folder) and say where everything would go. */
  scanDrive(root: string, onProgress?: (p: DriveProgress) => void): Promise<DriveScan | null>
  /** The stopped scan gives null. */
  stopScan(which: 'drive' | 'space'): Promise<void>
  look(path: string): Promise<FileLook>
  browse(path: string): Promise<BrowseLevel>
  /** Leaves Tidy: opens a folder, or shows a file selected in its folder. */
  showInFolder(path: string): Promise<void>
  /** The user's standard folders ({downloads}, {pictures}, …) and every template token. */
  knownFolders(): Promise<{
    folders: Record<string, string>
    tokens: { token: string; meaning: string }[]
  }>
  version(): Promise<{ current: string; next: Update | null }>
  applyUpdate(): Promise<void>
  /** The standard folders this computer has. */
  usualFolders(): Promise<string[]>
  countKinds(folder: string): Promise<KindCounts>
  /** False until the user has finished the welcome screen once. */
  setupDone(): Promise<boolean>
  /** Something changed (a file was sorted, settings saved): reload what is shown. */
  onChange(listener: () => void): () => void
  /** The tray menu asks for a screen ("Tidy now…" opens the preview). */
  onNavigate(listener: (screen: string) => void): () => void
  onSizeProgress(listener: (p: SizeProgress) => void): () => void
}
