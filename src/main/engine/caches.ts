import { promises as fs } from 'original-fs'
import path from 'node:path'

export interface AppData {
  /** Where Windows apps keep their data, or null on a Mac. */
  local: string | null
  roaming: string | null
  /** The user folder on a Mac, or null on Windows. */
  macHome: string | null
}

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

const MAC = [
  ['pip', 'Library/Caches/pip'],
  ['npm', '.npm/_cacache'],
  ['Yarn', 'Library/Caches/Yarn'],
  ['Homebrew', 'Library/Caches/Homebrew'],
  ['Electron', 'Library/Caches/electron'],
  ['Electron Builder', 'Library/Caches/electron-builder']
]
const MAC_BROWSERS = [
  ['Chrome', 'Google/Chrome'],
  ['Edge', 'Microsoft Edge'],
  ['Brave', 'BraveSoftware/Brave-Browser']
]
const PROFILE = /^(Default|Profile \d+)$/
const again = (name: string): string => `${name} downloads again when it needs to`
const slower = (name: string): string => `Websites open slower in ${name} the first time`

async function macCaches(home: string): Promise<Cache[]> {
  const support = path.join(home, 'Library/Application Support')
  const out: Cache[] = MAC.map(([name, rel]) => ({
    name: `${name} cache`,
    path: path.join(home, rel),
    effect: again(name)
  }))
  for (const [name, rel] of MAC_BROWSERS) {
    const caches = path.join(home, 'Library/Caches', rel)
    const profiles = await fs.readdir(caches).catch(() => [])
    for (const p of profiles.filter((n) => PROFILE.test(n)))
      for (const kind of ['Cache', 'Code Cache'])
        out.push({
          name: `${name} ${kind.toLowerCase()}`,
          path: path.join(caches, p, kind),
          effect: slower(name),
          lock: path.join(support, rel, 'SingletonLock')
        })
  }
  out.push(
    {
      name: 'Xcode build files',
      path: path.join(home, 'Library/Developer/Xcode/DerivedData'),
      effect: 'Xcode builds your projects from the start again'
    },
    {
      name: 'VS Code extension downloads',
      path: path.join(support, 'Code/CachedExtensionVSIXs'),
      effect: 'VS Code downloads extensions again to reinstall them'
    }
  )
  return out
}

// Only folders the app itself fills again when it needs them. Never add one that holds
// sign-ins, settings, offline data, or packages that projects link to (pnpm, uv, NuGet).
export async function knownCaches({ local, roaming, macHome }: AppData): Promise<Cache[]> {
  const out: Cache[] = macHome ? await macCaches(macHome) : []
  if (local) {
    for (const [name, rel] of LOCAL)
      out.push({
        name: `${name} cache`,
        path: path.join(local, rel),
        effect: again(name)
      })
    for (const [name, rel] of BROWSERS) {
      const data = path.join(local, rel)
      const profiles = await fs.readdir(data).catch(() => [])
      for (const p of profiles.filter((n) => PROFILE.test(n)))
        for (const kind of ['Cache', 'Code Cache'])
          out.push({
            name: `${name} ${kind.toLowerCase()}`,
            path: path.join(data, p, kind),
            effect: slower(name),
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
