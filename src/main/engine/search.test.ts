import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promises as fs } from 'original-fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SearchIndex } from './search'

let D = ''
const all: SearchIndex[] = []
const open = (dir: string): SearchIndex => {
  const index = new SearchIndex(dir)
  all.push(index)
  return index
}
beforeAll(() => {
  D = mkdtempSync(path.join(os.tmpdir(), 'tidy-search-'))
  mkdirSync(path.join(D, 'files', 'Car'), { recursive: true })
  writeFileSync(
    path.join(D, 'files', 'scan0042.txt'),
    'INVOICE 2291. Toyota Vios service. Amount due $120.'
  )
  writeFileSync(path.join(D, 'files', 'Networking Lab 3.txt'), 'Configure the router.')
  writeFileSync(path.join(D, 'files', 'holiday.jpg'), 'jpg')
})
afterAll(async () => {
  for (const index of all) {
    index.close()
    await index.flush()
  }
  rmSync(D, { recursive: true, force: true })
})

describe('search', () => {
  it('finds a new file by itself, and forgets one that went', async () => {
    const folder = path.join(D, 'live')
    mkdirSync(path.join(folder, 'inner'), { recursive: true })
    const index = open(path.join(D, 'data-live'))
    await index.build([folder])
    const file = path.join(folder, 'inner', 'letter.txt')
    writeFileSync(file, 'about the lighthouse')
    mkdirSync(path.join(folder, 'node_modules'))
    writeFileSync(path.join(folder, 'node_modules', 'x.txt'), 'lighthouse')
    await vi.waitFor(() => expect(index.search('lighthouse')).toHaveLength(1), 9000)
    rmSync(file)
    await vi.waitFor(() => expect(index.search('lighthouse')).toHaveLength(0), 9000)
    index.close()
    await index.flush()
  }, 20_000)

  it('finds a file the system never told it about, and keeps watching between reads', async () => {
    const folder = path.join(D, 'missed')
    mkdirSync(folder)
    const index = open(path.join(D, 'data-missed'))
    await index.build([folder])
    const inner = index as unknown as { watchers: { close: () => void }[] }
    const [watcher] = inner.watchers
    watcher.close()
    writeFileSync(path.join(folder, 'late.txt'), 'about the windmill')
    await vi.waitFor(() => expect(index.search('windmill')).toHaveLength(1), 5000)
    expect(inner.watchers).toEqual([watcher])
  }, 10_000)

  it('can be saved twice at once', async () => {
    const index = open(path.join(D, 'twice'))
    await Promise.all([index.flush(), index.flush(), index.flush()])
    expect(await fs.readdir(path.join(D, 'twice'))).toEqual(['search.json'])
  })

  it('finds files by what is inside them, and by name', async () => {
    const index = open(path.join(D, 'data'))
    await index.build([path.join(D, 'files')])
    expect(index.search('invoice toyota').map((h) => h.name)).toEqual(['scan0042.txt'])
    expect(index.search('networking lab')[0].name).toBe('Networking Lab 3.txt')
    expect(index.search('holiday')[0].name).toBe('holiday.jpg')
    expect(index.search('toyota')[0].snippet).toContain('Toyota')
    expect(index.search('nothing like this')).toEqual([])
  })

  it('never downloads a file that is only in the cloud, and reads it once it is here', async () => {
    const file = path.join(D, 'online.txt')
    writeFileSync(file, 'blockchain '.repeat(500))
    const index = open(path.join(D, 'data3'))
    const real = await fs.stat(file)
    const stat = vi
      .spyOn(fs, 'stat')
      .mockResolvedValueOnce(Object.assign(Object.create(real), { blocks: 0 }))
    await index.add(file)
    stat.mockRestore()
    expect(index.search('online')).toHaveLength(1)
    expect(index.search('blockchain')).toEqual([])
    await index.add(file)
    expect(index.search('blockchain')).toHaveLength(1)
    await index.flush()
  })

  it('follows files Tidy moves, and is kept between runs', async () => {
    const data = path.join(D, 'data2')
    const index = open(data)
    await index.build([path.join(D, 'files')])
    const from = path.join(D, 'files', 'scan0042.txt')
    const to = path.join(D, 'files', 'Car', 'scan0042.txt')
    renameSync(from, to)
    index.moved(from, to)
    expect(index.search('toyota')[0].path).toBe(to)
    await index.flush()
    expect(open(data).search('toyota')[0].path).toBe(to)
  })
})
