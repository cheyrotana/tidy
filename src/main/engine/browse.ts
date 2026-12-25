import { promises as fs } from 'original-fs'
import path from 'node:path'
import type { BrowseItem, BrowseLevel } from '../../shared/types'
import { isMac } from './platform'

const NOISE = new Set([
  'desktop.ini',
  'thumbs.db',
  '.ds_store',
  '$recycle.bin',
  'system volume information'
])
const hidden = (name: string): boolean =>
  NOISE.has(name.toLowerCase()) || (isMac && name.startsWith('.'))

const isApp = (name: string): boolean => isMac && name.toLowerCase().endsWith('.app')

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function trailOf(folder: string): string[] {
  const up = path.dirname(folder)
  return up === folder ? [folder] : [...trailOf(up), folder]
}

/** A folder gives what is in it, a file its folder, and something gone the nearest folder left. */
export async function browse(target: string): Promise<BrowseLevel> {
  let folder = path.resolve(target)
  let at: string | null = null
  for (;;) {
    const st = await fs.stat(folder).catch(() => null)
    if (st?.isDirectory() && !isApp(folder)) break
    const up = path.dirname(folder)
    if (up === folder) throw new Error('That folder is no longer there.')
    at = st ? folder : null
    folder = up
  }
  const names = await fs.readdir(folder).catch(() => {
    throw new Error(`Tidy may not open “${path.basename(folder) || folder}”.`)
  })
  const items = await Promise.all(
    names
      .map((name) => ({ name, path: path.join(folder, name) }))
      .filter((i) => i.path === at || !hidden(i.name))
      .map(async (i): Promise<BrowseItem> => {
        const st = await fs.stat(i.path).catch(() => null)
        return {
          ...i,
          folder: !!st?.isDirectory() && !isApp(i.name),
          size: st?.size ?? 0,
          mtimeMs: st?.mtimeMs ?? 0
        }
      })
  )
  items.sort((a, b) => Number(b.folder) - Number(a.folder) || order.compare(a.name, b.name))
  return { folder, trail: trailOf(folder), at, items }
}

export async function makeFolder(parent: string, name: string): Promise<string> {
  const clean = name.trim()
  if (!clean || /[\\/:*?"<>|]/.test(clean) || clean.endsWith('.'))
    throw new Error('That name cannot be used.')
  const made = path.join(parent, clean)
  await fs.mkdir(made).catch((e: NodeJS.ErrnoException) => {
    throw new Error(
      e.code === 'EEXIST' ? 'That name is already used here.' : 'The folder could not be made here.'
    )
  })
  return made
}
