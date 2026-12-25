import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_TYPES } from './content'
import { organize } from './organize'
import { fileInfo } from './plan'
import { wordsOf, type Example } from './similar'
import type { Plan } from '../../shared/types'

const base = path.resolve('/sorted')
const folders = (files: Record<string, string>): Record<string, string | null> => {
  const docs = Object.entries(files).map(([name, text]) => ({
    file: fileInfo(
      path.resolve('/in', name),
      path.resolve('/in'),
      1,
      new Date(2026, 4, 5).getTime()
    ),
    text
  }))
  const plans = organize(docs, base, [], DEFAULT_TYPES)
  return Object.fromEntries(
    docs.map(({ file }) => {
      const p = plans.get(file.path)!
      const to = p.kind === 'move' ? path.relative(base, path.dirname(p.to)) : null
      return [file.name, to && to.split(path.sep).join('/')]
    })
  )
}
const where = (name: string, text = ''): string | null => folders({ [name]: text })[name]

describe('files Tidy is not sure about', () => {
  const topics = [
    { name: 'Gardening', keywords: ['tulip', 'compost'] },
    { name: 'Cooking', keywords: ['saffron', 'simmer'] }
  ]
  const plan = (text: string, shelved: Example[] = []): Plan => {
    const dir = path.resolve('/in')
    const file = fileInfo(path.join(dir, 'scan.pdf'), dir, 1, 0)
    return organize([{ file, text }], base, topics, DEFAULT_TYPES, [], undefined, shelved).get(
      file.path
    )!
  }
  const shelf = (folder: string, text: string): Example[] =>
    [1, 2, 3].map(() => ({ label: path.resolve('/mine', folder), words: wordsOf(text) }))
  const bees = 'the beehive colony queen worker honeycomb pollen nectar swarm apiary '
  const boats = 'the harbour sail rudder mast anchor keel tide mooring jib tiller '

  it('go beside files that read the same', () => {
    const shelved = [...shelf('Hobby A', bees.repeat(4)), ...shelf('Hobby B', boats.repeat(4))]
    expect(plan(bees.repeat(3), shelved)).toMatchObject({
      to: path.resolve('/mine/Hobby A/scan.pdf'),
      unsure: false
    })
    const other = plan('granite basalt quartz feldspar magma crust mantle '.repeat(5), shelved)
    expect(other.kind === 'move' && other.to.startsWith(path.resolve('/mine'))).toBe(false)
  })

  it('carry the runner-up folder', () => {
    const p = plan('tulip compost saffron simmer '.repeat(6))
    expect(p).toMatchObject({ kind: 'move', unsure: true })
    expect(p).toMatchObject({
      subject: 'Gardening',
      other: { label: 'Cooking', folder: path.join(base, 'Cooking') }
    })
  })
})

