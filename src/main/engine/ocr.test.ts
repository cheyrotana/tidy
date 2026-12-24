import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { classify, DEFAULT_TYPES, readText } from './content'

const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-ocr-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe.skipIf(process.platform === 'linux')('reading pictures', () => {
  it('reads the words in a picture of a document, offline', async () => {
    const text = await readText(path.join(import.meta.dirname, 'fixtures', 'invoice.png'), 'png')
    expect(text).toMatch(/INVOICE/i)
    expect(classify('IMG_2034.png', text, [], DEFAULT_TYPES).type).toBe('Invoices')
  }, 60_000)

  it('gives empty text for a picture it cannot open', async () => {
    const bad = path.join(dir, 'broken.jpg')
    writeFileSync(bad, 'not a picture')
    expect(await readText(bad, 'jpg')).toBe('')
  }, 30_000)
})
