import path from 'node:path'
import type { Category } from '../../shared/types'
import { CATEGORY_LABELS } from '../../shared/classify'

/** The user's standard folders, resolved by the main process (app.getPath). */
export type KnownFolders = Record<
  'home' | 'downloads' | 'desktop' | 'documents' | 'pictures' | 'videos' | 'music',
  string
>

export interface TemplateContext {
  known: KnownFolders
  /** The watched folder the file is in. */
  source: string
  /** Base name, without the extension. */
  base: string
  ext: string
  category: Category
  /** The file's last-changed time: what {yyyy}, {mm}, {dd} and {date} use. */
  date: Date
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

export const TEMPLATE_TOKENS: { token: string; meaning: string }[] = [
  { token: '{downloads}', meaning: 'your Downloads folder' },
  { token: '{desktop}', meaning: 'your Desktop' },
  { token: '{documents}', meaning: 'your Documents folder' },
  { token: '{pictures}', meaning: 'your Pictures folder' },
  { token: '{videos}', meaning: 'your Videos folder' },
  { token: '{music}', meaning: 'your Music folder' },
  { token: '{home}', meaning: 'your user folder' },
  { token: '{source}', meaning: 'the folder the file arrived in' },
  { token: '{category}', meaning: 'the kind of file: PDFs, Images, Installers…' },
  { token: '{ext}', meaning: 'the extension: pdf, png…' },
  { token: '{name}', meaning: 'the file name without its extension' },
  { token: '{clean}', meaning: 'the name with "(1)", "- Copy" and underscores removed' },
  { token: '{yyyy}', meaning: 'year the file was saved: 2026' },
  { token: '{mm}', meaning: 'month: 01–12' },
  { token: '{dd}', meaning: 'day: 01–31' },
  { token: '{month}', meaning: 'month name: December' },
  { token: '{date}', meaning: 'full date: 2026-12-22' }
]

const KNOWN_TOKENS = new Set(TEMPLATE_TOKENS.map((t) => t.token.slice(1, -1)))

const pad = (n: number): string => String(n).padStart(2, '0')

/** "IMG_2041 (1)" -> "IMG 2041", "Copy of notes - Copy" -> "notes", "my__file" -> "my file". */
export function cleanName(base: string): string {
  let s = base
  // Repeat: "file (1) - Copy (2)".
  for (let i = 0; i < 3; i++) {
    s = s
      .replace(/\s*\(\d{1,3}\)$/, '')
      .replace(/\s*-\s*copy(\s*\(\d{1,3}\))?$/i, '')
      .replace(/\s+copy(\s*\d{1,3})?$/i, '')
      .replace(/^copy of\s+/i, '')
  }
  s = s.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s || base
}

function values(ctx: TemplateContext): Record<string, string> {
  const d = ctx.date
  return {
    ...ctx.known,
    source: ctx.source,
    category: CATEGORY_LABELS[ctx.category],
    ext: ctx.ext,
    name: ctx.base,
    clean: cleanName(ctx.base),
    yyyy: String(d.getFullYear()),
    mm: pad(d.getMonth() + 1),
    dd: pad(d.getDate()),
    month: MONTHS[d.getMonth()],
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
}

/** Tokens in a template that Tidy does not know, e.g. ['year'] for "{year}". */
export function unknownTokens(template: string): string[] {
  return [...template.matchAll(/\{([^{}]+)\}/g)]
    .map((m) => m[1])
    .filter((t) => !KNOWN_TOKENS.has(t))
}

const FOLDER_TOKENS = new Set([
  'home',
  'downloads',
  'desktop',
  'documents',
  'pictures',
  'videos',
  'music',
  'source'
])

// Only folder tokens may bring path separators; in a name, "/" or "\\" becomes "-".
function fill(template: string, ctx: TemplateContext, allowFolders: boolean): string {
  const v = values(ctx)
  return template.replace(/\{([^{}]+)\}/g, (all, token: string) => {
    if (!(token in v)) return all
    return allowFolders && FOLDER_TOKENS.has(token) ? v[token] : v[token].replace(/[/\\]/g, '-')
  })
}

// Control characters are not allowed in Windows file names, so they are meant to be here.
// eslint-disable-next-line no-control-regex
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/g
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** Makes one path segment safe on Windows, macOS and Linux. */
export function safeSegment(s: string): string {
  let out = s
    .replace(ILLEGAL, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  if (RESERVED.test(out)) out += '_'
  return out
}

/**
 * The folder a "move" rule sends a file to. Relative templates ("PDFs") are inside the
 * folder the file came from.
 */
export function destinationFolder(template: string, ctx: TemplateContext): string {
  const filled = fill(template.trim(), ctx, true)
  const absolute = path.isAbsolute(filled) ? filled : path.join(ctx.source, filled)
  const root = path.parse(absolute).root
  // Existing folder names are already legal, so cleaning every segment only affects what
  // the template added. ".." is dropped: a rule cannot climb out of where it points.
  const segments = absolute
    .slice(root.length)
    .split(/[/\\]+/)
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map(safeSegment)
    .filter(Boolean)
  return path.join(root, ...segments)
}

/** The new file name for a rename template. The original extension is always kept. */
export function renamed(
  template: string | undefined,
  ctx: TemplateContext,
  suffix: string
): string {
  const original = ctx.base + suffix
  if (!template || !template.trim()) return original
  const base = safeSegment(fill(template, ctx, false))
  return (base || ctx.base) + suffix
}
