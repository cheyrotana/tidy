import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync
} from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Executor, freeName } from './execute'
import { notReady } from './watcher'
import { Tidy } from './tidy'
import { unsafeFolder } from './unsafe'
import type { KnownFolders } from './template'

let root: string
let known: KnownFolders
let trashed: string[]

// The "Recycle Bin" in tests is a folder, so trashed files can be checked.
const trash = async (p: string): Promise<void> => {
  trashed.push(p)
  const bin = path.join(root, 'bin')
  mkdirSync(bin, { recursive: true })
  await fs.rename(p, path.join(bin, `${trashed.length}-${path.basename(p)}`))
}

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'tidy-test-'))
  const dir = (n: string): string => {
    const p = path.join(root, 'home', n)
    mkdirSync(p, { recursive: true })
    return p
  }
  known = {
    home: path.join(root, 'home'),
    downloads: dir('Downloads'),
    desktop: dir('Desktop'),
    documents: dir('Documents'),
    pictures: dir('Pictures'),
    videos: dir('Videos'),
    music: dir('Music')
  }
  trashed = []
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (folder: string, name: string, content = 'hello ' + name): string => {
  const p = path.join(folder, name)
  writeFileSync(p, content)
  return p
}

const makeTidy = (): Tidy =>
  new Tidy({
    known,
    dataDir: path.join(root, 'data'),
    trash,
    notify: () => {},
    changed: () => {},
    setRunAtLogin: () => {}
  })

describe('Executor', () => {
  const exec = (duplicates: 'trash' | 'keep-both' = 'trash') =>
    new Executor({ trash, now: () => 1, id: () => 'id', sleep: async () => {} }, () => ({
      duplicates
    }))

  it('never overwrites: picks "name (1).ext"', async () => {
    const dest = path.join(known.downloads, 'PDFs')
    mkdirSync(dest)
    put(dest, 'a.pdf', 'old')
    const src = put(known.downloads, 'a.pdf', 'new')
    const entry = await exec().run({
      kind: 'move',
      file: { path: src, name: 'a.pdf', ext: 'pdf', size: 3, mtimeMs: 0, folder: known.downloads },
      to: path.join(dest, 'a.pdf'),
      ruleId: 'r',
      ruleName: 'r'
    })
    expect(entry).toMatchObject({ kind: 'moved', to: path.join(dest, 'a (1).pdf') })
    expect(readFileSync(path.join(dest, 'a.pdf'), 'utf8')).toBe('old')
    expect(readFileSync(path.join(dest, 'a (1).pdf'), 'utf8')).toBe('new')
  })

  it('sends an exact copy to the bin instead of keeping two', async () => {
    const dest = path.join(known.downloads, 'PDFs')
    mkdirSync(dest)
    const kept = put(dest, 'report.pdf', 'same bytes')
    const src = put(known.downloads, 'report (1).pdf', 'same bytes')
    const plan = {
      kind: 'move' as const,
      file: {
        path: src,
        name: 'report (1).pdf',
        ext: 'pdf',
        size: 10,
        mtimeMs: 0,
        folder: known.downloads
      },
      to: path.join(dest, 'report (1).pdf'),
      ruleId: 'r',
      ruleName: 'r'
    }
    expect(await exec().run(plan)).toMatchObject({ kind: 'duplicate', to: kept })
    expect(trashed).toEqual([src])
    expect(readdirSync(dest)).toEqual(['report.pdf'])
  })

  it('keeps both copies when asked to', async () => {
    const dest = path.join(known.downloads, 'PDFs')
    mkdirSync(dest)
    put(dest, 'report.pdf', 'same bytes')
    const src = put(known.downloads, 'report.pdf', 'same bytes')
    const entry = await exec('keep-both').run({
      kind: 'move',
      file: {
        path: src,
        name: 'report.pdf',
        ext: 'pdf',
        size: 10,
        mtimeMs: 0,
        folder: known.downloads
      },
      to: path.join(dest, 'report.pdf'),
      ruleId: 'r',
      ruleName: 'r'
    })
    expect(entry?.kind).toBe('moved')
    expect(readdirSync(dest).sort()).toEqual(['report (1).pdf', 'report.pdf'])
  })

  it('reports a file that vanished instead of throwing', async () => {
    const entry = await exec().run({
      kind: 'trash',
      file: {
        path: path.join(known.downloads, 'gone.zip'),
        name: 'gone.zip',
        ext: 'zip',
        size: 1,
        mtimeMs: 0,
        folder: known.downloads
      },
      ruleId: 'r',
      ruleName: 'r',
      reason: 'r'
    })
    expect(entry).toMatchObject({ kind: 'failed', error: 'The file is no longer there' })
  })

  it('finds free names past (1)', async () => {
    put(known.downloads, 'x.tar.gz')
    put(known.downloads, 'x (1).tar.gz')
    expect(await freeName(path.join(known.downloads, 'x.tar.gz'))).toBe(
      path.join(known.downloads, 'x (2).tar.gz')
    )
  })
})

