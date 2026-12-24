import { createHash } from 'node:crypto'
import { createReadStream, promises as fs } from 'original-fs'
import path from 'node:path'
import { BIN, isFinderNote } from './platform'
import type { ActivityEntry, Plan, Settings } from '../../shared/types'
import { splitName } from '../../shared/classify'

export interface ExecutorDeps {
  /** Send to the Recycle Bin / Trash. Never a permanent delete. */
  trash(filePath: string): Promise<void>
  now(): number
  id(): string
  /** Wait before retrying a file that Windows reports as busy. Tests pass a no-op. */
  sleep?(ms: number): Promise<void>
}

const exists = async (p: string): Promise<boolean> =>
  fs.stat(p).then(
    () => true,
    () => false
  )

export async function hashFile(p: string, signal?: AbortSignal): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(p)) {
    signal?.throwIfAborted()
    hash.update(chunk as Buffer)
  }
  return hash.digest('hex')
}

/** "a.pdf" -> "a (1).pdf", "a (2).pdf", … the first name not taken in that folder. */
export async function freeName(target: string): Promise<string> {
  if (!(await exists(target))) return target
  const dir = path.dirname(target)
  const { base, suffix } = splitName(path.basename(target))
  const stem = base.replace(/ \(\d+\)$/, '')
  for (let i = 1; i < 10_000; i++) {
    const candidate = path.join(dir, `${stem} (${i})${suffix}`)
    if (!(await exists(candidate))) return candidate
  }
  throw new Error('No free file name left in ' + dir)
}

/**
 * A file in `folder` with exactly the same bytes as `file`, if there is one.
 * Only files of the same size are read, so this stays cheap.
 */
export async function findDuplicate(file: string, folder: string): Promise<string | null> {
  let size: number
  try {
    size = (await fs.stat(file)).size
  } catch {
    return null
  }
  let names: string[]
  try {
    names = await fs.readdir(folder)
  } catch {
    return null
  }
  let hash: string | null = null
  for (const name of names) {
    const other = path.join(folder, name)
    if (path.resolve(other).toLowerCase() === path.resolve(file).toLowerCase()) continue
    const st = await fs.stat(other).catch(() => null)
    if (!st?.isFile() || st.size !== size) continue
    hash ??= await hashFile(file)
    if ((await hashFile(other)) === hash) return other
  }
  return null
}

const BUSY = new Set(['EBUSY', 'EPERM', 'EACCES'])

/** Rename, falling back to copy + delete across drives. Retries while Windows holds the file. */
async function moveFile(
  from: string,
  to: string,
  sleep: (ms: number) => Promise<void>
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      // Checked right before the rename: Tidy never replaces an existing file.
      if (await exists(to))
        throw Object.assign(new Error('Destination appeared: ' + to), { code: 'EEXIST' })
      await fs.rename(from, to)
      return
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? ''
      if (code === 'EXDEV') {
        await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL)
        await fs.unlink(from)
        return
      }
      if (BUSY.has(code) && attempt < 4) {
        await sleep(750 * (attempt + 1))
        continue
      }
      throw e
    }
  }
}

function message(e: unknown): string {
  const err = e as NodeJS.ErrnoException
  switch (err?.code) {
    case 'ENOENT':
      return 'The file is no longer there'
    case 'EBUSY':
    case 'EPERM':
    case 'EACCES':
      return 'The file is open in another app or Tidy may not change it'
    case 'ENOSPC':
      return 'The destination drive is full'
    default:
      return err?.message ?? String(e)
  }
}

export class Executor {
  private readonly sleep: (ms: number) => Promise<void>

  constructor(
    private readonly deps: ExecutorDeps,
    private readonly settings: () => Pick<Settings, 'duplicates'>
  ) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  }

  private entry(
    kind: ActivityEntry['kind'],
    plan: Plan,
    extra: Partial<ActivityEntry> = {}
  ): ActivityEntry {
    return {
      id: this.deps.id(),
      at: this.deps.now(),
      kind,
      from: plan.file.path,
      size: plan.file.size,
      ruleName: plan.ruleName,
      ...extra
    }
  }

  /** Carries out one plan. Returns null for plans that do nothing. Never throws. */
  async run(plan: Plan): Promise<ActivityEntry | null> {
    if (plan.kind === 'none') return null
    try {
      if (!(await exists(plan.file.path))) throw Object.assign(new Error(), { code: 'ENOENT' })

      if (plan.kind === 'trash') {
        await this.deps.trash(plan.file.path)
        return this.entry('trashed', plan)
      }

      const folder = path.dirname(plan.to)
      const made = await fs.mkdir(folder, { recursive: true })

      if (this.settings().duplicates === 'trash') {
        const twin = await findDuplicate(plan.file.path, folder)
        if (twin) {
          await this.deps.trash(plan.file.path)
          return this.entry('duplicate', plan, { to: twin })
        }
      }

      const to = await freeName(plan.to)
      await moveFile(plan.file.path, to, this.sleep)
      return this.entry('moved', plan, { to, ...(made && { made: path.resolve(made) }) })
    } catch (e) {
      return this.entry('failed', plan, { error: message(e) })
    }
  }

  /** Puts a moved file back where it was. The entry is returned with undoneAt set. */
  async undo(entry: ActivityEntry): Promise<ActivityEntry> {
    if (entry.kind === 'duplicate' && entry.to) return this.copyBack(entry, entry.to)
    if (entry.kind !== 'moved' || !entry.to) {
      throw new Error(
        entry.kind === 'trashed' ? `Restore it from the ${BIN}.` : 'This cannot be undone.'
      )
    }
    if (entry.undoneAt) return entry
    if (!(await exists(entry.to))) throw new Error('The file is no longer where Tidy put it.')
    await fs.mkdir(path.dirname(entry.from), { recursive: true })
    const back = await freeName(entry.from)
    try {
      await moveFile(entry.to, back, this.sleep)
    } catch (e) {
      throw new Error(message(e), { cause: e })
    }
    await this.clearEmpty(entry)
    return { ...entry, undoneAt: this.deps.now(), from: back }
  }

  /** An exact copy went to the bin: the one that stayed is copied to where it was. */
  private async copyBack(entry: ActivityEntry, twin: string): Promise<ActivityEntry> {
    if (entry.undoneAt) return entry
    const st = await fs.stat(twin).catch(() => null)
    if (!st || st.size !== entry.size || st.mtimeMs > entry.at)
      throw new Error(`The copy that stayed has changed. Restore this one from the ${BIN}.`)
    try {
      await fs.mkdir(path.dirname(entry.from), { recursive: true })
      const back = await freeName(entry.from)
      await fs.copyFile(twin, back, fs.constants.COPYFILE_EXCL)
      return { ...entry, undoneAt: this.deps.now(), from: back }
    } catch (e) {
      throw new Error(message(e), { cause: e })
    }
  }

  /** Takes away the folders that were made for this file, as far as they are empty now. */
  async clearEmpty({ to, made }: ActivityEntry): Promise<void> {
    if (!to) return
    let dir = path.dirname(to)
    while ((await removeIfEmpty(dir)) && made && dir.length > made.length) dir = path.dirname(dir)
  }
}

// Undoing the only file Tidy put in "PDFs/2026-12" should not leave an empty folder behind.
async function removeIfEmpty(folder: string): Promise<boolean> {
  try {
    const left = await fs.readdir(folder)
    if (!left.every(isFinderNote)) return false
    for (const name of left) await fs.unlink(path.join(folder, name))
    await fs.rmdir(folder)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT'
  }
}
