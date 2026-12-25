import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sameName } from './existing'
import { Tidy } from './tidy'

let root: string
let tidy: Tidy
let everywhere = true
const at = (...p: string[]): string => path.join(root, ...p)
const make = (rel: string): void => {
  mkdirSync(path.dirname(at(rel)), { recursive: true })
  writeFileSync(at(rel), rel)
}

beforeEach(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), 'tidy-existing-'))
  const folder = (n: string): string => {
    mkdirSync(at('home', n), { recursive: true })
    return at('home', n)
  }
  for (const d of ['D', 'E', 'messy']) mkdirSync(at(d))
  everywhere = true
  tidy = new Tidy({
    known: {
      home: at('home'),
      downloads: folder('Downloads'),
      desktop: folder('Desktop'),
      documents: folder('Documents'),
      pictures: folder('Pictures'),
      videos: folder('Videos'),
      music: folder('Music')
    },
    dataDir: at('data'),
    sortTo: at('D'),
    drives: async () => [at('D'), at('E')],
    fullAccess: async () => everywhere,
    trash: async () => {},
    notify: () => {},
    changed: () => {},
    setRunAtLogin: () => {}
  })
})

afterEach(async () => {
  await tidy.stop()
  rmSync(root, { recursive: true, force: true })
})

const goes = async (name: string, folder = 'messy'): Promise<string> => {
  make(`${folder}/${name}`)
  const plan = (await tidy.preview(at(folder))).find((p) => p.file.name === name)!
  return plan.kind === 'move'
    ? path.relative(root, path.dirname(plan.to)).split(path.sep).join('/')
    : plan.kind
}

describe('sorting into folders that already exist', () => {
  it('uses a matching folder on another drive', async () => {
    make('E/School/Year 4/Machine-Learning/old.pdf')
    expect(await goes('ML_Report.pdf')).toBe('E/School/Year 4/Machine-Learning')
  })

  it('looks nowhere but the place it sorts into when a Mac would ask about each folder', async () => {
    everywhere = false
    make('E/Machine Learning/old.pdf')
    make('D/School/Networking/old.pdf')
    expect(await goes('ML_Report.pdf')).toMatch(/^D\//)
    expect(await goes('Networking Lab 4.txt')).toMatch(/^D\/School\/Networking/)
    expect(tidy.searchRoots(false)).toEqual([at('home', 'Downloads')])
    await tidy.apply(await tidy.preview(at('messy')))
    expect(tidy.searchRoots(false)).toEqual([at('home', 'Downloads'), at('D')])
    expect(tidy.searchRoots()).toContain(at('home', 'Desktop'))
  })

  it('uses the folder for the type inside it, or makes one beside the others', async () => {
    make('E/Machine Learning/Report/old.pdf')
    expect(await goes('ML_Report.pdf')).toBe('E/Machine Learning/Report')
    expect(await goes('ML_Slides.pptx')).toBe('E/Machine Learning/Slides')
  })

  it('knows a folder by its initials, and an empty one by its name', async () => {
    make('E/ML/old.pdf')
    mkdirSync(at('E/DataBase'))
    expect(await goes('Machine Learning.pdf')).toBe('E/ML')
    expect(await goes('SQL database.pdf')).toBe('E/DataBase')
  })

  it('prefers the drive files are sorted into', async () => {
    make('E/Networking/old.pdf')
    make('D/School/Networking/old.pdf')
    expect(await goes('Networking.pdf')).toBe('D/School/Networking')
  })

  it('finds a folder named after a project in the file name', async () => {
    make('E/Work/Riverbank/plan.pdf')
    expect(await goes('Riverbank module spec.pdf')).toBe('E/Work/Riverbank')
    expect(await goes('Lunch menu.pdf')).toBe('D/Unsorted Documents')
  })

  it('uses a folder for a type when there is no subject', async () => {
    make('home/Documents/CV/old.pdf')
    expect(await goes('My-CV.pdf')).toBe('home/Documents/CV')
  })

  it('uses the folder for a kind of file at the top of the place it sorts into', async () => {
    make('D/Installers/old.exe')
    make('D/Images/old.jpg')
    make('D/Backup/Archives/old.zip')
    make('E/Archives/old.zip')
    make('D/Documents/old.pdf')
    expect(await goes('SomeTool.exe')).toBe('D/Installers')
    expect(await goes('holiday.jpg')).toMatch(/^D\/Images\/\d{4}$/)
    expect(await goes('holiday.rar')).toBe('D/Zip Files')
    expect(await goes('Lunch menu.pdf')).toBe('D/Unsorted Documents')
  })

  it('knows other words for a type', async () => {
    make('E/Resume/old.pdf')
    expect(await goes('My-CV.pdf')).toBe('E/Resume')
  })

  it('puts every CV in the resume folder, whatever job it is for', async () => {
    make('E/Personal/Resume/old.pdf')
    make('E/Personal/card.pdf')
    expect(await goes('My-CV.pdf')).toBe('E/Personal/Resume')
    expect(await goes('My CV Flutter Intern.pdf')).toBe('E/Personal/Resume')
  })

  it('does not take a vague folder name for a subject', async () => {
    make('E/Junk/old.pdf')
    make('E/test/old.pdf')
    expect(await goes('junk test.pdf')).toBe('D/Unsorted Documents')
  })

  it('never uses programs, code projects or folders in Downloads', async () => {
    make('E/Machine Learning/package.json')
    make('E/Program Files/Machine Learning/old.pdf')
    make('E/Downloads/Machine Learning/old.pdf')
    expect(await goes('ML_Report.pdf')).toBe('D/Machine Learning/Reports')
  })

  it('leaves a file that is already in the right folder', async () => {
    make('E/Machine Learning/old.pdf')
    expect(await goes('ML_Report.pdf', 'E/Machine Learning')).toBe('none')
  })

  it('works for automatic sorting too', async () => {
    make('E/Networking/old.pdf')
    await tidy.saveSettings({
      ...tidy.settings,
      topics: [{ name: 'Networking', keywords: ['tcp', 'router'] }]
    })
    writeFileSync(at('home/Downloads/tcp router.txt'), 'tcp router')
    const [plan] = await tidy.preview()
    expect(plan.kind === 'move' && path.dirname(plan.to)).toBe(at('E/Networking'))
  })
})

it('reads different spellings as one name', () => {
  for (const n of [
    'Machine Learning',
    'machine_learning',
    'MachineLearning',
    '01 - Machine-Learning'
  ])
    expect(sameName(n)).toBe('machinelearning')
})
