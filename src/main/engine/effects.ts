import { promises as fs } from 'original-fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { keepTogether } from './drive'
import { isDrive } from './platform'
import type { Records } from './records'
import type { KnownFolders } from './template'
import { isRepo, savedElsewhere } from './unsaved'

const HOLDS_MANY =
  /^(games|steamapps|steamlibrary|common|riot games|epic games|xboxgames|windowsapps)$/i
const CLOUD: [RegExp, string][] = [
  [/^onedrive( - .+)?$/i, 'OneDrive'],
  [/^dropbox( \(.+\))?$/i, 'Dropbox'],
  [/^(google drive|my drive|googledrive-.+)$/i, 'Google Drive'],
  [/^(icloud ?drive|mobile documents)$/i, 'iCloud Drive']
]
// Where a Mac keeps them: ~/Library/CloudStorage/OneDrive-Personal.
const MAC_CLOUD = /\/library\/cloudstorage\/([^/-]+)/i
const DEPTH = 3
const LOOK_IN = 400
const PROJECTS = 40
const AT_ONCE = 6
const PATIENCE = 4_000

const inside = (outer: string, p: string): boolean => {
  const rel = path.relative(outer, p)
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

// The user folder looks like a project once an editor keeps its settings there (.vscode, .idea),
// and the temp folder is inside AppData: neither says anything about the files in it.
export const isPlain = (dir: string, known: KnownFolders): boolean =>
  isDrive(dir) ||
  /[\\/]appdata[\\/]local[\\/]temp$/i.test(dir) ||
  [homedir(), ...Object.values(known)].some((k) => inside(dir, k))

const kindOf = async (dir: string): Promise<ReturnType<typeof keepTogether>> => {
  const entries = await fs.readdir(dir).catch(() => [])
  return keepTogether(path.basename(dir), entries)
}

interface Held {
  name: string
  path: string
  code: boolean
}

async function heldIn(folder: string): Promise<Held[]> {
  const found: Held[] = []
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
        const kind = HOLDS_MANY.test(e.name) ? null : holdsMany ? 'app' : await kindOf(full)
        if (!kind) next.push(full)
        else if (!/cache$/i.test(e.name))
          found.push({ name: e.name, path: full, code: kind === 'code' })
      }
    }
    level = next
  }
  return found
}

