import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterAll, describe, expect, it } from 'vitest'
import type { WordList } from '../../shared/types'
import { betterName, classify, DEFAULT_TYPES, readText, unclearName } from './content'
import { setOcr } from './ocr'

const topics: WordList[] = [
  { name: 'Networking', keywords: ['network', 'tcp', 'osi', 'router', 'subnet'] },
  { name: 'Database', keywords: ['sql', 'database', 'query', 'normalization'] },
  { name: 'Car', keywords: ['toyota', 'vehicle', 'insurance', 'mileage'] }
]
const guess = (name: string, text = ''): ReturnType<typeof classify> =>
  classify(name, text, topics, DEFAULT_TYPES)

describe('classify', () => {
  it('reads topic and type from the name alone', () => {
    expect(guess('Networking Lab 3.pdf')).toMatchObject({
      topic: 'Networking',
      sure: true,
      type: 'Labs'
    })
    expect(guess('Lab3_networking.pdf')).toMatchObject({ topic: 'Networking', type: 'Labs' })
  })

  it('reads the topic from the text when the name says nothing', () => {
    const text =
      'Lecture 5. The OSI model has seven layers. TCP runs on top of IP. A router forwards packets between networks.'
    expect(guess('week5.pdf', text)).toMatchObject({ topic: 'Networking', sure: true })
  })

  it('works for any kind of file, not just school work', () => {
    const text =
      'INVOICE #2291. Bill to: me. Vehicle service, Toyota Vios. Amount due: $120. Invoice date 3 Dec.'
    expect(guess('scan0042.pdf', text)).toMatchObject({ topic: 'Car', type: 'Invoices' })
    expect(guess('CV_2026.pdf')).toMatchObject({ topic: null, type: 'CVs' })
    expect(guess('Boarding pass PNH-BKK.pdf')).toMatchObject({ type: 'Tickets' })
  })

  it('tells document types apart', () => {
    expect(guess('SQL tutorial sheet.pdf').type).toBe('Exercises')
    expect(guess('Database assignment 2.docx').type).toBe('Assignments')
    expect(guess('ML midterm 2025.pdf', 'regression').type).toBe('Exams')
  })

  it('is not sure when two topics are close', () => {
    const g = guess('notes.pdf', 'network database network database query router')
    expect(g.topic).not.toBeNull()
    expect(g.sure).toBe(false)
    expect(g.others.length).toBeGreaterThan(0)
  })

  it('finds nothing for a file with no matching words', () => {
    expect(guess('photo_8812.jpg')).toMatchObject({ topic: null, type: null })
    expect(classify('Lecture 1.pdf', 'Welcome', [], [])).toMatchObject({ topic: null, type: null })
  })

  it('does not match part of a word', () => {
    // "lab" inside "available" or "label", "cv" inside "cvs-pharmacy" token, are not matches.
    expect(guess('menu.pdf', 'available label lab').type).toBeNull()
  })
})

describe('readText', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-read-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  // A real one-page PDF with a line of text, built by hand.
  function makePdf(text: string): Buffer {
    const stream = `BT /F1 14 Tf 72 720 Td (${text}) Tj ET`
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    ]
    let out = '%PDF-1.4\n'
    const offsets: number[] = []
    objs.forEach((o, i) => {
      offsets.push(out.length)
      out += `${i + 1} 0 obj\n${o}\nendobj\n`
    })
    const xref = out.length
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
    out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
    return Buffer.from(out, 'latin1')
  }

  it('reads the text of a PDF', async () => {
    const p = path.join(dir, 'w5.pdf')
    writeFileSync(p, makePdf('Lecture 5: the OSI model and how TCP works'))
    expect(await readText(p, 'pdf')).toContain('OSI model')
  })

  it('keeps the text of a short PDF when pictures are not read', async () => {
    const p = path.join(dir, 'short.pdf')
    writeFileSync(p, makePdf('OSI model'))
    setOcr(false)
    try {
      expect(await readText(p, 'pdf')).toContain('OSI model')
    } finally {
      setOcr(true)
    }
  })

  it('reads Word and PowerPoint files', async () => {
    const docx = path.join(dir, 'a.docx')
    writeFileSync(
      docx,
      zipSync({
        'word/document.xml': strToU8(
          '<w:document><w:p><w:t>SQL normalization exercise</w:t></w:p></w:document>'
        )
      })
    )
    expect(await readText(docx, 'docx')).toContain('SQL normalization exercise')
    const pptx = path.join(dir, 'b.pptx')
    writeFileSync(
      pptx,
      zipSync({
        'ppt/slides/slide1.xml': strToU8('<p:sld><a:p><a:t>Neural networks</a:t></a:p></p:sld>')
      })
    )
    expect(await readText(pptx, 'pptx')).toContain('Neural networks')
  })

  it('gives empty text for a broken file instead of failing', async () => {
    const p = path.join(dir, 'broken.pdf')
    writeFileSync(p, 'not a pdf')
    expect(await readText(p, 'pdf')).toBe('')
  })
})

describe('better names', () => {
  const dec = new Date(2026, 11, 3).getTime()
  it('knows an unclear name', () => {
    for (const n of [
      'scan0042',
      'IMG_2034',
      'document (3)',
      'Untitled',
      '20261203_104512',
      '3f2a9c0d8e7b6a5f4e3d'
    ])
      expect(unclearName(n)).toBe(true)
    for (const n of ['Lecture 5', 'CV_2026', 'Screenshot 2026-12-22 104512', 'Invoice-2291'])
      expect(unclearName(n)).toBe(false)
  })

  it('names a file from what is written in it', () => {
    expect(
      betterName('scan0042.pdf', 'ACME Ltd\nINVOICE No: 2291\nAmount due $120', 'Invoices', dec)
    ).toBe('Invoice 2291 – 2026-12.pdf')
    expect(
      betterName(
        'document (3).docx',
        'Networking Lab Sheet Week 4\nConfigure the router',
        null,
        dec
      )
    ).toBe('Networking Lab Sheet Week 4 – 2026-12.docx')
  })

  it('leaves clear names, and files with nothing to go on', () => {
    expect(betterName('Lecture 5.pdf', 'Lecture five', null, dec)).toBeNull()
    expect(betterName('scan0042.pdf', '', 'Invoices', dec)).toBeNull()
    expect(betterName('IMG_2034.pdf', '12 34 56', null, dec)).toBeNull()
  })
})
