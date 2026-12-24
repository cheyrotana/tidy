import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ocr, readApart } from './ocr'
import { classify, DEFAULT_TYPES, readText } from './content'

const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-ocr-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe.skipIf(process.platform === 'linux')('reading pictures', () => {
  it('reads the words in a picture of a document, offline', async () => {
    const text = await readText(path.join(import.meta.dirname, 'fixtures', 'invoice.png'), 'png')
    expect(text).toMatch(/INVOICE/i)
    expect(classify('IMG_2034.png', text, [], DEFAULT_TYPES).type).toBe('Invoices')
  }, 60_000)

  it('still reads a good picture next to damaged ones', async () => {
    const bad = ['a.png', 'b.jpg', 'c.png'].map((n) => path.join(dir, n))
    for (const p of bad) writeFileSync(p, 'not a picture')
    const good = path.join(import.meta.dirname, 'fixtures', 'invoice.png')
    const texts = await Promise.all([bad[0], good, bad[1], bad[2]].map((p) => ocr(p)))
    expect(texts[1]).toMatch(/INVOICE/i)
    expect([texts[0], texts[2], texts[3]]).toEqual(['', '', ''])
  }, 120_000)

  it('gives empty text for a picture it cannot open', async () => {
    const bad = path.join(dir, 'broken.jpg')
    writeFileSync(bad, 'not a picture')
    expect(await readText(bad, 'jpg')).toBe('')
  }, 60_000)
})

describe('a reader that a damaged picture ends', () => {
  const files = Array.from({ length: 20 }, (_, i) => `${i}.png`)
  const reader = (bad: string[]) => {
    const calls: string[][] = []
    const read = async (list: string[]): Promise<Record<string, string> | null> => {
      calls.push(list)
      if (list.some((f) => bad.includes(f))) return null
      return Object.fromEntries(list.map((f) => [f, `text ${f}`]))
    }
    return { calls, read }
  }

  it('loses only the damaged ones', async () => {
    const { calls, read } = reader(['3.png', '17.png'])
    const texts = await readApart(files, read)
    expect(Object.keys(texts).sort()).toEqual(
      files.filter((f) => f !== '3.png' && f !== '17.png').sort()
    )
    expect(calls.length).toBeLessThan(files.length)
  })

  it('reads once when nothing is wrong', async () => {
    const { calls, read } = reader([])
    expect(Object.keys(await readApart(files, read))).toHaveLength(20)
    expect(calls).toHaveLength(1)
  })
})