describe('folders named after what files are about', () => {
  it('knows common subjects without any setup', () => {
    expect(where('Chapter 3 Quantum Algorithms.pdf')).toBe('Quantum Computing/Lessons')
    expect(where('Sok_Chapter3_QuantumAlgorithm.ipynb')).toBe('Quantum Computing/Lessons')
    expect(where('ML_Report.pdf')).toBe('Machine Learning/Reports')
    expect(where('How to Install QGIS.pdf')).toBe('Remote Sensing and GIS/Guidelines and Policies')
  })

  it('reads the subject from the text when the name says nothing', () => {
    expect(where('paper.pdf', 'transformational leadership '.repeat(8))).toBe(
      'Leadership and Management'
    )
  })

  it('trusts the course a file says it is for over other words in it', () => {
    const page = 'html css javascript frontend backend '.repeat(10)
    const lab = (line: string): string =>
      `# Lab 5: From Beautiful Soup to a real Scrapy project\n${line}\n${page}`
    const name = 'Lab5_Scraping_Student.ipynb'
    expect(where(name, lab('**Course:** Information Retrieval (IR 2026)  |  **Week 5**'))).toBe(
      'Information Retrieval/Labs'
    )
    expect(where(name, lab('Of course, information retrieval helps'))).toBe('Web Development/Labs')
  })

  it('is not misled by one word repeated in the text', () => {
    const spec = `Module Spec: Sales. Purpose and scope of checkout. ${'tenant vat '.repeat(20)}`
    expect(where('Sale.docx', spec)).toBe('Software Engineering/Specifications')
    const other = `Notes about the new shop and its opening hours. ${'Every branch of the shop, every day. '.repeat(3)}`
    expect(where('shop.docx', other + 'tenant '.repeat(20))).toBe('Unsorted Documents')
  })

  it('does not file a CV or timetable under something it mentions', () => {
    const text = 'machine learning flutter mobile app remote sensing '.repeat(6)
    expect(where('My-CV.pdf', text)).toBe('CVs')
    expect(where('DS_Timetable_Gen10.pdf', text)).toBe('Timetables')
  })

  it('keeps a numbered series together', () => {
    const ir = 'inverted index posting list bm25 search engine '.repeat(4)
    const web = 'html css javascript frontend '.repeat(6)
    const all = {
      'Lab1_Search_student.ipynb': ir,
      'Lab2_Index_student.ipynb': ir,
      'Lab3_Ranking_student.ipynb': ir,
      'Lab4_Scraping_student.ipynb': web
    }
    expect(folders(all)['Lab4_Scraping_student.ipynb']).toBe('Information Retrieval/Labs')
    expect(where('Lab4_Scraping_student.ipynb', web)).toBe('Web Development/Labs')
    const named = { ...all, 'Lab5_Networking_student.ipynb': '' }
    expect(folders(named)['Lab5_Networking_student.ipynb']).toBe('Networking/Labs')
  })

  it('knows machine learning by its methods', () => {
    expect(where('K-Means Clustering.pdf')).toBe('Machine Learning')
    expect(where('Lab_02_Multiclass_Digit_Recognition.docx')).toBe('Machine Learning/Labs')
  })

  it('understands Khmer names', () => {
    expect(where('សំណើសុំច្បាប់.pdf')).toBe('Human Resources/Leave Requests')
    expect(where('របៀបវារៈសិក្ខាសាលា១ថ្ងៃ.pdf')).toBe('Agendas')
  })

  it('finds a name that repeats across files it has no subject for', () => {
    const got = folders({
      'Blue Lantern profile.pdf': '',
      'Blue Lantern partners.pdf': '',
      'blue_lantern-members.xlsx': '',
      'Something else.pdf': ''
    })
    expect(got['Blue Lantern profile.pdf']).toBe('Blue Lantern')
    expect(got['Blue Lantern partners.pdf']).toBe('Blue Lantern')
    expect(got['Something else.pdf']).toBe('Unsorted Documents')
  })

  it('does not count copies of one file as a repeated name', () => {
    const got = folders({ 'Zorblax.pdf': '', 'Zorblax (1).pdf': '', 'Zorblax (2).pdf': '' })
    expect(new Set(Object.values(got))).toEqual(new Set(['Unsorted Documents']))
  })

  it('keeps the files of one program together', () => {
    const got = folders({
      'LAB-1.exe': '',
      'LAB-1.o': '',
      'ex1.c': '',
      'ex1.exe': '',
      'ex1.o': '',
      'vlc-setup.exe': '',
      'script.py': ''
    })
    expect(got).toEqual({
      'LAB-1.exe': 'Programming/Labs/LAB-1',
      'LAB-1.o': 'Programming/Labs/LAB-1',
      'ex1.c': 'Programming/ex1',
      'ex1.exe': 'Programming/ex1',
      'ex1.o': 'Programming/ex1',
      'vlc-setup.exe': 'Apps and Installers',
      'script.py': 'Code and Scripts'
    })
  })

  it('does not guess a photo’s subject from words read in it', () => {
    expect(where('IMG_2921.png', 'machine learning training data')).toBe('Photos and Pictures/2026')
  })

  it('learns from the other files in the folder what an unclear one is about', () => {
    const wave = 'superposition amplitude hadamard gate entanglement register measurement noise '
    const soil = 'fertilizer harvest irrigation seedling compost greenhouse crops rainfall '
    const got = folders({
      'Quantum gates.pdf': (wave + 'circuit depth ').repeat(6),
      'Quantum notes.pdf': (wave + 'phase kickback ').repeat(6),
      'Biology field trip.pdf': soil.repeat(6),
      'untitled.pdf': (wave + 'summary ').repeat(5),
      'unrelated.pdf': 'wedding guests seating dinner music flowers photographer venue '.repeat(5)
    })
    expect(got['untitled.pdf']).toBe('Quantum Computing')
    expect(got['unrelated.pdf']).toBe('Unsorted Documents')
  })

  it('files media by year and leaves unknown files alone', () => {
    expect(where('holiday.mp4')).toBe('Videos/2026')
    expect(where('data.xyz')).toBe(null)
  })
})
