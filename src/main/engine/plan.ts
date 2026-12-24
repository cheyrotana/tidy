import path from 'node:path'
import type { Condition, FileInfo, Plan, Rule, Settings } from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { destinationFolder, renamed, type KnownFolders } from './template'

const DAY = 24 * 60 * 60 * 1000
const MB = 1024 * 1024

// Never touched, whatever the rules say.
const PARTIAL = new Set([
  'crdownload',
  'part',
  'partial',
  'download',
  'opdownload',
  'tmp',
  'temp',
  'crswap',
  'filepart',
  '!ut',
  'aria2'
])
const SYSTEM = new Set(['desktop.ini', 'thumbs.db', '.ds_store', 'icon\r', '$recycle.bin'])
const SHORTCUTS = new Set(['lnk', 'url', 'webloc', 'desktop'])

/** Why a file must be left alone before any rule is looked at, or null. */
export function builtInSkip(
  file: FileInfo,
  settings: Pick<Settings, 'skipShortcuts'>
): string | null {
  const lower = file.name.toLowerCase()
  if (SYSTEM.has(lower)) return 'System file'
  if (file.name.startsWith('.')) return 'Hidden file'
  // Office lock files ("~$report.docx") and editor temp files.
  if (file.name.startsWith('~$') || file.name.startsWith('~lock.') || lower.endsWith('~'))
    return 'Temporary file'
  if (PARTIAL.has(file.ext)) return 'Still downloading'
  if (settings.skipShortcuts && SHORTCUTS.has(file.ext)) return 'Shortcut'
  return null
}

function compileRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'i')
  } catch {
    return null
  }
}

const samePath = (a: string, b: string): boolean =>
  path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

export function matches(when: Condition, file: FileInfo, now: number): boolean {
  if (when.categories?.length && !when.categories.includes(categoryOf(file.name, file.ext)))
    return false
  if (when.extensions?.length) {
    const exts = when.extensions.map((e) => e.toLowerCase().replace(/^\./, '').trim())
    if (!exts.includes(file.ext)) return false
  }
  if (when.nameContains?.length) {
    const lower = file.name.toLowerCase()
    const words = when.nameContains.map((w) => w.trim().toLowerCase()).filter(Boolean)
    if (words.length && !words.some((w) => lower.includes(w))) return false
  }
  if (when.namePattern?.trim()) {
    const re = compileRegex(when.namePattern)
    // A broken pattern matches nothing rather than everything.
    if (!re || !re.test(file.name)) return false
  }
  if (when.minSizeMB != null && file.size < when.minSizeMB * MB) return false
  if (when.maxSizeMB != null && file.size > when.maxSizeMB * MB) return false
  if (when.olderThanDays != null && now - file.mtimeMs < when.olderThanDays * DAY) return false
  if (when.fromFolder && !samePath(when.fromFolder, file.folder)) return false
  return true
}

export function firstMatch(rules: Rule[], file: FileInfo, now: number): Rule | undefined {
  return rules.find((r) => r.enabled && matches(r.when, file, now))
}

/** What Tidy would do with this file. Pure: reads nothing from disk. */
export function planFile(
  file: FileInfo,
  settings: Pick<Settings, 'rules' | 'skipShortcuts'>,
  known: KnownFolders,
  now: number,
  /** Only consider these rules (the hourly check passes the age-based ones). */
  onlyRules?: (rule: Rule) => boolean
): Plan {
  const skip = builtInSkip(file, settings)
  if (skip) return { kind: 'none', file, reason: skip }

  const rules = onlyRules ? settings.rules.filter(onlyRules) : settings.rules
  const rule = firstMatch(rules, file, now)
  if (!rule) return { kind: 'none', file, reason: 'No rule matches' }

  const by = { ruleId: rule.id, ruleName: rule.name }
  if (rule.action.type === 'leave') return { kind: 'none', file, reason: 'Left in place', ...by }
  if (rule.action.type === 'trash') return { kind: 'trash', file, reason: rule.name, ...by }

  const { base, suffix } = splitName(file.name)
  const ctx = {
    known,
    source: file.folder,
    base,
    ext: file.ext,
    category: categoryOf(file.name, file.ext),
    date: new Date(file.dateMs ?? file.mtimeMs)
  }
  const folder = destinationFolder(rule.action.to, ctx)
  const to = path.join(folder, renamed(rule.action.rename, ctx, suffix))
  if (samePath(to, file.path)) return { kind: 'none', file, reason: 'Already in place', ...by }
  return { kind: 'move', file, to, ...by }
}

export function fileInfo(
  filePath: string,
  folder: string,
  size: number,
  mtimeMs: number,
  bornMs?: number
): FileInfo {
  const name = path.basename(filePath)
  return {
    path: filePath,
    name,
    ext: splitName(name).ext,
    size,
    mtimeMs,
    folder,
    ...(bornMs !== undefined && { bornMs })
  }
}
