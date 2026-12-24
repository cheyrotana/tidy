import { promises as fs } from 'original-fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { keepTogether } from './drive'
import type { KnownFolders } from './template'

const HOLDS_MANY =
  /^(games|steamapps|steamlibrary|common|riot games|epic games|xboxgames|windowsapps)$/i
const CLOUD: [RegExp, string][] = [
  [/^onedrive( - .+)?$/i, 'OneDrive'],
  [/^dropbox( \(.+\))?$/i, 'Dropbox'],
  [/^(google drive|my drive|googledrive-.+)$/i, 'Google Drive'],
  [/^(icloud ?drive|mobile documents)$/i, 'iCloud Drive']
]
const DEPTH = 3
const LOOK_IN = 400

const inside = (outer: string, p: string): boolean => {
  const rel = path.relative(outer, p)
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// The user folder looks like a project once an editor keeps its settings there (.vscode, .idea),
// and the temp folder is inside AppData: neither says anything about the files in it.
export const isPlain = (dir: string, known: KnownFolders): boolean =>
  path.dirname(dir) === dir ||
  /[\\/]appdata[\\/]local[\\/]temp$/i.test(dir) ||
  [homedir(), ...Object.values(known)].some((k) => inside(dir, k))

const kindOf = async (dir: string): Promise<ReturnType<typeof keepTogether>> => {
  const entries = await fs.readdir(dir).catch(() => [])
  return keepTogether(path.basename(dir), entries)
}

async function heldIn(folder: string): Promise<string[]> {
  const found: string[] = []
  let level = [folder]
  let looked = 0
  for (let depth = 0; depth < DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const dir of level) {
      const holdsMany = HOLDS_MANY.test(path.basename(dir))
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const e of entries) {
        if (!e.isDirectory() || looked++ > LOOK_IN) continue
        const full = path.join(dir, e.name)
        if (HOLDS_MANY.test(e.name) || !(holdsMany || (await kindOf(full)))) next.push(full)
        else found.push(e.name)
      }
    }
    level = next
  }
  return [...new Set(found)].filter((n) => !/cache$/i.test(n))
}

/** What stops working, or changes elsewhere, when this file or folder is deleted. */
export async function effectsOf(
  target: string,
  known: KnownFolders,
  sortedInto: string[]
): Promise<string[]> {
  const out: string[] = []
  const folder = !!(await fs.lstat(target).catch(() => null))?.isDirectory()
  const chain: string[] = []
  for (let d = folder ? target : path.dirname(target); !isPlain(d, known); d = path.dirname(d))
    chain.unshift(d)

  // .ssh, .aws, .gitconfig, .vscode: hidden, and often the only copy of a key or a sign-in.
  const first = path.basename(chain[0] ?? target)
  const hidden = first.startsWith('.') ? first : null
  if (hidden) out.push(`“${hidden}” may hold an app’s settings, keys or sign-ins`)

  let holdsMany = false
  for (const dir of hidden ? [] : chain) {
    if (HOLDS_MANY.test(path.basename(dir))) {
      holdsMany = true
      continue
    }
    const kind = holdsMany ? 'app' : await kindOf(dir)
    if (!kind) continue
    const name = `“${path.basename(dir)}”`
    const whole = dir === target
    out.push(
      kind === 'code'
        ? `The project ${name} ${whole ? 'will be gone' : 'may stop working'}`
        : `${name} ${whole ? 'will' : 'may'} stop working`
    )
    break
  }
  if (folder && !out.length) {
    const held = await heldIn(target)
    if (held.length)
      out.push(
        `Has apps or projects inside: ${held.slice(0, 3).join(', ')}${
          held.length > 3 ? ` and ${held.length - 3} more` : ''
        }`
      )
  }
  const parts = target.split(path.sep)
  const cloud = CLOUD.find(([re]) => parts.some((p) => re.test(p)))
  if (cloud) out.push(`Also deleted from ${cloud[1]} on your other devices`)
  if (folder && sortedInto.some((s) => inside(target, s))) out.push('Tidy sorts files here')
  return out
}
