import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Sizes } from './sizes'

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

  it('opens nothing outside a scanned drive', async () => {
    const sizes = new Sizes()
    expect(await sizes.open(D)).toBeNull()
    await sizes.scan(path.join(D, 'Games'))
    expect(await sizes.open(path.join(D, 'Notes'))).toBeNull()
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
    expect(crowd?.rest).toEqual({ size: 160 * KB, files: 10 })
  })
})
