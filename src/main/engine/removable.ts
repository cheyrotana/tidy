import path from 'node:path'
import type { KnownFolders } from './template'
import { isDrive } from './platform'
import { unsafeFolder } from './tidy'

const SYSTEM = [
  /^[a-z]:\\(windows|windows\.old|\$[^\\]*|program files|program files \(x86\)|programdata|recovery|boot|efi|perflogs|msocache|config\.msi|system volume information|documents and settings)(\\|$)/,
  /^[a-z]:\\([^\\]+\.(sys|mui)|bootmgr|bootnxt)$/,
  /^[a-z]:\\users(\\[^\\]+)?$/,
  /^[a-z]:\\users\\[^\\]+\\ntuser[^\\]*$/
]
const MAC_SYSTEM = [
  /^\/[^/]+$/,
  /^\/users\/[^/]+$/,
  /^\/users\/[^/]+\/\.trash(\/|$)/,
  /^\/users\/[^/]+\/library\/(mobile documents|cloudstorage)(\/[^/]+)?$/,
  /^\/volumes\/[^/]+\/(\.[^/]+|system|library|applications|private|usr|bin|sbin|users|backups\.backupdb)(\/|$)/,
  // One library or app that a Mac shows as a single file: a part of it is not for deleting.
  /\.(photoslibrary|musiclibrary|tvlibrary)(\/|$)/,
  /\.(app|bundle|framework|plugin|kext)\//
]

const holds = (outer: string, inner: string): boolean =>
  (path.resolve(inner).toLowerCase() + path.sep).startsWith(outer.toLowerCase() + path.sep)

const othersHome = (lower: string, home: string): boolean =>
  /^\/users\/(?!shared\/)/.test(lower) && !holds(home, lower)

export function whyKeep(target: string, known: KnownFolders, own: string[]): string | null {
  const p = path.resolve(target)
  const lower = p.toLowerCase()
  if (
    isDrive(p) ||
    (path.sep === '/' ? MAC_SYSTEM : SYSTEM).some((re) => re.test(lower)) ||
    othersHome(lower, known.home) ||
    unsafeFolder(p, known) ||
    [...Object.values(known), ...own].some((k) => holds(p, k))
  )
    return 'Tidy does not delete system, app or main user folders'
  if (own.some((k) => holds(path.resolve(k), p))) return 'Tidy needs this to work'
  return null
}
