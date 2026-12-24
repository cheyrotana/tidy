import {
  promises as fs,
  readdirSync,
  statSync,
  watch,
  type FSWatcher,
  type Stats
} from 'original-fs'
import path from 'node:path'

const PARTIAL_SUFFIXES = [
  '.part',
  '.crdownload',
  '.download',
  '.partial',
  '.opdownload',
  '.filepart'
]

/**
 * Why a file that just showed up is not ready to touch yet, or null when it is.
 * Firefox, for one, creates an empty placeholder with the final name while the real
 * data is still going into "name.part".
 */
export async function notReady(filePath: string): Promise<string | null> {
  const st = await fs.stat(filePath).catch(() => null)
  if (!st) return 'gone'
  if (!st.isFile()) return 'not a file'
  if (st.size === 0) return 'empty'
  for (const s of PARTIAL_SUFFIXES) {
    if (
      await fs.stat(filePath + s).then(
        () => true,
        () => false
      )
    )
      return 'still downloading'
  }
  // Windows refuses to open a file for writing while another app is still writing it.
  if (process.platform === 'win32') {
    const handle = await fs.open(filePath, 'r+').catch((e: NodeJS.ErrnoException) => e)
    if (handle instanceof Error) return handle.code === 'EBUSY' ? 'in use' : null
    await handle.close()
  }
  return null
}

const reason = (e: NodeJS.ErrnoException): string => {
  if (e.code === 'ENOENT') return 'Folder not found'
  return e.code === 'EPERM' || e.code === 'EACCES' ? 'Tidy may not open it' : e.message
}

const stamp = (st: Stats): string => `${st.mtimeMs}:${st.size}`

/**
 * Watches the top level of some folders and reports each file once it has stopped
 * changing for `settleMs`. Subfolders are not watched, so the folders Tidy sorts files
 * into (Downloads/PDFs) never trigger it again.
 */
export class FolderWatcher {
  private watchers = new Map<string, FSWatcher>()
  private timers = new Map<string, NodeJS.Timeout>()
  // Windows also reports a change when a file is only opened (its last-access time moves), so a
  // file counts as new only if its size or modified time differs from what was last seen.
  private seen = new Map<string, string>()
  private retry: NodeJS.Timeout | null = null
  private again: NodeJS.Timeout | null = null
  private folders: string[] = []
  private settleMs = 3000

  constructor(
    private readonly onFile: (filePath: string, folder: string) => void,
    private readonly onProblem: (folder: string, error: string | null) => void
  ) {}

  set(folders: string[], settleMs: number): void {
    this.settleMs = settleMs
    this.folders = folders
    for (const [folder, w] of this.watchers) {
      if (!folders.includes(folder)) {
        w.close()
        this.watchers.delete(folder)
        this.lookAgain()
      }
    }
    for (const folder of folders) if (!this.watchers.has(folder)) this.open(folder)
  }

  private open(folder: string): void {
    let opened: FSWatcher | null = null
    try {
      const w = watch(folder, { persistent: false }, (_event, name) => {
        if (name) this.touch(path.join(folder, name.toString()), folder)
      })
      w.on('error', (e) => {
        w.close()
        this.watchers.delete(folder)
        this.onProblem(folder, e.message)
        this.scheduleRetry()
      })
      opened = w
      this.watchers.set(folder, w)
      this.remember(folder)
      this.lookAgain()
      this.onProblem(folder, null)
    } catch (e) {
      // Half open is not watching: without this it would never be tried again.
      opened?.close()
      this.watchers.delete(folder)
      this.onProblem(folder, reason(e as NodeJS.ErrnoException))
      this.scheduleRetry()
    }
  }

  // A Mac can miss files, in every watched folder, that arrive just as any new watching starts.
  lookAgain(): void {
    if (process.platform !== 'darwin') return
    if (this.again) clearTimeout(this.again)
    this.again = setTimeout(() => this.touchUnseen(), 500)
    this.again.unref()
  }

  private stamps(folder: string): [string, string][] {
    return readdirSync(folder).flatMap((name): [string, string][] => {
      const p = path.join(folder, name)
      const st = statSync(p, { throwIfNoEntry: false })
      return st?.isFile() ? [[p, stamp(st)]] : []
    })
  }

  private remember(folder: string): void {
    for (const [p, s] of this.stamps(folder)) this.seen.set(p, s)
  }

  touchUnseen(): void {
    for (const folder of this.watchers.keys())
      try {
        for (const [p, s] of this.stamps(folder))
          if (this.seen.get(p) !== s && !this.timers.has(p)) this.touch(p, folder)
      } catch (e) {
        this.onProblem(folder, (e as Error).message)
      }
  }

  // A folder that is missing (unplugged drive, renamed) is tried again every 30 s.
  private scheduleRetry(): void {
    if (this.retry) return
    this.retry = setTimeout(() => {
      this.retry = null
      for (const folder of this.folders) if (!this.watchers.has(folder)) this.open(folder)
    }, 30_000)
  }

  private touch(filePath: string, folder: string): void {
    clearTimeout(this.timers.get(filePath))
    const before = fs.stat(filePath).then(stamp, () => null)
    this.timers.set(
      filePath,
      setTimeout(async () => {
        this.timers.delete(filePath)
        const st = await fs.stat(filePath).catch(() => null)
        if (!st) this.seen.delete(filePath)
        if (!st || this.seen.get(filePath) === stamp(st)) return
        // A Mac says nothing while a big file is still being copied in, so compare it ourselves.
        if ((await before) !== stamp(st)) return this.touch(filePath, folder)
        const why = await notReady(filePath)
        if (why === null) {
          this.seen.set(filePath, stamp(st))
          this.onFile(filePath, folder)
        } else if (why === 'in use') this.touch(filePath, folder) // look again later
      }, this.settleMs)
    )
  }

  close(): void {
    for (const w of this.watchers.values()) w.close()
    for (const t of this.timers.values()) clearTimeout(t)
    if (this.retry) clearTimeout(this.retry)
    if (this.again) clearTimeout(this.again)
    this.watchers.clear()
    this.timers.clear()
    this.seen.clear()
  }
}
