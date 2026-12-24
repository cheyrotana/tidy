import type { Category } from '../../shared/types'
import { splitName } from '../../shared/classify'
import { betterName, titleLine, unclearName } from './content'
import { initials } from './existing'
import { cleanName, safeSegment } from './template'

const DOCUMENTS = new Set<Category>(['pdfs', 'documents', 'slides', 'spreadsheets', 'ebooks'])
const LONGEST = 90

const SHORT: Record<string, string> = {
  hw: 'Homework',
  ch: 'Chapter',
  chap: 'Chapter',
  lec: 'Lecture',
  wk: 'Week',
  tut: 'Tutorial'
}
const SERIES =
  /(?<!\p{L})(homework|assignment|chapter|lecture|lesson|week|lab|exercise|tutorial|module|unit|part|session|report|quiz|hw|ch|chap|lec|wk|tut)[ -]?(\d+)(?!\d)/giu

const upperFirst = (s: string): string => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase())

export function readableName(base: string): string {
  let s = cleanName(base)
  if (!/\s/.test(s) && (s.match(/\p{L}-(?=\p{L})/gu) ?? []).length >= 2)
    s = s.replace(/(\p{L})-(?=\p{L})/gu, '$1 ')
  s = s
    .split(' ')
    .map((w) => (/^(\p{Lu}\p{Ll}+){3,}$/u.test(w) ? w.replace(/(\p{Ll})(?=\p{Lu})/gu, '$1 ') : w))
    .join(' ')
    .replace(SERIES, (_, word: string, n: string) => {
      const long = SHORT[word.toLowerCase()] ?? word
      return `${long} ${n}`
    })
  return upperFirst(s.replace(/\s+/g, ' ').trim()) || base
}

const wordsIn = (s: string): string[] =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean)

function withoutRepeat(name: string, title: string): string {
  const clean = readableName(title).replace(/\s*:\s*/g, ' - ')
  for (const [part] of name.matchAll(SERIES))
    if (clean.toLowerCase().startsWith(part.toLowerCase()) && !/^\d/.test(clean.slice(part.length)))
      return clean.slice(part.length).replace(/^[\s\p{P}]+/u, '')
  return clean
}

export interface About {
  kind: Category
  text: string
  subject: string | null
  type: string | null
  mtimeMs: number
}

export function smartName(fileName: string, about: About, plain: Set<string>): string {
  if (!DOCUMENTS.has(about.kind)) return fileName
  const { base, suffix } = splitName(fileName)
  const { subject, type } = about
  const one = type?.replace(/s$/i, '') ?? null
  if (unclearName(base)) {
    const label = subject && one ? `${subject} ${one}` : (subject ?? one)
    return betterName(fileName, about.text.trim() || '.', label, about.mtimeMs) ?? fileName
  }
  const vague = (t: string): boolean => wordsIn(t).every((w) => w.length < 3 || plain.has(w))
  const name = readableName(base)
  const words = name.split(' ')
  const short = subject && initials(subject)
  const at = words.findIndex((w) => w.toLowerCase() === short)
  let better = name
  if (subject && at >= 0) better = words.with(at, subject).join(' ')
  else if (vague(name)) {
    const found = about.kind === 'spreadsheets' ? null : titleLine(about.text)
    const title = found && !/^\p{Ll}/u.test(found) ? withoutRepeat(name, found) : null
    if (title && !vague(title))
      better = title.toLowerCase().includes(name.toLowerCase()) ? title : `${name} – ${title}`
    else if (subject) better = `${subject} – ${name}`
  } else if (subject && words.length === 1 && !subject.toLowerCase().includes(name.toLowerCase()))
    better = `${subject} – ${name}`
  if (better.length > LONGEST) better = name
  return safeSegment(better) + suffix
}
