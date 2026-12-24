import { existsSync, mkdirSync, mkdtempSync, promises as fs, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Plan } from '../../shared/types'
import type { KnownFolders } from './template'
import { Tidy } from './tidy'
import { FolderWatcher } from './watcher'

let root: string
let known: KnownFolders
const open: Tidy[] = []
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'tidy-state-'))
  const dir = (n: string): string => {
    mkdirSync(path.join(root, 'home', n), { recursive: true })
    return path.join(root, 'home', n)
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
})
afterEach(async () => {
  for (const tidy of open.splice(0)) await tidy.stop()
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

const put = (p: string, text = p): string => {
  const full = path.join(root, p)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, text)
  return full
}
const make = (): Tidy => {
  const tidy = new Tidy({
    known,
    dataDir: path.join(root, 'data'),
    trash: (p) => fs.unlink(p),
    notify: () => {},
    changed: () => {},
    setRunAtLogin: () => {}
  })
  open.push(tidy)
  return tidy
}
const until = async (check: () => boolean): Promise<void> => {
  const end = Date.now() + 8000
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 50))
  }
}
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const topics = [
  { name: 'Networking', keywords: ['router'] },
  { name: 'Databases', keywords: ['sql'] }
]
const goes = (p: Plan | undefined): string | null =>
  p?.kind === 'move' ? path.relative(known.home, p.to) : null

describe('files waiting for a yes', () => {
  const waiting = async (): Promise<Tidy> => {
    const tidy = make()
    await tidy.saveSettings({ ...tidy.settings, autoSort: true, settleSeconds: 1, topics })
    tidy.start()
    await pause(600)
    put('home/Downloads/thing.txt', 'router router sql sql')
    await until(() => tidy.inbox().length === 1)
    return tidy
  }

  it('keep their folder when another setting changes, and follow a new topic', async () => {
    const tidy = await waiting()
    const before = goes(tidy.inbox()[0].plan)
    expect(before).toBe(path.join('Documents', 'Networking', 'thing.txt'))
    await tidy.saveSettings({ ...tidy.settings, notify: false })
    await pause(200)
    expect(goes(tidy.inbox()[0].plan)).toBe(before)
    await tidy.saveSettings({
      ...tidy.settings,
      topics: [{ name: 'Routers', keywords: ['router'] }]
    })
    await until(
      () => goes(tidy.inbox()[0]?.plan) === path.join('Documents', 'Routers', 'thing.txt')
    )
  })

  it('still wait after a restart, unless they are gone', async () => {
    await (await waiting()).stop()
    const again = make()
    expect(again.inbox()).toHaveLength(1)
    await again.stop()
    rmSync(path.join(known.downloads, 'thing.txt'))
    const third = make()
    third.start()
    await until(() => third.inbox().length === 0)
  })

  it('are remembered as left alone', async () => {
    const tidy = await waiting()
    const { path: file } = tidy.inbox()[0].plan.file
    tidy.dismiss([file])
    await tidy.stop()
    expect(await make().leftAlone()).toEqual([file])
  })
})

describe('sorting and putting back', () => {
  it('puts back more files than the list used to hold', async () => {
    const tidy = make()
    const folder = path.join(root, 'many')
    mkdirSync(folder)
    const plans = Array.from({ length: 2100 }, (_, i): Plan => {
      const name = `f${i}.txt`
      const file = { path: path.join(folder, name), name, ext: 'txt', size: 1, mtimeMs: 1, folder }
      writeFileSync(file.path, String(i))
      return { kind: 'move', file, to: path.join(root, 'to', name), ruleId: 'r', ruleName: 'r' }
    })
    tidy.settings.duplicates = 'keep-both'
    const [{ batch }] = await tidy.apply(plans)
    expect(await tidy.undoBatch(batch!)).toMatchObject({ undone: 2100, failed: 0 })
    expect(existsSync(path.join(root, 'to'))).toBe(false)
  }, 60_000)

  it('waits for a running sort before putting it back', async () => {
    const tidy = make()
    const from = put('home/Downloads/report.pdf')
    const plans = (await tidy.preview()).filter((p) => p.kind === 'move')
    const sorting = tidy.apply(plans)
    expect(await tidy.undoAll()).toMatchObject({ undone: 1 })
    await sorting
    expect(existsSync(from)).toBe(true)
  })

  it('goes by the topics of now on a sorted drive', async () => {
    const tidy = make()
    const downloads = path.dirname(put('home/drive/Downloads/zebra router notes.txt', 'zebra'))
    const folders = [{ path: downloads, enabled: true, drive: path.dirname(downloads) }]
    await tidy.saveSettings({ ...tidy.settings, folders, topics })
    expect(goes((await tidy.preview())[0])).toContain('Networking')
    await tidy.saveSettings({ ...tidy.settings, topics: [{ name: 'Zebras', keywords: ['zebra'] }] })
    expect(goes((await tidy.preview())[0])).toContain('Zebras')
  })

  it('does not sort before the welcome screen is finished', async () => {
    const tidy = make()
    tidy.settings.autoSort = true
    expect([tidy.isSetUp, tidy.status().watching]).toEqual([false, []])
    await tidy.saveSettings(tidy.settings)
    expect([tidy.isSetUp, tidy.status().watching]).toEqual([true, [known.downloads]])
  })

  it('takes away a folder it made that only holds a Finder note', async () => {
    const tidy = make()
    put('messy/Quantum Algorithms Report.txt', 'Qubits and quantum circuits')
    await tidy.saveSettings({ ...tidy.settings, sortTo: path.join(root, 'sorted') })
    const plans = await tidy.preview(path.join(root, 'messy'))
    const [done] = await tidy.apply(plans.filter((p) => p.kind === 'move'))
    writeFileSync(path.join(path.dirname(done.to!), '.DS_Store'), '')
    await tidy.undoAll()
    expect(existsSync(path.dirname(done.to!))).toBe(false)
  })
})

describe('watching', () => {
  it('waits for a file that is still growing', async () => {
    const seen: number[] = []
    const watcher = new FolderWatcher(
      () => seen.push(Date.now()),
      () => {}
    )
    watcher.set([known.downloads], 300)
    await pause(700)
    const big = put('home/Downloads/big.bin', 'start')
    let last = 0
    for (let i = 0; i < 8; i++) {
      await pause(150)
      writeFileSync(big, 'x'.repeat(1000 * (i + 1)))
      last = Date.now()
    }
    await until(() => seen.length > 0)
    watcher.close()
    expect(seen[0]).toBeGreaterThanOrEqual(last)
  })

  it('tries a folder again after it could not be read', async () => {
    const problems: (string | null)[] = []
    const watcher = new FolderWatcher(
      () => {},
      (_, error) => problems.push(error)
    )
    const inner = watcher as unknown as { stamps: () => never; watchers: Map<string, unknown> }
    const { stamps } = inner
    inner.stamps = () => {
      throw Object.assign(new Error('no'), { code: 'EPERM' })
    }
    watcher.set([known.downloads], 300)
    expect([problems, inner.watchers.size]).toEqual([['Tidy may not open it'], 0])
    inner.stamps = stamps
    watcher.set([known.downloads], 300)
    expect([problems.at(-1), inner.watchers.size]).toEqual([null, 1])
    watcher.close()
  })
})