describe('Tidy', () => {
  it('previews, applies and undoes "Tidy now"', async () => {
    const tidy = makeTidy()
    put(known.downloads, 'notes.pdf')
    put(known.downloads, 'setup.exe')
    put(known.downloads, 'thing.xyz')
    put(known.downloads, 'movie.mp4.crdownload')

    const plans = await tidy.preview()
    const moves = plans.filter((p) => p.kind === 'move')
    expect(moves.map((p) => p.file.name).sort()).toEqual(['notes.pdf', 'setup.exe'])

    const done = await tidy.apply(moves)
    expect(done.every((e) => e.kind === 'moved')).toBe(true)
    expect(existsSync(path.join(known.downloads, 'PDFs', 'notes.pdf'))).toBe(true)
    expect(existsSync(path.join(known.downloads, 'Installers', 'setup.exe'))).toBe(true)
    expect(tidy.status().today.files).toBe(2)

    const pdf = done.find((e) => e.from.endsWith('notes.pdf'))!
    const undone = await tidy.undo(pdf.id)
    expect(undone.undoneAt).toBeTruthy()
    expect(existsSync(path.join(known.downloads, 'notes.pdf'))).toBe(true)
    // The empty PDFs folder Tidy made is gone again.
    expect(existsSync(path.join(known.downloads, 'PDFs'))).toBe(false)
    expect(tidy.status().today.files).toBe(1)

    // A file the user moved back is left alone from then on.
    const again = await tidy.preview()
    expect(again.find((p) => p.file.name === 'notes.pdf')).toMatchObject({ kind: 'none' })
    await tidy.stop()
  })

  it('lists the folders it filed into, with date folders counted as their parent', async () => {
    const tidy = makeTidy()
    put(known.downloads, 'Screenshot 2026-12-22 104512.png')
    put(known.downloads, 'Screenshot 2026-12-20 091233.png')
    put(known.downloads, 'a.pdf')
    await tidy.apply((await tidy.preview()).filter((p) => p.kind === 'move'))
    const shelves = await tidy.shelves()
    expect(shelves.map((s) => [s.name, s.files, s.filed])).toEqual([
      ['Screenshots', 2, 2],
      ['PDFs', 1, 1]
    ])
    await tidy.stop()
  })

  it('starts at login only once that is switched on', async () => {
    const calls: boolean[] = []
    const deps = {
      known,
      dataDir: path.join(root, 'data'),
      trash,
      notify: () => {},
      changed: () => {}
    }
    const first = new Tidy({ ...deps, setRunAtLogin: (on) => calls.push(on) })
    first.start()
    expect(calls).toEqual([])
    await first.saveSettings({ ...first.settings, paused: false })
    expect(calls).toEqual([false])
    await first.saveSettings({ ...first.settings, runAtLogin: true })
    expect(calls).toEqual([false, true])
    await first.stop()
    // Next launch, setup is done: it is kept in step with the setting straight away.
    const second = new Tidy({ ...deps, setRunAtLogin: (on) => calls.push(on) })
    second.start()
    expect(calls).toEqual([false, true, true])
    await second.stop()
  })

  it('keeps settings and activity between runs', async () => {
    const first = makeTidy()
    expect(first.store.firstRun).toBe(true)
    await first.saveSettings({ ...first.settings, mode: 'ask' })
    put(known.downloads, 'a.docx')
    await first.apply((await first.preview()).filter((p) => p.kind === 'move'))
    await first.stop()

    const second = makeTidy()
    expect(second.store.firstRun).toBe(false)
    expect(second.settings.mode).toBe('ask')
    expect(second.store.entries()).toHaveLength(1)
    await second.stop()
  })

  it('refuses the Windows drive, the user folder or system folders', async () => {
    // known.home sits on the same drive as the test folders, so that drive counts as the Windows one.
    expect(unsafeFolder(path.parse(known.home).root, known)).toMatch(/whole system drive/)
    if (process.platform === 'win32') {
      const other = path.parse(known.home).root.toUpperCase().startsWith('C') ? 'D:\\' : 'C:\\'
      expect(unsafeFolder(other, known)).toBeNull()
      expect(unsafeFolder('C:\\Windows\\System32', known)).toMatch(/system/)
    } else {
      for (const p of ['/System/x', '/Applications', '/private/var/x', '/Users/me/Library/Mail'])
        expect(unsafeFolder(p, known)).toMatch(/system/)
      expect(unsafeFolder('/Users/me/Library/CloudStorage/Drive', known)).toBeNull()
      expect(unsafeFolder('/Volumes/USB', known)).toBeNull()
      const moved = { ...known, home: '/Volumes/Big/me' }
      expect(unsafeFolder('/Volumes/Big/me/Library/Mail', moved)).toMatch(/system/)
      expect(unsafeFolder('/Volumes/Big/me/Library/CloudStorage/Drive', moved)).toBeNull()
      expect(unsafeFolder('/Volumes/Big/me/Library books', moved)).toBeNull()
    }
    expect(unsafeFolder(known.home, known)).toMatch(/user folder/)
    expect(unsafeFolder(known.downloads, known)).toBeNull()
    const tidy = makeTidy()
    await expect(
      tidy.saveSettings({ ...tidy.settings, folders: [{ path: known.home, enabled: true }] })
    ).rejects.toThrow(/user folder/)
    await tidy.stop()
  })

  it('tells which rule a file name would hit', async () => {
    const tidy = makeTidy()
    const r = tidy.testRule('Screenshot 2026-12-22.png', known.downloads, 1, 0)
    expect(r.category).toBe('screenshots')
    expect(r.plan).toMatchObject({ kind: 'move', ruleId: 'screenshots' })
    await tidy.stop()
  })
})

