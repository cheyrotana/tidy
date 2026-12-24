import type { SizeItem } from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { COLOR, folderColor } from './fileColors'

export const colorOf = (i: Pick<SizeItem, 'name' | 'folder'>): string =>
  i.folder ? folderColor(i.name) : COLOR[categoryOf(i.name, splitName(i.name).ext)]

export const share = (part: number, whole: number): string => {
  const p = whole ? (part / whole) * 100 : 0
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
}
