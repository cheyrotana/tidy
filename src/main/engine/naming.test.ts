import { describe, expect, it } from 'vitest'
import type { Category } from '../../shared/types'
import { readableName, smartName, type About } from './naming'
import { allTypes, plainWords } from './organize'
import { DEFAULT_TYPES } from './content'

const plain = plainWords(allTypes(DEFAULT_TYPES))
const mtimeMs = new Date(2026, 11, 3).getTime()
const name = (file: string, about: Partial<About> = {}): string =>
  smartName(
    file,
    { kind: 'pdfs' as Category, text: '', subject: null, type: null, mtimeMs, ...about },
    plain
  )

describe('readable names', () => {
  it('tidies separators, copies and numbers', () => {
    const cases = {
      'Lab_Report3 (1)': 'Lab Report 3',
      'my-lab-report': 'My lab report',
      Sok_Chapter3_Networks: 'Sok Chapter 3 Networks',
      QuantumAlgorithmReport: 'Quantum Algorithm Report',
      hw1: 'Homework 1',
      'Copy of notes - Copy': 'Notes'
    }
    for (const [from, to] of Object.entries(cases)) expect(readableName(from)).toBe(to)
  })

  it('keeps dates, versions, names and Khmer as they are', () => {
    for (const n of [
      'Budget 2026-12-22',
      'COVID-19 plan',
      'GitHub guide',
      'Plan v1.2',
      'របៀបវារៈ ១',
      'Notes for CS101'
    ])
      expect(readableName(n)).toBe(n)
  })
})

describe('smart names', () => {
  it('adds what a vague file is about', () => {
    expect(name('chapter_3.pdf', { text: 'Routing Protocols Explained\nA router…' })).toBe(
      'Chapter 3 – Routing Protocols Explained.pdf'
    )
    expect(name('hw1.pdf', { subject: 'Networking', text: 'and then the router sends' })).toBe(
      'Networking – Homework 1.pdf'
    )
    expect(name('hw1.pdf', { subject: 'Networking' })).toBe('Networking – Homework 1.pdf')
    expect(name('ML_Report.pdf', { subject: 'Machine Learning' })).toBe(
      'Machine Learning Report.pdf'
    )
    expect(name('final.xlsx', { kind: 'spreadsheets', subject: 'Marketing' })).toBe(
      'Marketing – Final.xlsx'
    )
  })

  it('says the subject in full, and nothing twice', () => {
    expect(
      name('Intro to ML.pdf', { subject: 'Machine Learning', text: 'Lab Activity: Something' })
    ).toBe('Intro to Machine Learning.pdf')
    expect(name('Lab1_Report.pdf', { text: 'Lab 1: Building a Pipeline\nmore' })).toBe(
      'Lab 1 Report – Building a Pipeline.pdf'
    )
    expect(name('evaluation.pdf', { subject: 'Information Retrieval' })).toBe(
      'Information Retrieval – Evaluation.pdf'
    )
  })

  it('does not add to a name that is already clear', () => {
    const text = 'Some Other Heading\nmore'
    expect(name('Routing_Protocols.pdf', { text, subject: 'Networking' })).toBe(
      'Routing Protocols.pdf'
    )
  })

  it('skips the letterhead when looking for a title', () => {
    const text =
      'Royal University of Somewhere\nLecturer: Someone Else\nIntroduction to Sorting Algorithms'
    expect(name('report.pdf', { text })).toBe('Report – Introduction to Sorting Algorithms.pdf')
  })

  it('names an unreadable junk name by its subject and type', () => {
    expect(name('scan0042.pdf', { subject: 'Networking', type: 'Labs' })).toBe(
      'Networking Lab – 2026-12.pdf'
    )
    expect(name('scan0042.pdf')).toBe('scan0042.pdf')
  })

  it('leaves code, pictures and installers alone', () => {
    for (const [n, kind] of [
      ['my_module_file.py', 'code'],
      ['IMG_2041.jpg', 'images'],
      ['tool_setup_1.2.exe', 'installers']
    ] as [string, Category][])
      expect(name(n, { kind, subject: 'Networking' })).toBe(n)
  })

  it('does not read a number into ordinary words', () => {
    const text = 'Please order the parts\nWarehouse Stock Overview'
    expect(name('scan0042.pdf', { text })).toBe('Please order the parts – 2026-12.pdf')
  })
})