describe('closing', () => {
  it('waits until a move in progress is in the log', async () => {
    const tidy = makeTidy()
    const from = put(known.downloads, 'late.pdf')
    const plans = await tidy.preview()
    void tidy.apply(plans.filter((p) => p.file.path === from))
    await tidy.stop()
    expect(existsSync(from)).toBe(false)
    expect(makeTidy().store.entries()).toMatchObject([{ kind: 'moved', from }])
  })
})

describe('watching', () => {
  const waitFor = async (check: () => boolean, ms = 6000): Promise<void> => {
    const end = Date.now() + ms
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out')
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  it('sorts a new download once it settles, and skips it while partial', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, autoSort: true, settleSeconds: 1, paused: false })
    tidy.start()
    const partial = put(known.downloads, 'slides.pptx.crdownload', 'data')
    await new Promise((r) => setTimeout(r, 1500))
    expect(existsSync(partial)).toBe(true)
    // The browser finishes: the partial file is renamed to its real name.
    await fs.rename(partial, path.join(known.downloads, 'slides.pptx'))
    await waitFor(() => existsSync(path.join(known.downloads, 'Slides', 'slides.pptx')))
    await tidy.stop()
  })

  it('holds new files in the inbox in ask mode', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({
      ...tidy.settings,
      autoSort: true,
      settleSeconds: 1,
      paused: false,
      mode: 'ask'
    })
    tidy.start()
    put(known.downloads, 'cv.docx')
    await waitFor(() => tidy.inbox().length === 1)
    expect(existsSync(path.join(known.downloads, 'cv.docx'))).toBe(true)
    await tidy.apply(tidy.inbox().map((i) => i.plan))
    expect(existsSync(path.join(known.documents, 'CVs', 'cv.docx'))).toBe(true)
    expect(tidy.inbox()).toHaveLength(0)
    await tidy.stop()
  })
})

