import path from 'node:path'
import type { KnownFolders } from './template'

export const key = (p: string): string => path.resolve(p).toLowerCase()

/** Folders Tidy refuses to watch: sorting them would do real damage. */
export function unsafeFolder(folder: string, known: KnownFolders): string | null {
  const p = path.resolve(folder)
  if (path.dirname(p) === p) {
    // Other drives are fine (programs and code on them are left alone); the Windows drive is not.
    return key(p) === key(path.parse(known.home).root)
      ? 'Tidy will not sort the whole system drive. Pick a folder on it, or another drive.'
      : null
  }
  if (key(p) === key(known.home))
    return 'Tidy will not sort your whole user folder. Pick Downloads or Desktop instead.'
  const lower = p.toLowerCase()
  if (/^[a-z]:\\(windows|program files|program files \(x86\)|programdata)(\\|$)/.test(lower)) {
    return 'Tidy will not sort system folders.'
  }
  // App data is off limits, except the temp folder (nothing there depends on its layout).
  const appData =
    /[\\/]appdata([\\/]|$)/.test(lower) && !/[\\/]appdata[\\/]local[\\/]temp([\\/]|$)/.test(lower)
  // iCloud Drive and other cloud folders live inside a Mac's Library, but hold the user's own files.
  // A home folder can also be on another disk.
  const home = key(known.home) + '/library'
  const inLibrary =
    /^\/users\/[^/]+\/library(\/.*)?$/.exec(lower) ??
    (path.sep === '/' && (lower + '/').startsWith(home + '/')
      ? [lower, lower.slice(home.length)]
      : null)
  const macLibrary =
    !!inLibrary && !/^\/(mobile documents|cloudstorage)\/./.test(inLibrary[1] ?? '')
  const macSystem =
    /^\/(usr|bin|sbin|etc|opt|dev|private|system|library|applications|var)(\/|$)/.test(lower) ||
    /^\/(users|volumes)$/.test(lower)
  if (appData || macLibrary || macSystem) {
    return 'Tidy will not sort app or system folders.'
  }
  return null
}
