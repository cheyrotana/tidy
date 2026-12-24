import { textDate } from './dates'
import { spaced } from './words'
import { promises as fs } from 'original-fs'
import { strFromU8, unzipSync } from 'fflate'
import type { WordList } from '../../shared/types'
import { ocr, ocrOn, SCANNABLE } from './ocr'

/**
 * Sorts files by what they are about, not by their extension: an invoice for the car goes to
 * Documents\Car\Invoices, a networking lab sheet to Documents\Networking\Labs.
 * Tidy reads the file name and, for documents, the text of the first pages. All of it runs on
 * this computer; nothing is sent anywhere.
 */

/** The document types Tidy starts with. The user can change them all. */
export const DEFAULT_TYPES: WordList[] = [
  { name: 'Exams', keywords: ['exam', 'midterm', 'final exam', 'quiz', 'past paper'] },
  { name: 'Assignments', keywords: ['assignment', 'homework', 'coursework'] },
  { name: 'Labs', keywords: ['lab', 'laboratory', 'practical'] },
  { name: 'Exercises', keywords: ['exercise', 'tutorial', 'worksheet', 'practice'] },
  { name: 'Lessons', keywords: ['lecture', 'lesson', 'chapter'] },
  { name: 'Invoices', keywords: ['invoice', 'amount due', 'bill to'] },
  { name: 'Receipts', keywords: ['receipt', 'payment received', 'order confirmation'] },
  { name: 'Statements', keywords: ['bank statement', 'account statement', 'statement of account'] },
  { name: 'Contracts', keywords: ['contract', 'agreement', 'terms and conditions'] },
  { name: 'CVs', keywords: ['cv', 'resume', 'curriculum vitae'] },
  { name: 'Tickets', keywords: ['ticket', 'boarding pass', 'e-ticket', 'itinerary'] },
  { name: 'Certificates', keywords: ['certificate', 'certification'] },
  { name: 'Manuals', keywords: ['manual', 'user guide', 'datasheet'] },
  { name: 'Forms', keywords: ['application form', 'form'] },
  { name: 'Reports', keywords: ['report'] }
]

/** Files whose text Tidy can read. Every other file is judged by its name. */
export const READABLE = new Set(['pdf', 'docx', 'pptx', 'xlsx', 'txt', 'md', 'csv', 'ipynb', 'zip'])

const MAX_TEXT = 12_000
// Enough to get past a cover, a contents list and a foreword.
const PDF_PAGES = 10

/** The text at the start of a document: the first pages of a PDF, the body of an Office file. */
export const canRead = (ext: string): boolean =>
  READABLE.has(ext) || (ocrOn() && SCANNABLE.has(ext))

export type Reader = (filePath: string, ext: string) => Promise<string>

let reader: Reader = readHere
export function setReader(r: Reader): void {
  reader = r
}
export const readText: Reader = (filePath, ext) => reader(filePath, ext)

