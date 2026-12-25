import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import plain from 'original-fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { binOn, elsewhere } from './platform'
import { onDisk, Sizes } from './sizes'

const KB = 1024
let D = ''
const put = (rel: string, size: number): void => {
  const p = path.join(D, rel)
  mkdirSync(path.dirname(p), { recursive: true })
  writeFileSync(p, Buffer.alloc(size, 7))
}

beforeAll(() => {
  D = mkdtempSync(path.join(os.tmpdir(), 'tidy-sizes-'))
  put('Games/Big/world.dat', 3072 * KB)
  put('Games/small.txt', 64 * KB)
  put('Notes/a.txt', 128 * KB)
  put('film.mp4', 2048 * KB)
  mkdirSync(path.join(D, 'Empty'))
  symlinkSync(path.join(D, 'Games'), path.join(D, 'Link'), 'junction')
})
afterAll(() => rmSync(D, { recursive: true, force: true }))

describe('sizes', () => {
  it('counts a locked folder as locked, without opening it', async () => {
    const all = await new Sizes().scan(D)
    const top = await new Sizes().scan(D, undefined, (p) => path.basename(p) === 'Games')
    expect(top.items.map((i) => i.name)).not.toContain('Games')
    expect(top.blocked).toBe(all.blocked + 1)
    expect(top.size).toBeLessThan(all.size)
  })

  it('counts a Mac disk once, and leaves other drives out of it', () => {
    for (const p of ['/Volumes', '/System/Volumes', '/dev'])
      expect(elsewhere(p, true), p).toBe(true)
    for (const p of ['/Users', '/System/Library', '/Volumes/USB', '/Users/me/dev'])
      expect(elsewhere(p, true), p).toBe(false)
    expect(elsewhere('/Volumes', false)).toBe(false)
  })

  it('counts an app package as one file, and does not keep it locked', async () => {
    const dir = path.join(D, '..', path.basename(D) + '-app')
    const at = path.join(dir, 'app.asar')
    mkdirSync(dir)
    const source = path.join(
      path.dirname(process.execPath),
      process.platform === 'darwin' ? '../Resources' : 'resources',
      'default_app.asar'
    )
    plain.writeFileSync(at, plain.readFileSync(source))
    const top = await new Sizes().scan(dir)
    expect(top.items).toMatchObject([{ name: 'app.asar', folder: false }])
    plain.rmSync(dir, { recursive: true })
    expect(plain.existsSync(dir)).toBe(false)
  })

  it('adds up folders, biggest first, and does not follow links', async () => {
    const top = await new Sizes().scan(D)
    expect(top.items.map((i) => i.name)).toEqual(['Games', 'film.mp4', 'Notes', 'Empty'])
    expect(top.items[0]).toMatchObject({ size: 3136 * KB, files: 2, folder: true })
    expect(top.size).toBe((3136 + 2048 + 128) * KB)
    expect(top.files).toBe(4)
  })

  it('opens a folder inside, even a small one it did not keep', async () => {
    const sizes = new Sizes()
    await sizes.scan(D)
    const games = await sizes.open(path.join(D, 'Games'))
    expect(games?.items.map((i) => i.name)).toEqual(['Big', 'small.txt'])
    const notes = await sizes.open(path.join(D, 'Notes'))
    expect(notes?.items).toMatchObject([{ name: 'a.txt', size: 128 * KB, folder: false }])
  })

  it('counts folders, finds the newest file, and lists big files and types', async () => {
    const sizes = new Sizes()
    const top = await sizes.scan(D)
    const games = top.items.find((i) => i.name === 'Games')!
    expect(games).toMatchObject({ folders: 1, length: 3136 * KB })
    expect(Date.now() - games.mtimeMs).toBeLessThan(60_000)
    const report = sizes.report(D)!
    expect(report.biggest.map((i) => i.name)).toEqual([
      'world.dat',
      'film.mp4',
      'a.txt',
      'small.txt'
    ])
    expect(report.biggest[0].path).toBe(path.join(D, 'Games', 'Big', 'world.dat'))
    expect(report.types).toEqual([
      { ext: 'dat', size: 3072 * KB, files: 1 },
      { ext: 'mp4', size: 2048 * KB, files: 1 },
      { ext: 'txt', size: 192 * KB, files: 2 }
    ])
    expect(sizes.report(path.join(D, 'Games'))).toBeNull()
  })

  it('misses no big file on a crowded drive', async () => {
    for (let i = 0; i < 260; i++) put(`Lots/${i % 13}/f${i}.bin`, (((i * 37) % 260) + 1) * 4 * KB)
    const sizes = new Sizes()
    await sizes.scan(path.join(D, 'Lots'))
    const { biggest } = sizes.report(path.join(D, 'Lots'))!
    expect(biggest.map((b) => b.size / (4 * KB))).toEqual(
      Array.from({ length: 100 }, (_, i) => 260 - i)
    )
    rmSync(path.join(D, 'Lots'), { recursive: true })
  })

  it('takes a deleted folder off every total', async () => {
    put('Trip/video.avi', 2048 * KB)
    put('Trip/Raw/one.raw', 1024 * KB)
    put('Trip/Raw/two.raw', 512 * KB)
    const sizes = new Sizes()
    const trip = path.join(D, 'Trip')
    const before = await sizes.scan(D)
    await sizes.scan(trip)
    const { size, forget } = await sizes.weigh(path.join(trip, 'Raw'))
    expect(size).toBe(1536 * KB)
    rmSync(path.join(trip, 'Raw'), { recursive: true })
    forget()
    const after = (await sizes.open(D, D))!
    expect(after.size).toBe(before.size - 1536 * KB)
    expect([after.files, after.folders]).toEqual([before.files - 2, before.folders - 1])
    for (const root of [D, trip]) {
      const level = (await sizes.open(trip, root))!
      expect(level).toMatchObject({ root, size: 2048 * KB, files: 1, folders: 0 })
      expect(level.items.map((i) => i.name)).toEqual(['video.avi'])
      expect(sizes.report(root)!.types.some((t) => t.ext === 'raw')).toBe(false)
      expect(sizes.report(root)!.biggest.some((b) => b.name === 'one.raw')).toBe(false)
    }
    expect(sizes.covers(path.join(D, 'film.mp4'))).toBe(true)
    expect(sizes.covers(D)).toBe(false)
    expect(sizes.covers(path.dirname(D))).toBe(false)
    rmSync(trip, { recursive: true })
  })

  it('opens nothing outside a scanned drive', async () => {
    const sizes = new Sizes()
    expect(await sizes.open(D)).toBeNull()
    await sizes.scan(path.join(D, 'Games'))
    expect(await sizes.open(path.join(D, 'Notes'))).toBeNull()
  })

  it('does not believe an impossible size on the disk', () => {
    expect(onDisk({ size: 281, blocks: 16379090528843700 })).toBe(281)
    expect(onDisk({ size: 5000, blocks: 16 })).toBe(8192)
    expect(onDisk({ size: 9_000_000, blocks: 0 })).toBe(0)
  })

  it('stops when asked', async () => {
    const sizes = new Sizes()
    const scan = sizes.scan(D)
    sizes.stop()
    await expect(scan).rejects.toThrow()
  })

  it('lumps the small tail of a crowded folder together', async () => {
    for (let i = 0; i < 70; i++) put(`Crowd/f${i}.bin`, (i < 60 ? 32 : 16) * KB)
    const sizes = new Sizes()
    await sizes.scan(D)
    const crowd = await sizes.open(path.join(D, 'Crowd'))
    expect(crowd?.items).toHaveLength(60)
    expect(crowd?.rest).toEqual({ size: 160 * KB, length: 160 * KB, files: 10 })
  })
})

it('knows which bin belongs to a drive, and that a folder has none', () => {
  expect(binOn('/', '/Users/me', false, true)).toBe(path.join('/Users/me', '.Trash'))
  expect(binOn('/Volumes/Stick', '/Users/me', false, true)).toBeNull()
  expect(binOn(path.join(D, 'Films'), 'home', false, false)).toBeNull()
})