describe('sorting by what a file is about', () => {
  const topics = [
    { name: 'Networking', keywords: ['network', 'tcp', 'osi', 'router'] },
    { name: 'Database', keywords: ['sql', 'database', 'query'] }
  ]

  it('files by topic and type, read from the text', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, topics })
    put(
      known.downloads,
      'Lab 3.txt',
      'Lab sheet. Configure the router and check TCP traffic on the network.'
    )
    put(known.downloads, 'invoice 77.txt', 'Amount due 40 dollars')
    put(known.downloads, 'holiday.txt', 'we went to the beach')
    const plans = await tidy.preview()
    const to = (n: string): string | undefined => {
      const p = plans.find((x) => x.file.name === n)
      return p?.kind === 'move' ? p.to : undefined
    }
    expect(to('Lab 3.txt')).toBe(path.join(known.documents, 'Networking', 'Labs', 'Lab 3.txt'))
    // No topic fits, but the type does.
    expect(to('invoice 77.txt')).toBe(path.join(known.documents, 'Invoices', 'invoice 77.txt'))
    // Nothing fits: the normal cards decide.
    expect(to('holiday.txt')).toBe(path.join(known.downloads, 'Documents', 'holiday.txt'))
    await tidy.stop()
  })

  it('can be switched off', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, topics, contentSort: false })
    put(known.downloads, 'invoice 77.txt', 'Amount due 40 dollars')
    const plans = await tidy.preview()
    expect(plans[0]).toMatchObject({
      to: path.join(known.downloads, 'Documents', 'invoice 77.txt')
    })
    await tidy.stop()
  })

  it('holds an unclear one in the in-tray even when filing right away', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({
      ...tidy.settings,
      topics,
      autoSort: true,
      settleSeconds: 1,
      paused: false
    })
    tidy.start()
    put(known.downloads, 'week 4 notes.txt', 'network database query router lecture')
    const end = Date.now() + 6000
    while (tidy.inbox().length === 0 && Date.now() < end)
      await new Promise((r) => setTimeout(r, 100))
    expect(tidy.inbox()[0]?.plan.ruleName).toMatch(/best guess/)
    expect(existsSync(path.join(known.downloads, 'week 4 notes.txt'))).toBe(true)
    await tidy.stop()
  })
})

describe('undoing a whole clean-up', () => {
  it('puts every file filed by one press of File back', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, contentSort: false })
    put(known.downloads, 'a.pdf', 'a')
    put(known.downloads, 'b.zip', 'b')
    const done = await tidy.apply(await tidy.preview())
    expect(new Set(done.map((d) => d.batch)).size).toBe(1)
    expect(existsSync(path.join(known.downloads, 'a.pdf'))).toBe(false)
    const r = await tidy.undoBatch(done[0].batch!)
    expect(r).toMatchObject({ undone: 2, failed: 0 })
    expect(existsSync(path.join(known.downloads, 'a.pdf'))).toBe(true)
    expect(existsSync(path.join(known.downloads, 'b.zip'))).toBe(true)
    // And they are left alone from then on.
    expect((await tidy.preview()).every((p) => p.kind === 'none')).toBe(true)
    await tidy.stop()
  })
})

