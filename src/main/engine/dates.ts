import { promises as fs } from 'original-fs'

const EARLIEST = Date.UTC(1990, 0, 1)
const DAY = 24 * 60 * 60 * 1000
const HEAD = 256 * 1024
const PHOTO = new Set(['jpg', 'jpeg', 'heic', 'heif', 'tif', 'tiff', 'dng', 'nef', 'cr2', 'arw'])

function real(y: number, m: number, d: number, h = 12, min = 0, s = 0): number | null {
  const date = new Date(y, m - 1, d, h, min, s)
  const same = date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
  const at = date.getTime()
  return same && at > EARLIEST && at < Date.now() + DAY ? at : null
}

export function exifDate(data: Buffer): number | null {
  const mark = Buffer.from('Exif\0\0', 'latin1')
  for (let at = data.indexOf(mark); at >= 0; at = data.indexOf(mark, at + 1)) {
    const date = tiffDate(data, at + mark.length)
    if (date !== null) return date
  }
  return tiffDate(data, 0)
}

function tiffDate(data: Buffer, base: number): number | null {
  const order = data.toString('latin1', base, base + 2)
  if (order !== 'II' && order !== 'MM') return null
  const little = order === 'II'
  const u16 = (at: number): number => (little ? data.readUInt16LE(at) : data.readUInt16BE(at))
  const u32 = (at: number): number => (little ? data.readUInt32LE(at) : data.readUInt32BE(at))
  const find = (list: number, tag: number): number | null => {
    const count = u16(base + list)
    for (let i = 0; i < count; i++) {
      const at = base + list + 2 + i * 12
      if (u16(at) === tag) return u32(at + 8)
    }
    return null
  }
  try {
    const camera = find(u32(base + 4), 0x8769)
    const at = camera === null ? null : find(camera, 0x9003)
    if (at === null) return null
    const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(
      data.toString('latin1', base + at, base + at + 19)
    )
    if (!m) return null
    const [y, mo, d, h, min, s] = m.slice(1).map(Number)
    return real(y, mo, d, h, min, s)
  } catch {
    return null
  }
}

export function nameDate(name: string): number | null {
  const m = /(?<!\d)((?:19|20)\d\d)([-_.]?)(\d\d)\2(\d\d)(?!\d)/.exec(name)
  return m && real(Number(m[1]), Number(m[3]), Number(m[4]))
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const MONTH = `(${MONTHS.join('|')})[a-z]*\\.?`
const monthOf = (word: string): number => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1
const WRITTEN: [RegExp, (m: string[]) => number | null][] = [
  [/\b((?:19|20)\d\d)-(\d\d)-(\d\d)\b/, (m) => real(+m[1], +m[2], +m[3])],
  [
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[ -]${MONTH},?[ -]((?:19|20)\\d\\d)\\b`, 'i'),
    (m) => real(+m[3], monthOf(m[2]), +m[1])
  ],
  [
    new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?,? ((?:19|20)\\d\\d)\\b`, 'i'),
    (m) => real(+m[3], monthOf(m[1]), +m[2])
  ],
  [
    /\b(\d{1,2})[/.](\d{1,2})[/.]((?:19|20)\d\d)\b/,
    // 03/12/2026 is March to some and December to others: only a clear one counts.
    ([, a, b, y]) => (+a > 12 || a === b ? real(+y, +b, +a) : +b > 12 ? real(+y, +a, +b) : null)
  ]
]

export function textDate(text: string): number | null {
  const found = WRITTEN.map(([re, read]) => {
    const m = re.exec(text)
    return { at: m?.index ?? Infinity, date: m && read(m) }
  }).filter((f) => f.date)
  return found.sort((a, b) => a.at - b.at)[0]?.date ?? null
}

export async function takenAt(file: string, name: string, ext: string): Promise<number | null> {
  if (!PHOTO.has(ext)) return nameDate(name)
  const handle = await fs.open(file, 'r').catch(() => null)
  if (!handle) return nameDate(name)
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD), 0, HEAD, 0)
    return exifDate(buffer.subarray(0, bytesRead)) ?? nameDate(name)
  } catch {
    return nameDate(name)
  } finally {
    await handle.close()
  }
}
