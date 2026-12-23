import type { Category } from '../../shared/types'
import { CATEGORY_LABELS } from '../../shared/classify'

export const COLOR: Record<Category, string> = {
  pdfs: '#f08f78',
  documents: '#93b0f0',
  slides: '#f2ab62',
  spreadsheets: '#8fcf8b',
  images: '#7cc6e2',
  screenshots: '#7cc6e2',
  videos: '#e592b8',
  audio: '#72d0bb',
  archives: '#cfae8c',
  installers: '#bda6e6',
  ebooks: '#d9c46a',
  code: '#b4c2ba',
  fonts: '#b4c2ba',
  design: '#e592b8',
  other: '#93a59b'
}

const FOLDER_COLORS = [
  '#f08f78',
  '#93b0f0',
  '#f2ab62',
  '#8fcf8b',
  '#7cc6e2',
  '#e592b8',
  '#72d0bb',
  '#bda6e6',
  '#cfae8c'
]
const BY_LABEL = new Map(
  Object.entries(CATEGORY_LABELS).map(([id, label]) => [label.toLowerCase(), COLOR[id as Category]])
)

export function folderColor(name?: string): string {
  if (!name) return '#f1cd75'
  const key = name.toLowerCase()
  const hash = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
  return BY_LABEL.get(key) ?? FOLDER_COLORS[hash % FOLDER_COLORS.length]
}
