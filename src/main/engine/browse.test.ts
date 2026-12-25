import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { browse, makeFolder } from './browse'

let D = ''

beforeAll(() => {
  D = mkdtempSync(path.join(os.tmpdir(), 'tidy-browse-'))
  mkdirSync(path.join(D, 'Zoo'))
  for (const name of ['Lecture 10.pdf', 'Lecture 2.pdf', 'desktop.ini'])
    writeFileSync(path.join(D, name), 'x')
})
afterAll(() => rmSync(D, { recursive: true, force: true }))

describe('browse', () => {
  it('lists folders first, then files in number order, without system files', async () => {
    const level = await browse(D)
    expect(level.items.map((i) => i.name)).toEqual(['Zoo', 'Lecture 2.pdf', 'Lecture 10.pdf'])
    expect(level.at).toBeNull()
    expect(level.trail.at(-1)).toBe(D)
    expect(level.trail[0]).toBe(path.parse(D).root)
  })

  it('shows a file in its folder', async () => {
    const file = path.join(D, 'Lecture 2.pdf')
    const level = await browse(file)
    expect(level.folder).toBe(D)
    expect(level.at).toBe(file)
  })

  it('opens the nearest folder left when the file and its folder are gone', async () => {
    const level = await browse(path.join(D, 'Zoo', 'gone', 'lost.pdf'))
    expect(level.folder).toBe(path.join(D, 'Zoo'))
    expect(level.at).toBeNull()
    expect(level.items).toEqual([])
  })

  it('makes a folder only inside the one that is open', async () => {
    expect(await makeFolder(path.join(D, 'Zoo'), ' New ')).toBe(path.join(D, 'Zoo', 'New'))
    await expect(makeFolder(path.join(D, 'Zoo'), 'new')).rejects.toThrow('already used')
    for (const name of ['', '..', '../out', 'a/b', 'C:'])
      await expect(makeFolder(D, name), name).rejects.toThrow('cannot be used')
  })
})