const some = (names: string[]): string => {
  if (names.length > 3) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? '')
}
const once = (names: string[]): string[] => [...new Set(names)]
const count = (n: number, one: string): string =>
  `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

const lost = (s: { changes: number; commits: number }): string =>
  [s.changes && count(s.changes, 'changed file'), s.commits && count(s.commits, 'commit')]
    .filter(Boolean)
    .join(', ')

async function projectEffect(name: string, dir: string): Promise<string> {
  if (!(await isRepo(dir))) return `The project “${name}” is not in Git, this may be the only copy`
  const saved = await savedElsewhere(dir)
  if (!saved) return `The project “${name}” may have work saved nowhere else`
  if (!saved.host) return `The project “${name}” is only on this computer`
  return saved.changes + saved.commits
    ? `“${name}” has work saved nowhere else: ${lost(saved)}`
    : `“${name}” is saved on ${saved.host}, except files Git ignores`
}

async function projectsEffect(projects: Held[]): Promise<string[]> {
  const safe = new Set<Held>()
  const queue = projects.slice(0, PROJECTS)
  const work = async (): Promise<void> => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const saved = (await isRepo(p.path)) ? await savedElsewhere(p.path) : null
      if (saved?.host && !saved.changes && !saved.commits) safe.add(p)
    }
  }
  // Whatever Git has not vouched for in time counts as maybe unsaved.
  await Promise.race([
    Promise.all(Array.from({ length: AT_ONCE }, work)),
    new Promise((done) => setTimeout(done, PATIENCE))
  ])
  queue.length = 0
  const only = projects.filter((p) => !safe.has(p))
  const out = [`${count(projects.length, 'project')} inside: ${some(projects.map((p) => p.name))}`]
  if (only.length) out.push(`May have work saved nowhere else: ${some(only.map((p) => p.name))}`)
  return out
}

const byLikeness =
  (folder: string) =>
  (a: string, b: string): number => {
    const like = (n: string): number => Number(folder.includes(n.toLowerCase().split(' ')[0]))
    return like(b) - like(a) || a.length - b.length
  }

/** What Windows itself says uses this file or folder. */
function recorded(
  target: string,
  known: KnownFolders,
  records: Records,
  running: string[]
): { effects: string[]; whole: string[]; part: string | null } {
  const roots = records.apps.flatMap((a) =>
    a.root && !isPlain(a.root, known) ? [a as { name: string; root: string }] : []
  )
  const whole = new Map<string, string>()
  for (const a of roots) if (inside(target, a.root)) whole.set(a.root.toLowerCase(), a.name)
  for (const a of records.apps) {
    if (!a.exe || !inside(target, a.exe)) continue
    const owner = roots.find((r) => inside(r.root, a.exe!))
    // One name for each app: its installed name, else the shortcut most like its folder.
    const at = (owner?.root ?? path.dirname(a.exe)).toLowerCase()
    const name = owner?.name ?? a.name
    const now = whole.get(at)
    if (!now || (!owner && [name, now].sort(byLikeness(at))[0] === name)) whole.set(at, name)
  }
  const names = [...whole.values()]
  const part = names.length
    ? null
    : (roots.filter((r) => inside(r.root, target)).sort((a, b) => b.root.length - a.root.length)[0]
        ?.name ?? null)

  const effects: string[] = []
  if (names.length) effects.push(`${some(once(names))} will stop working`)
  if (part) effects.push(`${part} may stop working, this is part of it`)
  const open = running
    .filter((p) => inside(target, p))
    .map((p) => roots.find((r) => inside(r.root, p))?.name ?? path.basename(p, path.extname(p)))
  if (open.length) effects.push(`Open right now: ${some(once(open))}`)

  const covered = (p: string): boolean =>
    [...whole.keys()].some((root) => inside(root, p.toLowerCase()))
  const services = records.services.filter((s) => inside(target, s.exe) && !covered(s.exe))
  if (services.length) effects.push(`Runs in the background: ${some(services.map((s) => s.name))}`)
  const commands = records.commands.filter((p) => inside(target, p) && !covered(p))
  if (commands.length)
    effects.push(
      `Commands you type stop working: ${some(once(commands.map((p) => path.relative(path.dirname(target), p))))}`
    )
  else if (
    /\.(exe|cmd|bat)$/i.test(target) &&
    !names.length &&
    records.commands.some((p) => p.toLowerCase() === path.dirname(target).toLowerCase())
  )
    effects.push(`The command “${path.basename(target, path.extname(target))}” stops working`)
  const variables = records.variables.filter(
    (v) =>
      !covered(v.path) &&
      (inside(target, v.path) || (!isPlain(v.path, known) && inside(v.path, target)))
  )
  if (variables.length)
    effects.push(`Developer tools use this: ${some(once(variables.map((v) => v.name)))}`)
  return { effects, whole: names, part }
}

/** "Pages" for /Applications/Pages.app/Contents/MacOS/Pages. */
const appOf = (program: string): string =>
  /([^\\/]+)\.app[\\/]/i.exec(program)?.[1] ?? path.basename(program, path.extname(program))

export interface Sources {
  /** Null when Windows' records could not be read, or on a Mac: then Tidy goes by what it sees. */
  records: Records | null
  running: string[]
}

/** What stops working, or changes elsewhere, when this file or folder is deleted. */
export async function effectsOf(
  target: string,
  known: KnownFolders,
  sortedInto: string[],
  { records, running }: Sources
): Promise<string[]> {
  const out: string[] = []
  const folder = !!(await fs.lstat(target).catch(() => null))?.isDirectory()
  const chain: string[] = []
  for (let d = folder ? target : path.dirname(target); !isPlain(d, known); d = path.dirname(d))
    chain.unshift(d)

  // .ssh, .aws, .gitconfig, .vscode: hidden, and often the only copy of a key or a sign-in.
  const first = path.basename(chain[0] ?? target)
  const hidden = first.startsWith('.') ? first : null
  if (hidden)
    out.push(
      /^\.(cache|pnpm-store)$/i.test(hidden)
        ? `“${hidden}” holds downloads that apps may need to fetch again`
        : `“${hidden}” may hold an app’s settings, keys or sign-ins`
    )

  const facts = records && recorded(target, known, records, running)
  if (facts) out.push(...facts.effects)
  else {
    const open = running.filter((p) => inside(target, p)).map(appOf)
    if (open.length) out.push(`Open right now: ${some(once(open))}`)
  }

  let owned = !!hidden || !!facts?.part
  let holdsMany = false
  for (const dir of owned ? [] : chain) {
    if (HOLDS_MANY.test(path.basename(dir))) {
      holdsMany = true
      continue
    }
    const kind = holdsMany ? 'app' : await kindOf(dir)
    if (!kind) continue
    owned = true
    const name = path.basename(dir)
    if (kind !== 'code') {
      if (!facts?.whole.length) out.push(`“${name}” looks like an app, it may stop working`)
    } else if (dir === target) out.push(await projectEffect(name, dir))
    else out.push(`The project “${name}” may stop working`)
    break
  }
  if (folder && !owned) {
    const held = await heldIn(target)
    const projects = held.filter((h) => h.code)
    const apps = held.filter((h) => !h.code)
    if (apps.length && !facts?.whole.length)
      out.push(`May have apps inside: ${some(apps.map((a) => a.name))}`)
    if (projects.length) out.push(...(await projectsEffect(projects)))
  }
  const synced = records?.cloud.find((c) => inside(c.path, target) || inside(target, c.path))
  const parts = target.split(path.sep)
  const named = CLOUD.find(
    ([re, name]) => !(records && name === 'OneDrive') && parts.some((p) => re.test(p))
  )
  const onMac = MAC_CLOUD.exec(target.replaceAll('\\', '/'))?.[1]
  const cloud = synced?.name ?? named?.[1] ?? (onMac === 'GoogleDrive' ? 'Google Drive' : onMac)
  if (cloud) out.push(`Also deleted from ${cloud} on your other devices`)
  if (folder && sortedInto.some((s) => inside(target, s))) out.push('Tidy sorts files here')
  return out
}
