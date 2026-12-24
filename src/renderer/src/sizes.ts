import type { SizeItem, SizeLevel, SizeReport } from '../../shared/types'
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