export async function readHere(filePath: string, ext: string): Promise<string> {
  try {
    if (SCANNABLE.has(ext)) return (await ocr(filePath)).slice(0, MAX_TEXT)
    if (ext === 'txt' || ext === 'md' || ext === 'csv') {
      const handle = await fs.open(filePath, 'r')
      try {
        const buf = Buffer.alloc(MAX_TEXT)
        const { bytesRead } = await handle.read(buf, 0, MAX_TEXT, 0)
        return buf.subarray(0, bytesRead).toString('utf8')
      } finally {
        await handle.close()
      }
    }
    const data = new Uint8Array(await fs.readFile(filePath))
    if (ext === 'ipynb') return notebookText(new TextDecoder().decode(data)).slice(0, MAX_TEXT)
    if (ext === 'zip') {
      const names: string[] = []
      unzipSync(data, {
        filter: (f) => {
          names.push(f.name)
          return false
        }
      })
      return names.join('\n').slice(0, MAX_TEXT)
    }
    if (ext === 'pdf') {
      const { getDocumentProxy } = await import('unpdf')
      const pdf = await getDocumentProxy(data)
      let text = ''
      for (let i = 1; i <= Math.min(pdf.numPages, PDF_PAGES) && text.length < MAX_TEXT; i++) {
        const content = await (await pdf.getPage(i)).getTextContent()
        text +=
          content.items
            .map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : ''))
            .join('') + '\n'
      }
      if (text.replace(/\s/g, '').length < 30)
        return ((await ocr(filePath)) || text).slice(0, MAX_TEXT)
      return text.slice(0, MAX_TEXT)
    }
    const parts: Record<string, RegExp> = {
      docx: /^word\/document\.xml$/,
      pptx: /^ppt\/slides\/slide\d+\.xml$/,
      xlsx: /^xl\/sharedStrings\.xml$/
    }
    if (parts[ext]) {
      const files = unzipSync(data, { filter: (f) => parts[ext].test(f.name) })
      const names = Object.keys(files)
        .sort((a, b) => partNo(a) - partNo(b))
        .slice(0, 15)
      return names
        .map((n) => strFromU8(files[n]))
        .join(' ')
        .replace(/<\/(w:p|a:p|si)>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/[ \t]+/g, ' ')
        .slice(0, MAX_TEXT)
    }
  } catch {
    // A locked, broken or password-protected file: judge it by its name alone.
  }
  return ''
}

function notebookText(json: string): string {
  const { cells } = JSON.parse(json) as { cells?: { source?: string | string[] }[] }
  return (cells ?? []).map((c) => [c.source ?? ''].flat().join('')).join('\n')
}

const partNo = (n: string): number => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0)

