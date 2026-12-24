import type { SizeItem, SizeLevel, SizeReport, Suggestion } from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { COLOR, folderColor } from './fileColors'

export const colorOf = (i: Pick<SizeItem, 'name' | 'folder'>): string =>
  i.folder ? folderColor(i.name) : COLOR[categoryOf(i.name, splitName(i.name).ext)]

export const share = (part: number, whole: number): string => {
  const p = whole ? (part / whole) * 100 : 0
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
}

export function openRows(
  path: string,
  levels: Record<string, SizeLevel>,
  opened: Set<string>
): SizeItem[] {
  return (levels[path]?.items ?? []).flatMap((i) =>
    i.folder && opened.has(i.path) ? [i, ...openRows(i.path, levels, opened)] : [i]
  )
}

const csv = (rows: (string | number)[][]): string =>
  rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\r\n')

export const itemsCsv = (items: SizeItem[]): string =>
  csv([
    ['Path', 'Size (bytes)', 'On disk (bytes)', 'Files', 'Folders', 'Modified'],
    ...items.map((i) => [
      i.path,
      i.length,
      i.size,
      i.folder ? i.files : '',
      i.folder ? i.folders : '',
      i.mtimeMs ? new Date(i.mtimeMs).toISOString() : ''
    ])
  ])

export const typesCsv = (types: SizeReport['types']): string =>
  csv([
    ['Type', 'On disk (bytes)', 'Files'],
    ...types.map((t) => [t.ext ? `.${t.ext}` : 'No type', t.size, t.files])
  ])

export interface Sort<C> {
  by: C
  down: boolean
}

export function sorted<T extends { size: number }, C extends keyof T>(
  list: T[],
  sort: Sort<C>
): T[] {
  return [...list].sort((a, b) => {
    const x = a[sort.by]
    const y = b[sort.by]
    const by =
      typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y), undefined, { numeric: true })
    return (sort.down ? -by : by) || b.size - a.size
  })
}

export const REASONS: {
  why: Suggestion['why']
  title: string
  ticked: boolean
  effect?: string
}[] = [
  { why: 'cache', title: 'App caches', ticked: true },
  { why: 'temp', title: 'Temporary files', ticked: true },
  { why: 'crash', title: 'Crash reports', ticked: true },
  {
    why: 'partial',
    title: 'Unfinished downloads',
    ticked: true,
    effect: 'These downloads cannot continue'
  },
  { why: 'copy', title: 'Extra copies', ticked: true },
  { why: 'installed', title: 'Installers of apps you have', ticked: false },
  {
    why: 'installer',
    title: 'Old installers',
    ticked: false,
    effect: 'You need to download them again to reinstall'
  },
  {
    why: 'old',
    title: 'Big, untouched for a year',
    ticked: false,
    effect: 'Your own files, there may be no other copy'
  }
]
export const effectOf = (s: Suggestion): string | undefined =>
  s.effect ?? REASONS.find((r) => r.why === s.why)?.effect

export const tickedAtFirst = (list: Suggestion[]): Set<string> =>
  new Set(list.filter((s) => REASONS.find((r) => r.why === s.why)?.ticked).map((s) => s.path))