describe('sorting only when asked', () => {
  const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

  it('does not touch new files unless automatic sorting is on', async () => {
    const tidy = makeTidy()
    expect(tidy.settings.autoSort).toBe(false)
    await tidy.saveSettings({ ...tidy.settings, settleSeconds: 1, paused: false })
    tidy.start()
    const p = put(known.downloads, 'new.pdf')
    await pause(2000)
    expect(existsSync(p)).toBe(true)
    expect(tidy.inbox()).toEqual([])
    await tidy.stop()
  })

  it('turns automatic sorting off for settings saved before the choice existed', () => {
    mkdirSync(path.join(root, 'data'), { recursive: true })
    writeFileSync(path.join(root, 'data', 'settings.json'), JSON.stringify({ mode: 'auto' }))
    expect(makeTidy().settings.autoSort).toBe(false)
  })

  it('does not take a file that was only opened for a new one', async () => {
    const old = put(known.downloads, 'old.pdf')
    const past = new Date('2020-01-01')
    await fs.utimes(old, past, past)
    const tidy = makeTidy()
    await tidy.saveSettings({
      ...tidy.settings,
      autoSort: true,
      settleSeconds: 1,
      paused: false,
      contentSort: false
    })
    await fs.utimes(old, new Date(), past)
    readFileSync(old)
    await pause(2000)
    expect(existsSync(old)).toBe(true)
    writeFileSync(old, 'new contents')
    await pause(2500)
    expect(existsSync(old)).toBe(false)
    await tidy.stop()
  })

  it('sorts only the folder that was picked, including files put back earlier', async () => {
    const tidy = makeTidy()
    const sortTo = path.join(root, 'drive')
    await tidy.saveSettings({ ...tidy.settings, sortTo })
    const folder = path.join(root, 'elsewhere')
    mkdirSync(folder)
    put(folder, 'Quantum Algorithms Report.pdf')
    const other = put(known.downloads, 'b.pdf')
    await tidy.apply(await tidy.preview(folder))
    expect(
      existsSync(path.join(sortTo, 'Quantum Computing', 'Reports', 'Quantum Algorithms Report.pdf'))
    ).toBe(true)
    expect(existsSync(other)).toBe(true)
    await tidy.undoAll()
    expect((await tidy.preview(folder)).map((p) => p.kind)).toEqual(['move'])
    await tidy.stop()
  })

  it('tells how far it is, and leaves no empty folders after putting everything back', async () => {
    const tidy = makeTidy()
    const sortTo = path.join(root, 'drive')
    mkdirSync(path.join(sortTo, 'Mine'), { recursive: true })
    await tidy.saveSettings({ ...tidy.settings, sortTo })
    const folder = path.join(root, 'elsewhere')
    mkdirSync(path.join(folder, 'not a file'), { recursive: true })
    put(folder, 'Quantum Algorithms Report.pdf')
    put(folder, 'Quantum Computing Lab 2.pdf')
    const seen: string[] = []
    const plans = await tidy.preview(folder, (p) => seen.push(`${p.stage} ${p.count}/${p.total}`))
    expect(seen[0]).toBe('reading 0/2')
    expect(seen).toContain('reading 2/2')
    const done = await tidy.apply(plans)
    expect(done.map((e) => e.kind)).toEqual(['moved', 'moved'])
    expect(readdirSync(sortTo).length).toBeGreaterThan(1)
    const steps: number[] = []
    const { back } = await tidy.undoBatch(done[0].batch!, (n) => steps.push(n))
    expect(steps).toEqual([1, 2])
    expect(back.map((e) => path.dirname(e.from))).toEqual([folder, folder])
    expect(readdirSync(sortTo)).toEqual(['Mine'])
    await tidy.stop()
  })

  it('sorts what is waiting into any place, and leaves what was put back', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({
      ...tidy.settings,
      folders: [{ path: known.downloads, enabled: true }]
    })
    put(known.downloads, 'Quantum Algorithms Report.pdf')
    const back = put(known.downloads, 'Quantum Computing Lab 2.pdf')
    const { birthtimeMs } = await fs.stat(back)
    tidy.store.wentBack({ id: 'x', at: 1, kind: 'moved', from: back, size: 1 }, birthtimeMs)
    const into = path.join(root, 'anywhere')
    const plans = await tidy.preview(undefined, undefined, into)
    expect(plans.map((p) => p.kind === 'move' && path.relative(into, p.to))).toEqual([
      path.join('Quantum Computing', 'Reports', 'Quantum Algorithms Report.pdf')
    ])
    await expect(tidy.preview(undefined, undefined, known.home)).rejects.toThrow('user folder')
    await tidy.stop()
  })

  it('accepts a whole drive as the place to sort into', async () => {
    const tidy = makeTidy()
    const drive = process.platform === 'darwin' ? '/Volumes/USB' : path.parse(root).root
    await tidy.saveSettings({ ...tidy.settings, sortTo: drive })
    const folder = path.join(root, 'elsewhere')
    mkdirSync(folder)
    put(folder, 'ML_Report.pdf')
    const [plan] = await tidy.preview(folder)
    expect(plan.kind === 'move' && plan.to).toBe(
      path.join(drive, 'Machine Learning', 'Reports', 'Machine Learning Report.pdf')
    )
    await tidy.stop()
  })

  it('refuses to sort a code project', async () => {
    const folder = path.join(root, 'app')
    mkdirSync(folder)
    put(folder, 'package.json')
    await expect(makeTidy().preview(folder)).rejects.toThrow('code project')
  })
})