/** Lower case, punctuation to spaces, and "Lab3"/"Assignment2" split into words. */
export const norm = (s: string): string =>
  ' ' +
  spaced(s)
    .toLowerCase()
    .replace(/([\p{L}\p{M}])(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .replace(/[^\p{L}\p{M}\p{N}+]+/gu, ' ')
    .replace(/\s+/g, ' ') +
  ' '

/**
 * Every word and phrase (up to four words) in a text, with how often it appears. A plural also
 * counts for its singular, so "labs" finds "lab". Built once per file, then looked up per word.
 */
export function phrases(text: string): Map<string, number> {
  const words = text.trim().split(' ').filter(Boolean)
  const counts = new Map<string, number>()
  const add = (k: string): void => {
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  for (let i = 0; i < words.length; i++) {
    let phrase = ''
    for (let n = 0; n < 4 && i + n < words.length; n++) {
      phrase = n ? `${phrase} ${words[i + n]}` : words[i]
      add(phrase)
      const last = words[i + n]
      if (last.length > 3 && last.endsWith('s')) add(phrase.slice(0, -1))
    }
  }
  return counts
}

/** True when the file's name (not its text) contains this word or phrase. */
export function nameHas(fileName: string, phrase: string): boolean {
  return phrases(norm(fileName.replace(/\.[a-z0-9]{1,8}$/i, ''))).has(norm(phrase).trim())
}

export interface ContentGuess {
  /** The topic the file is about, if any fits. */
  topic: string | null
  /** True when the topic is clear enough to file without asking. */
  sure: boolean
  /** The document type, if any fits clearly. */
  type: string | null
  /** The runner-up topics, best first. */
  others: string[]
}

/** Best match in a list. A word in the name counts three times as much as one in the text. */
function rank(
  lists: WordList[],
  name: Map<string, number>,
  text: Map<string, number>
): { name: string; score: number }[] {
  const out: { name: string; score: number }[] = []
  for (const l of lists) {
    // Each word counts once, even if the list's name is also one of its words.
    const words = new Set([l.name, ...l.keywords].map((w) => norm(w).trim()).filter(Boolean))
    let score = 0
    for (const w of words) score += (name.get(w) ?? 0) * 3 + Math.min(text.get(w) ?? 0, 5)
    if (score > 0) out.push({ name: l.name, score })
  }
  return out.sort((a, b) => b.score - a.score)
}

/** Decide topic and type from a file's name and text. */
export function classify(
  fileName: string,
  text: string,
  topics: WordList[],
  types: WordList[]
): ContentGuess {
  // The extension is not a word of the name: "photo.jpg" is not about "jpg".
  const n = phrases(norm(fileName.replace(/\.[a-z0-9]{1,8}$/i, '')))
  const t = phrases(norm(text))
  const tops = rank(topics, n, t)
  // Types keep their list order on a tie, so "Exams" wins over "Lessons".
  const kinds = rank(types, n, t).sort(
    (a, b) =>
      b.score - a.score ||
      types.findIndex((x) => x.name === a.name) - types.findIndex((x) => x.name === b.name)
  )
  const top = tops[0]
  const second = tops[1]?.score ?? 0
  const kind = kinds[0]
  return {
    topic: top && top.score >= 2 ? top.name : null,
    sure: !!top && top.score >= 3 && top.score >= second * 1.5,
    // A type needs its word in the name, or several times in the text.
    type: kind && kind.score >= 3 ? kind.name : null,
    others: tops.slice(1, 4).map((r) => r.name)
  }
}

const JUNK = [
  /^\S{1,6}~\d+( ?\(\d+\))?$/,
  /^(scan|scanned|img|image|doc|document|file|download|untitled|unnamed|new|photo|dsc|dcim|pxl|vid|cam|wa|attachment|print|output|export|page|telegram)?[\s_-]*\(?\d[\d\s_().-]*\)?$/i,
  /^[a-f0-9-]{16,}$/i,
  /^(document|untitled|unnamed|download|file|new document|new microsoft word document|scan)( ?\(\d+\))?$/i
]

export function unclearName(base: string): boolean {
  return JUNK.some((re) => re.test(base.trim()))
}

const NUMBERED =
  /\b(invoice|receipt|order|ticket|booking|statement|contract)\s*(no\.?|number|#)?\s*[:#]?\s*((?=[A-Z-]*\d)[A-Z0-9][A-Z0-9-]{2,})/i

const LETTERHEAD =
  /\b(university|academy|institute|faculty|department|ministry|kingdom|school of|student|lecturer|teacher|professor|instructor|submitted|prepared|presented|written) ?(by)?\b|^(name|date|group|id|class|subject|course|title)\b.*:/i

export function titleLine(text: string): string | null {
  for (const raw of text.slice(0, 1500).split(/\n|\s{3,}/)) {
    const line = raw.replace(/\s+/g, ' ').trim()
    const words = line.split(' ')
    const letters = line.replace(/[^\p{L}]/gu, '').length
    if (words.length < 2 || words.length > 10 || line.length < 6 || line.length > 70) continue
    if (/\b(in|of|and|the|a|an|is|are|for|to|by|with|on|at|edition)$/i.test(line)) continue
    if (/^(to|for|dear) |left blank/i.test(line) || LETTERHEAD.test(line)) continue
    if (letters < line.length * 0.6 || /^(page|p\.)\s*\d/i.test(line)) continue
    return line
  }
  return null
}

const safe = (s: string): string =>
  [...s]
    .map((c) => (c.charCodeAt(0) < 32 ? ' ' : c))
    .join('')
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')

export function betterName(
  fileName: string,
  text: string,
  type: string | null,
  mtimeMs: number
): string | null {
  const dot = fileName.lastIndexOf('.')
  const base = dot > 0 ? fileName.slice(0, dot) : fileName
  const ext = dot > 0 ? fileName.slice(dot) : ''
  if (!unclearName(base) || !text.trim()) return null
  const one = type ? type.replace(/s$/i, '') : null
  const numbered = NUMBERED.exec(text)
  const title = numbered
    ? `${numbered[1][0].toUpperCase()}${numbered[1].slice(1).toLowerCase()} ${numbered[3]}`
    : (titleLine(text) ?? one)
  if (!title) return null
  const d = new Date((numbered && textDate(text)) ?? mtimeMs)
  const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  const name = safe(`${title} – ${month}`)
  return name ? name + ext : null
}
