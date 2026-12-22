import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SearchIndex } from './search'

let D = ''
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
afterAll(() => rmSync(D, { recursive: true, force: true }))

describe('search', () => {
  it('finds files by what is inside them, and by name', async () => {
    const index = new SearchIndex(path.join(D, 'data'))
    await index.build([path.join(D, 'files')])
    expect(index.search('invoice toyota').map((h) => h.name)).toEqual(['scan0042.txt'])
    expect(index.search('networking lab')[0].name).toBe('Networking Lab 3.txt')
    expect(index.search('holiday')[0].name).toBe('holiday.jpg')
    expect(index.search('toyota')[0].snippet).toContain('Toyota')
    expect(index.search('nothing like this')).toEqual([])
  })

  it('follows files Tidy moves, and is kept between runs', async () => {
    const data = path.join(D, 'data2')
    const index = new SearchIndex(data)
    await index.build([path.join(D, 'files')])
    const from = path.join(D, 'files', 'scan0042.txt')
    const to = path.join(D, 'files', 'Car', 'scan0042.txt')
    renameSync(from, to)
    index.moved(from, to)
    expect(index.search('toyota')[0].path).toBe(to)
    await index.flush()
    expect(new SearchIndex(data).search('toyota')[0].path).toBe(to)
  })
})