describe('learning from what is written in a file', () => {
  it('sends files that read like one you moved to the same folder', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, sortTo: path.join(root, 'drive') })
    const folder = path.join(root, 'elsewhere')
    const mine = path.join(root, 'Garden')
    mkdirSync(folder)
    const soil = 'fertilizer harvest irrigation seedling compost greenhouse crops rainfall '
    put(folder, 'aaa.txt', soil.repeat(6))
    put(
      folder,
      'zzz.txt',
      'wedding guests seating dinner music flowers photographer venue '.repeat(6)
    )
    const plans = await tidy.preview(folder)
    const first = plans.find((p) => p.file.name === 'aaa.txt')!
    await tidy.apply([
      {
        kind: 'move',
        file: first.file,
        to: path.join(mine, 'aaa.txt'),
        ruleId: 'chosen',
        ruleName: 'Where you put it'
      }
    ])
    put(folder, 'qqq.txt', (soil + 'tomato ').repeat(5))
    const next = await tidy.preview(folder)
    const to = (n: string): string | undefined => {
      const p = next.find((x) => x.file.name === n)
      return p?.kind === 'move' ? path.dirname(p.to) : undefined
    }
    expect(to('qqq.txt')).toBe(mine)
    expect(to('zzz.txt')).not.toBe(mine)
    await tidy.stop()
  })
})

