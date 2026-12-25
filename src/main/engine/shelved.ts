import path from 'node:path'
import { isDump } from './drive'
import { plainFolder } from './organize'
import { isDrive } from './platform'
import type { SearchIndex } from './search'
import type { Example } from './similar'
import type { KnownFolders } from './template'
import { key, unsafeFolder } from './unsafe'

const REFRESH = 10 * 60 * 1000

function homesOf(known: KnownFolders): (folder: string) => string | null {
  const general = new Set(Object.values(known).map(key))
  const homes = new Map<string, string | null>()
  const find = (folder: string): string | null => {
    const name = path.basename(folder)
    if (general.has(key(folder)) || isDrive(folder) || isDump(name)) return null
    if (plainFolder(name)) return homeOf(path.dirname(folder))
    return unsafeFolder(folder, known) ? null : folder
  }
  const homeOf = (folder: string): string | null => {
    const k = key(folder)
    let home = homes.get(k)
    if (home === undefined) homes.set(k, (home = find(folder)))
    return home
  }
  return homeOf
}

/** What the files in the user's own folders are about. */
export class Shelved {
  private last: { at: number; built: number; examples: Example[] } | null = null

  constructor(
    private readonly search: SearchIndex,
    private readonly known: KnownFolders,
    private readonly now: () => number
  ) {}

  examples(): Example[] {
    const at = this.now()
    const built = this.search.builtAt
    if (this.last?.built !== built || at - this.last.at >= REFRESH)
      this.last = { at, built, examples: this.search.examples(homesOf(this.known)) }
    return this.last.examples
  }
}
