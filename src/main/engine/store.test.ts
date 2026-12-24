import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ActivityEntry } from '../../shared/types'
import { Store } from './store'
import type { KnownFolders } from './template'

let dir: string
const known = Object.fromEntries(
  ['home', 'downloads', 'desktop', 'documents', 'pictures', 'videos', 'music'].map((n) => [n, n])
) as unknown as KnownFolders
beforeEach(() => void (dir = mkdtempSync(path.join(os.tmpdir(), 'tidy-store-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const sort = (batch: string, n: number): ActivityEntry[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${batch}-${i}`,
    at: 1,
    kind: 'moved',
    from: `a${i}`,
    to: `b${i}`,
    size: 1,
    batch
  }))
const damage = (): void => writeFileSync(path.join(dir, 'settings.json'), '{ broken')

describe('the list of sorted files', () => {
  it('keeps the whole of a very big sort, and drops old sorts whole', async () => {
    const store = new Store(dir, known)
    await store.add(sort('old', 10))
    await store.add(sort('big', 25_000))
    await store.add(sort('small', 5))
    const count = (s: Store, b: string): number =>
      s.entries(Infinity).filter((e) => e.batch === b).length
    for (const s of [store, new Store(dir, known)])
      expect(['old', 'big', 'small'].map((b) => count(s, b))).toEqual([0, 25_000, 5])
    expect(store.entry('old-1')).toBeUndefined()
    expect(store.entry('big-0')).toBeDefined()
  })

  it('knows a later file with the same name is another file', async () => {
    const store = new Store(dir, known)
    store.wentBack(sort('x', 1)[0], 100)
    expect(store.isKept({ path: 'A0', bornMs: 100 })).toBe(true)
    expect(store.isKept({ path: 'a0', bornMs: 200 })).toBe(false)
    await store.flush()
  })

  it('still leaves alone what an older version of Tidy put back', () => {
    writeFileSync(path.join(dir, 'activity.json'), '{"entries":[],"kept":["c:\\\\a.pdf"]}')
    expect(new Store(dir, known).isKept({ path: 'C:\\a.pdf', bornMs: 5 })).toBe(true)
  })
})

describe('a sort that is cut off', () => {
  it('is still in the list, down to the last whole line', async () => {
    const store = new Store(dir, known)
    const [a, b] = sort('x', 2)
    store.log(a)
    store.log(b)
    store.wentBack({ ...a, undoneAt: 5, from: 'back' }, 7)
    await store.flush()
    writeFileSync(path.join(dir, 'activity.journal'), '{"entry":{"id":"cut', { flag: 'a' })
    expect(readdirSync(dir)).not.toContain('activity.json')
    const after = new Store(dir, known)
    expect(after.entries().map((e) => [e.id, e.from, e.undoneAt])).toEqual([
      ['x-1', 'a1', undefined],
      ['x-0', 'back', 5]
    ])
    expect(after.isKept({ path: 'back', bornMs: 7 })).toBe(true)
    await after.saveActivity()
    expect(readdirSync(dir)).toEqual(['activity.json'])
    expect(new Store(dir, known).entries()).toHaveLength(2)
  })
})

describe('damaged files', () => {
  it('brings back the last good settings and keeps the damaged file', async () => {
    const first = new Store(dir, known)
    expect(first.firstRun).toBe(true)
    await first.saveSettings({ ...first.settings, sortTo: 'one' })
    await first.saveSettings({ ...first.settings, sortTo: 'two' })
    damage()
    const second = new Store(dir, known)
    expect(second.firstRun).toBe(false)
    expect(second.settings.sortTo).toBe('one')
    expect(second.trouble).toMatch(/last good copy/)
    const kept = readdirSync(dir).find((n) => n.startsWith('settings.damaged-'))!
    expect(readFileSync(path.join(dir, kept), 'utf8')).toBe('{ broken')
    const third = new Store(dir, known)
    expect([third.trouble, third.settings.sortTo]).toEqual([null, 'one'])
  })

  it('does not ask to be set up again without a good copy', () => {
    damage()
    expect(new Store(dir, known).firstRun).toBe(false)
    expect(new Store(dir, known)).toMatchObject({ firstRun: false, trouble: null })
  })
})
