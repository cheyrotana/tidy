import { promises as fs } from 'original-fs'
import path from 'node:path'

export interface Cache {
  name: string
  path: string
  effect: string
  /** This file exists while the app is open, and then its cache is left alone. */
  lock?: string
}

const BROWSERS = [
  ['Chrome', 'Google/Chrome/User Data'],
  ['Edge', 'Microsoft/Edge/User Data'],
  ['Brave', 'BraveSoftware/Brave-Browser/User Data']
]
const LOCAL = [
  ['pip', 'pip/Cache'],
  ['npm', 'npm-cache/_cacache'],
  ['Yarn', 'Yarn/Cache'],
  ['Electron', 'electron/Cache'],
  ['Electron Builder', 'electron-builder/Cache']
]

// Only folders the app itself fills again when it needs them. Never add one that holds
// sign-ins, settings, offline data, or packages that projects link to (pnpm, uv, NuGet).
export async function knownCaches(local: string | null, roaming: string | null): Promise<Cache[]> {
  const out: Cache[] = []
  if (local) {
    for (const [name, rel] of LOCAL)
      out.push({
        name: `${name} cache`,
        path: path.join(local, rel),
        effect: `${name} downloads again when it needs to`
      })
    for (const [name, rel] of BROWSERS) {
      const data = path.join(local, rel)
      const profiles = await fs.readdir(data).catch(() => [])
      for (const p of profiles.filter((n) => /^(Default|Profile \d+)$/.test(n)))
        for (const kind of ['Cache', 'Code Cache'])
          out.push({
            name: `${name} ${kind.toLowerCase()}`,
            path: path.join(data, p, kind),
            effect: `Websites open slower in ${name} the first time`,
            lock: path.join(data, 'lockfile')
          })
    }
  }
  if (roaming)
    out.push({
      name: 'VS Code extension downloads',
      path: path.join(roaming, 'Code', 'CachedExtensionVSIXs'),
      effect: 'VS Code downloads extensions again to reinstall them'
    })
  return out
}
