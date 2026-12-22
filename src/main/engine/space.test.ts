import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { walkDrive } from './drive'
import {
  findBig,
  findDuplicates,
  findEmpty,
  findOldInstallers,
  findVersions,
  stillEmpty,
  versionKey
} from './space'

let D = ''
const put = (rel: string, body: string | Buffer = 'x', ageDays = 0): void => {
  const p = path.join(D, rel)
  mkdirSync(path.dirname(p), { recursive: true })
  writeFileSync(p, body)
  if (ageDays) {
    const t = Date.now() / 1000 - ageDays * 86400
    utimesSync(p, t, t)
  }
}

beforeAll(() => {
  D = mkdtempSync(path.join(os.tmpdir(), 'tidy-space-'))
  put('Documents/Report.pdf', 'same report')
  put('Downloads/Report (1).pdf', 'same report')
  put('Downloads/Telegram Desktop/Report.pdf', 'same report')
  put('Downloads/CV.pdf', 'cv one', 30)
  put('Downloads/CV-final.pdf', 'cv two', 20)
  put('Downloads/CV_v2.pdf', 'cv three', 1)
  put('Downloads/setup-old.exe', 'exe', 90)
  put('Downloads/setup-new.exe', 'exe2', 2)
  mkdirSync(path.join(D, 'Downloads', 'empty one', 'inside'), { recursive: true })
  mkdirSync(path.join(D, 'Downloads', 'Telegram Desktop 2'), { recursive: true })
})
afterAll(() => rmSync(D, { recursive: true, force: true }))

describe('versionKey', () => {
  it('sees versions of one document', () => {
    const k = versionKey('CV.pdf')
    for (const n of [
      'CV (1).pdf',
      'CV-final.pdf',
      'CV_v2.pdf',
      'cv new.pdf',
      'CV final final.pdf',
      'CV - Copy.pdf'
    ])
      expect(versionKey(n)).toBe(k)
    expect(versionKey('CV.docx')).not.toBe(k)
    expect(versionKey('Cover letter.pdf')).not.toBe(k)
  })
})

describe('finding space', () => {
  it('finds exact copies and keeps the one in an organised folder with the clean name', async () => {
    const map = await walkDrive(D)
    const dups = await findDuplicates(() => D, map.files)
    expect(dups).toHaveLength(1)
    expect(path.relative(D, dups[0].keep)).toBe(path.join('Documents', 'Report.pdf'))
    expect(dups[0].extra.map((f) => f.name).sort()).toEqual(['Report (1).pdf', 'Report.pdf'])
  })

  it('finds older versions and keeps the newest', async () => {
    const map = await walkDrive(D)
    const v = findVersions(map.files, new Set())
    const cv = v.find((g) => g.keep.endsWith('CV_v2.pdf'))!
    expect(cv.older.map((f) => f.name).sort()).toEqual(['CV-final.pdf', 'CV.pdf'])
    expect(cv.to).toBe(path.join(D, 'Downloads', 'Older versions'))
  })

  it('finds empty folders, deepest first', async () => {
    const empty = findEmpty(await walkDrive(D)).map((p) => path.relative(D, p))
    expect(empty).toEqual([
      path.join('Downloads', 'empty one', 'inside'),
      path.join('Downloads', 'empty one'),
      path.join('Downloads', 'Telegram Desktop 2')
    ])
    expect(await stillEmpty(path.join(D, 'Downloads', 'empty one'))).toBe(true)
    expect(await stillEmpty(path.join(D, 'Downloads'))).toBe(false)
  })

  it('suggests installers older than a month', async () => {
    const map = await walkDrive(D)
    expect(findOldInstallers(map.files, Date.now()).map((f) => f.name)).toEqual(['setup-old.exe'])
  })

  it('lists only big files in dump folders', async () => {
    const map = await walkDrive(D)
    const fake = map.files.map((f) => ({
      ...f,
      size: f.name === 'CV.pdf' ? 600 * 1024 * 1024 : f.size
    }))
    expect(findBig(() => D, fake).map((f) => f.name)).toEqual(['CV.pdf'])
  })
})
