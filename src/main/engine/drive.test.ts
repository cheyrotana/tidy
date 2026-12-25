import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TYPES } from './content'
import { indexDrive, keepTogether, planDrive, planOnDrive, walkDrive } from './drive'
import { fileInfo } from './plan'

/** A pretend drive D: with programs, code, organised school folders and a messy Downloads. */
let D = ''
const put = (rel: string, body = 'x', ageDays = 0): void => {
  const p = path.join(D, rel)
  mkdirSync(path.dirname(p), { recursive: true })
  writeFileSync(p, body)
  if (ageDays) {
    const t = Date.now() / 1000 - ageDays * 86400
    utimesSync(p, t, t)
  }
}

beforeAll(() => {
  D = mkdtempSync(path.join(os.tmpdir(), 'tidy-drive-'))
  // Programs and games: never touched.
  put('DataGrip 2025.2.4/bin/datagrip64.exe')
  put('DataGrip 2025.2.4/bin/jli.dll')
  put('obs-studio/obs64.exe')
  put('obs-studio/obs.dll')
  put('SteamLibrary/steamapps/common/Game/game.exe')
  put('Riot Games/readme.pdf')
  // Code: never touched, even the PDFs inside.
  put('Projects/UniFinder/package.json', '{}')
  put('Projects/UniFinder/docs/Networking lab spec.pdf')
  put('Projects/HRM/.git/HEAD')
  put('Projects/HRM/invoice-template.pdf')
  // Organised by the user: two years of Networking; Y4 is the one in use.
  put('School/Y3/Networking/old notes.txt', 'tcp', 400)
  put('School/Y4/Networking/Lectures/lecture 1.txt', 'osi model')
  put('School/Y4/Database/sql basics.txt', 'select')
  put('Installers/node-setup.exe')
  put('School/Y4/IR/Lab/ir lab 1.txt', 'indexing')
  put('Downloads/Lab sheet 7.pdf')
  put('Media/App Assets/upload-demo/jpg/a.jpg')
  put('Downloads/photo_8812.jpg')
  // Docs that belong to a code project, beside it: never moved.
  put('Projects/Intern-Project/docs/screens/08-report-export.png')
  put('Projects/Intern-Project/HRM/.git/HEAD')
  put('Projects/Intern-Project/PY/package.json', '{}')
  // A CV that mentions school a lot in its text: still a CV.
  put('Downloads/Rotana resume.txt', 'school school school high school university')
  // The mess.
  put('Downloads/Networking Lab 3.pdf')
  put('Downloads/Database Assignment 2.docx')
  put('Downloads/Invoice-2291.pdf')
  put('Downloads/vlc-installer.exe')
  put('Downloads/Networking/tcp handshake.png')
  put('Downloads/Trip/Database Assignment 9.docx')
  put('Downloads/Telegram Desktop/Networking Lab 8.pdf')
  put('Downloads/Telegram Desktop/docs/Networking Lab 9.pdf')
  put('useless/Networking Lab 10.pdf')
  put('Media/Networking Lab 11.pdf')
  put('Cloning Voice.rar')
  put('Downloads/movie.mp4.crdownload')
  // Lying in Downloads: an installer next to a stray .dll is not a program.
  put('Downloads/some-tool.exe')
  put('Downloads/msvcp140.dll')
  // App data with a folder that looks like a topic.
  put('Claude_AppData/LocalCache/Roaming/Claude/config.json')
  // Already organised by type, under a singular name.
  put('Documents/CV/My CV 2026.pdf')
  // A program whose .exe lives in bin.
  put('JetTool/bin/tool64.exe')
  put('JetTool/bin/tool.dll')
  put('JetTool/lib/app.jar')
  put('JetTool/product-info.json')
})
afterAll(() => rmSync(D, { recursive: true, force: true }))

async function plan(): Promise<Map<string, string>> {
  const map = await walkDrive(D)
  const index = indexDrive(map, [], DEFAULT_TYPES)
  const plans = await planDrive(map, index, DEFAULT_TYPES, (f) => f.ext === 'crdownload')
  const out = new Map<string, string>()
  for (const p of plans)
    if (p.kind === 'move') out.set(path.relative(D, p.file.path), path.relative(D, p.to))
  return out
}

describe('keepTogether', () => {
  it('knows programs, games and code', () => {
    expect(keepTogether('obs-studio', ['obs64.exe', 'obs.dll'])).toBe('app')
    expect(keepTogether('SteamLibrary', [])).toBe('app')
    expect(keepTogether('UniFinder', ['package.json', 'src'])).toBe('code')
    expect(keepTogether('HRM', ['.git', 'api'])).toBe('code')
    expect(keepTogether('Installers', ['node-setup.exe', 'vlc.msi'])).toBeNull()
    expect(keepTogether('School', ['Y3', 'Y4'])).toBeNull()
  })
})