describe('undoing everything', () => {
  it('puts back files sorted at different times, and counts the ones it cannot', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, contentSort: false })
    for (const name of ['a.pdf', 'b.zip', 'c.pdf']) {
      put(known.downloads, name)
      await tidy.apply(await tidy.preview())
    }
    expect(tidy.status().undoable).toBe(3)
    rmSync(path.join(known.downloads, 'PDFs', 'c.pdf'))
    expect(await tidy.undoAll()).toMatchObject({ undone: 2, failed: 1 })
    expect(existsSync(path.join(known.downloads, 'a.pdf'))).toBe(true)
    expect(existsSync(path.join(known.downloads, 'b.zip'))).toBe(true)
    expect((await tidy.preview()).every((p) => p.kind === 'none')).toBe(true)
    await tidy.stop()
  })

  it('returns a file moved twice to where it first was', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, contentSort: false })
    put(known.downloads, 'a.pdf')
    const [entry] = await tidy.apply(await tidy.preview())
    await tidy.refile(entry.id, path.join(known.documents, 'Mine'))
    const { undone, failed, back } = await tidy.undoAll()
    expect({ undone, failed }).toEqual({ undone: 2, failed: 0 })
    expect(back.map((e) => e.from)).toEqual([path.join(known.downloads, 'a.pdf')])
    expect(existsSync(path.join(known.downloads, 'a.pdf'))).toBe(true)
    expect(tidy.status().undoable).toBe(0)
    await tidy.stop()
  })
})

describe('chat app folders', () => {
  it('watches Telegram Desktop inside Downloads and files as if it were Downloads', async () => {
    const tg = path.join(known.downloads, 'Telegram Desktop')
    await fs.mkdir(tg, { recursive: true })
    const tidy = makeTidy()
    await tidy.saveSettings({
      ...tidy.settings,
      contentSort: false,
      autoSort: true,
      settleSeconds: 1,
      paused: false
    })
    tidy.start()
    expect(tidy.status().apps.map((a) => a.toLowerCase())).toContain(tg.toLowerCase())
    const plans = await tidy.preview()
    expect(plans).toEqual([])
    put(tg, 'lecture notes.pdf', 'pdf')
    const waitFor = async (ok: () => boolean): Promise<void> => {
      const end = Date.now() + 6000
      while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 100))
    }
    await waitFor(() => existsSync(path.join(known.downloads, 'PDFs', 'lecture notes.pdf')))
    expect(existsSync(path.join(known.downloads, 'PDFs', 'lecture notes.pdf'))).toBe(true)
    await tidy.stop()
  })

  it('can be switched off', async () => {
    await fs.mkdir(path.join(known.downloads, 'Telegram Desktop'), { recursive: true })
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, watchAppFolders: false, paused: false })
    expect(tidy.status().apps).toEqual([])
    await tidy.stop()
  })
})

describe('learning from corrections', () => {
  it('moves a file where you say, then files the next one like it there', async () => {
    const tidy = makeTidy()
    await tidy.saveSettings({ ...tidy.settings, contentSort: false })
    put(known.downloads, 'Bongkert payslip Nov.pdf', 'nov')
    const [first] = await tidy.apply(await tidy.preview())
    const pay = path.join(known.documents, 'Payslips')
    await fs.mkdir(pay, { recursive: true })
    const moved = await tidy.refile(first.id, pay)
    expect(moved.to).toBe(path.join(pay, 'Bongkert payslip Nov.pdf'))
    expect(tidy.settings.learned[0].folder).toBe(pay)
    put(known.downloads, 'Bongkert payslip Dec.pdf', 'dec')
    const next = (await tidy.preview()).find((p) => p.file.name === 'Bongkert payslip Dec.pdf')
    expect(next).toMatchObject({
      kind: 'move',
      to: path.join(pay, 'Bongkert payslip Dec.pdf'),
      ruleId: 'learned'
    })
    await tidy.stop()
  })
})

describe('notReady', () => {
  it('waits for empty placeholders and .part siblings', async () => {
    const empty = put(known.downloads, 'big.zip', '')
    expect(await notReady(empty)).toBe('empty')
    const real = put(known.downloads, 'film.mp4', 'data')
    put(known.downloads, 'film.mp4.part', 'more')
    expect(await notReady(real)).toBe('still downloading')
    expect(await notReady(put(known.downloads, 'ok.pdf'))).toBeNull()
    expect(await notReady(path.join(known.downloads, 'nope'))).toBe('gone')
  })
})
