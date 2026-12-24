import { useEffect, useState } from 'react'
import type { ActivityEntry, Category, Undone } from '../../shared/types'

/**
 * Loads something from the main process, and loads it again whenever Tidy reports a change.
 * The loader given on the first render is the one used.
 */
export function useLive<T>(load: () => Promise<T>): [T | null] {
  const [value, setValue] = useState<T | null>(null)
  const [loader] = useState(() => load)
  useEffect(() => {
    let alive = true
    const run = (): void => void loader().then((v) => alive && setValue(v))
    run()
    const off = window.api.onChange(run)
    return () => {
      alive = false
      off()
    }
  }, [loader])
  return [value]
}

const EVERYTHING = 100_000

export const isMac = navigator.userAgent.includes('Mac')
export const BIN = isMac ? 'Trash' : 'Recycle Bin'
export const SHOW = isMac ? 'Show in Finder' : 'Show in folder'
export const CTRL = isMac ? '⌘' : 'Ctrl+'

export const joinPath = (folder: string, name: string): string => {
  const sep = folder.includes('\\') || /^[a-z]:/i.test(folder) ? '\\' : '/'
  return folder.replace(/[\\/]+$/, '') + sep + name
}

export const inside = (folder: string, p: string): string | null => {
  const base = joinPath(folder, '')
  return p.length > base.length && p.toLowerCase().startsWith(base.toLowerCase())
    ? p.slice(base.length)
    : null
}

export type Known = Record<string, string>

const LABELS: Record<string, string> = {
  downloads: 'Downloads',
  desktop: 'Desktop',
  documents: 'Documents',
  pictures: 'Pictures',
  videos: isMac ? 'Movies' : 'Videos',
  music: 'Music',
  home: 'Home'
}

const sepRe = /[\\/]+/

/** "C:\Users\me\Downloads\PDFs\a.pdf" -> ["Downloads", "PDFs", "a.pdf"]. */
export function pathParts(p: string, known: Known | null): string[] {
  const parts = p.split(sepRe).filter(Boolean)
  if (!known) return parts.slice(-3)
  // The longest standard folder that contains the path names its start.
  let best: { label: string; depth: number } | null = null
  for (const [k, folder] of Object.entries(known)) {
    const fp = folder.split(sepRe).filter(Boolean)
    if (fp.length > parts.length) continue
    if (fp.every((seg, i) => seg.toLowerCase() === parts[i].toLowerCase())) {
      if (!best || fp.length > best.depth) best = { label: LABELS[k] ?? k, depth: fp.length }
    }
  }
  return best ? [best.label, ...parts.slice(best.depth)] : parts
}

/** "Drive C", "USB", or the Mac's own disk. */
export const driveLabel = (p: string): string => {
  const letter = /^([a-z]):\\?$/i.exec(p)?.[1]
  return letter ? `Drive ${letter.toUpperCase()}` : baseName(p) || 'Macintosh HD'
}

export const folderOf = (p: string): string => p.replace(/[\\/][^\\/]*$/, '')
export const baseName = (p: string): string => p.split(sepRe).pop() ?? p

/** Files to put back, and the way to do it. */
export interface GoingBack {
  entries: ActivityEntry[]
  undo: (onProgress: (done: number) => void) => Promise<Undone>
  /** Files thrown away along with them, which stay in the Recycle Bin. */
  binned?: number
}

/** Everything that can go back. An exact copy is made again from the one that stayed. */
export const movedOf = (entries: ActivityEntry[]): ActivityEntry[] =>
  entries.filter((e) => (e.kind === 'moved' || e.kind === 'duplicate') && !e.undoneAt)
export const binnedOf = (entries: ActivityEntry[]): number =>
  entries.filter((e) => e.kind === 'trashed').length

export const allSorted = async (): Promise<GoingBack> => ({
  entries: movedOf(await window.api.activity(EVERYTHING)),
  undo: (onProgress) => window.api.undoAll(onProgress)
})

export async function lastSorted(): Promise<GoingBack | null> {
  const all = await window.api.activity(EVERYTHING)
  const last = movedOf(all)[0]
  if (!last) return null
  const { batch } = last
  if (batch) {
    const same = all.filter((e) => e.batch === batch)
    return {
      entries: movedOf(same),
      binned: binnedOf(same),
      undo: (onProgress) => window.api.undoBatch(batch, onProgress)
    }
  }
  const undo = async (): Promise<Undone> => ({
    undone: 1,
    failed: 0,
    back: [await window.api.undo(last.id)]
  })
  return { entries: [last], undo }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

export function timeAgo(at: number, now = Date.now()): string {
  const s = Math.round((now - at) / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const d = new Date(at)
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  if (at >= today.getTime()) return `Today ${time}`
  if (at >= today.getTime() - 86_400_000) return `Yesterday ${time}`
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ` ${time}`
}

export const CATEGORY_OPTIONS: { id: Category; label: string; example: string }[] = [
  { id: 'screenshots', label: 'Screenshots', example: 'Screenshot 2026-12-22.png' },
  { id: 'images', label: 'Images', example: 'photo.jpg, logo.svg' },
  { id: 'pdfs', label: 'PDFs', example: 'lecture.pdf' },
  { id: 'documents', label: 'Documents', example: 'report.docx, notes.txt' },
  { id: 'slides', label: 'Slides', example: 'deck.pptx' },
  { id: 'spreadsheets', label: 'Spreadsheets', example: 'budget.xlsx, data.csv' },
  { id: 'ebooks', label: 'eBooks', example: 'book.epub' },
  { id: 'archives', label: 'Archives', example: 'files.zip, backup.rar' },
  { id: 'installers', label: 'Installers', example: 'setup.exe, app.apk' },
  { id: 'videos', label: 'Videos', example: 'clip.mp4' },
  { id: 'audio', label: 'Audio', example: 'song.mp3' },
  { id: 'code', label: 'Code', example: 'script.py, data.json' },
  { id: 'fonts', label: 'Fonts', example: 'font.ttf' },
  { id: 'design', label: 'Design', example: 'poster.psd, model.stl' },
  { id: 'other', label: 'Other', example: 'anything else' }
]

export const categoryLabel = (c: Category): string =>
  CATEGORY_OPTIONS.find((o) => o.id === c)?.label ?? c

/** Turns "pdf, .docx  txt" into ['pdf', 'docx', 'txt']. */
export const splitList = (s: string): string[] =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean)

export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  // ipcRenderer.invoke wraps errors: "Error invoking remote method 'x': Error: real message"
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

type KnownInfo = Awaited<ReturnType<typeof window.api.knownFolders>>
let knownPromise: Promise<KnownInfo> | null = null

/** The user's standard folders and the template tokens; they never change while Tidy runs. */
export function useKnown(): KnownInfo | null {
  const [info, setInfo] = useState<KnownInfo | null>(null)
  useEffect(() => {
    knownPromise ??= window.api.knownFolders()
    void knownPromise.then(setInfo)
  }, [])
  return info
}

const DATE_FOLDER =
  /^(\d{4}(-\d{2}){0,2}|\d{2}|january|february|march|april|may|june|july|august|september|october|november|december)$/i

/** The folder a file counts toward on the desk: "Screenshots" for "Screenshots/2026-12/x.png". */
export function shelfOf(filePath: string): string {
  let dir = folderOf(filePath)
  while (DATE_FOLDER.test(baseName(dir)) && folderOf(dir) !== dir) dir = folderOf(dir)
  return dir
}

export const samePath = (a: string, b: string): boolean =>
  a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase()

/** "14 files", "1 file". */
export const files = (n: number): string => `${n} file${n === 1 ? '' : 's'}`