describe('sorting a whole drive', () => {
  it('leaves programs, games and code projects alone', async () => {
    const map = await walkDrive(D)
    const skipped = map.skipped.map((s) => `${path.relative(D, s.path)}:${s.why}`)
    expect(skipped).toEqual(
      expect.arrayContaining([
        'DataGrip 2025.2.4:app',
        'obs-studio:app',
        'SteamLibrary:app',
        'Riot Games:app',
        'Claude_AppData:app',
        'JetTool:app',
        path.join('Projects', 'UniFinder') + ':code',
        path.join('Projects', 'HRM') + ':code',
        path.join('Projects', 'Intern-Project', 'HRM') + ':code'
      ])
    )
    const moves = await plan()
    expect([...moves.keys()].some((k) => /Projects|DataGrip|obs|Steam|Riot/.test(k))).toBe(false)
  })

  it('files loose things into the folders the drive already has', async () => {
    const moves = await plan()
    // The Networking folder in use (Y4), with a Labs folder made inside it.
    expect(moves.get(path.join('Downloads', 'Networking Lab 3.pdf'))).toBe(
      path.join('School', 'Y4', 'Networking', 'Labs', 'Networking Lab 3.pdf')
    )
    expect(moves.get(path.join('Downloads', 'Database Assignment 2.docx'))).toBe(
      path.join('School', 'Y4', 'Database', 'Assignments', 'Database Assignment 2.docx')
    )
    // An installer goes to the Installers folder that already exists.
    expect(moves.get(path.join('Downloads', 'vlc-installer.exe'))).toBe(
      path.join('Installers', 'vlc-installer.exe')
    )
    // No topic, but a clear type: into the drive's Documents folder.
    expect(moves.get(path.join('Downloads', 'Invoice-2291.pdf'))).toBe(
      path.join('Documents', 'Invoices', 'Invoice-2291.pdf')
    )
    // An existing CV folder is used, and "school" in the text does not make it school work.
    expect(moves.get(path.join('Downloads', 'Rotana resume.txt'))).toBe(
      path.join('Documents', 'CV', 'Rotana resume.txt')
    )
    // Files beside code projects stay.
    expect([...moves.keys()].some((k) => k.includes('Intern-Project'))).toBe(false)
    // A loose file at the top of the drive.
    expect(moves.get('Cloning Voice.rar')).toBe(path.join('Archives', 'Cloning Voice.rar'))
    // Still downloading: left alone.
    expect(moves.has(path.join('Downloads', 'movie.mp4.crdownload'))).toBe(false)
  })

  it('puts a lab of unknown subject beside the subjects, not inside one', async () => {
    const moves = await plan()
    expect(moves.get(path.join('Downloads', 'Lab sheet 7.pdf'))).toBe(
      path.join('School', 'Y4', 'Labs', 'Lab sheet 7.pdf')
    )
  })

  it('does not take a folder named after an extension for a topic', async () => {
    const moves = await plan()
    expect(moves.get(path.join('Downloads', 'photo_8812.jpg'))).toBe(
      path.join('Downloads', 'Images', 'photo_8812.jpg')
    )
  })

  it('leaves every file that is already in a folder', async () => {
    const from = new Set([...(await plan()).keys()].map((k) => path.dirname(k)))
    expect([...from].sort()).toEqual(['.', 'Downloads'])
  })

  it('files what an app has just saved, but nothing in a folder inside there', async () => {
    const index = indexDrive(await walkDrive(D), [], DEFAULT_TYPES)
    const at = (rel: string): ReturnType<typeof planOnDrive> => {
      const p = path.join(D, rel)
      return planOnDrive(fileInfo(p, path.dirname(p), 1, 0), index, DEFAULT_TYPES)
    }
    expect(await at('Downloads/Telegram Desktop/Networking Lab 8.pdf')).toMatchObject({
      to: path.join(D, 'School', 'Y4', 'Networking', 'Labs', 'Networking Lab 8.pdf')
    })
    expect(await at('Downloads/Telegram Desktop/docs/Networking Lab 9.pdf')).toBeNull()
  })

  it('leaves files that are already organised where they are', async () => {
    const moves = await plan()
    expect(moves.has(path.join('Documents', 'CV', 'My CV 2026.pdf'))).toBe(false)
    expect(moves.has(path.join('Downloads', 'some-tool.exe'))).toBe(true)
    for (const k of moves.keys()) expect(k.startsWith('School')).toBe(false)
    expect(moves.has(path.join('Installers', 'node-setup.exe'))).toBe(false)
  })

  it('walks quickly without reading files when only learning the layout', async () => {
    const map = await walkDrive(D, { files: false })
    expect(map.files).toHaveLength(0)
    expect(map.folders.some((f) => f.name === 'Networking')).toBe(true)
  })

  it('does not count a code folder as somewhere to file things', async () => {
    const map = await walkDrive(D)
    expect(existsSync(path.join(D, 'Projects', 'UniFinder'))).toBe(true)
    expect(map.folders.some((f) => f.name === 'UniFinder')).toBe(false)
  })
})

describe('Mac apps and libraries', () => {
  it('are left whole, since each one is a folder', () => {
    expect(keepTogether('Preview.app', ['Contents'])).toBe('app')
    expect(keepTogether('Photos Library.photoslibrary', ['database'])).toBe('app')
    expect(keepTogether('Job application', ['cv.pdf'])).toBe(null)
  })
})
