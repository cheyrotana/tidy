import path from 'node:path'
import type { KnownFolders } from './template'
import { unsafeFolder } from './tidy'

const SYSTEM = [
  /^[a-z]:\\(windows|windows\.old|\$[^\\]*|program files|program files \(x86\)|programdata|recovery|boot|efi|perflogs|msocache|config\.msi|system volume information|documents and settings)(\\|$)/,
  /^[a-z]:\\([^\\]+\.(sys|mui)|bootmgr|bootnxt)$/,
  /^[a-z]:\\users(\\[^\\]+)?$/,
  /^[a-z]:\\users\\[^\\]+\\ntuser[^\\]*$/
]

const holds = (outer: string, inner: string): boolean =>
  (path.resolve(inner).toLowerCase() + path.sep).startsWith(outer.toLowerCase() + path.sep)

export function whyKeep(target: string, known: KnownFolders, own: string[]): string | null {
  const p = path.resolve(target)
  const lower = p.toLowerCase()
  if (
    path.dirname(p) === p ||
    SYSTEM.some((re) => re.test(lower)) ||
    unsafeFolder(p, known) ||
    [...Object.values(known), ...own].some((k) => holds(p, k))
  )
    return 'Tidy does not delete system, app or main user folders'
  if (own.some((k) => holds(path.resolve(k), p))) return 'Tidy needs this to work'
  return null
}
