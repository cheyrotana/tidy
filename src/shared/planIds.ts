export const BUILT_IN = {
  content: 'content',
  learned: 'learned',
  drive: 'drive',
  gather: 'gather',
  organize: 'organize',
  chosen: 'chosen',
  space: 'space'
} as const

const ids = new Set<string>(Object.values(BUILT_IN))
export const isBuiltIn = (id: string): boolean => ids.has(id)
