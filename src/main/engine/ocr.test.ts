import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { classify, DEFAULT_TYPES, readText } from './content'

const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-ocr-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe.skipIf(process.platform !== 'win32')('reading pictures', () => {
  it('reads the words in a picture of a document, offline', async () => {
    const png = path.join(dir, 'IMG_2034.png')
    const make = path.join(dir, 'make.ps1')
    writeFileSync(
      make,
      `Add-Type -AssemblyName System.Drawing
$b = New-Object System.Drawing.Bitmap 900, 360
$g = [System.Drawing.Graphics]::FromImage($b)
$g.Clear([System.Drawing.Color]::White)
$f = New-Object System.Drawing.Font 'Arial', 40
$g.DrawString('INVOICE No 2291', $f, [System.Drawing.Brushes]::Black, 30, 30)
$g.DrawString('Invoice date 3 Dec', $f, [System.Drawing.Brushes]::Black, 30, 130)
$g.DrawString('Amount due 120', $f, [System.Drawing.Brushes]::Black, 30, 230)
$b.Save('${png}', [System.Drawing.Imaging.ImageFormat]::Png)`
    )
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', make])
    const text = await readText(png, 'png')
    expect(text).toMatch(/INVOICE/i)
    expect(classify('IMG_2034.png', text, [], DEFAULT_TYPES).type).toBe('Invoices')
  }, 30_000)

  it('gives empty text for a picture it cannot open', async () => {
    const bad = path.join(dir, 'broken.jpg')
    writeFileSync(bad, 'not a picture')
    expect(await readText(bad, 'jpg')).toBe('')
  }, 30_000)
})
