import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { knownCaches } from './caches'
import { inPackage, keepTogether, walkDrive } from './drive'
import { effectsOf } from './effects'
import { findDuplicates, findEmpty, stillEmpty } from './space'
import type { KnownFolders } from './template'

let root: string
beforeEach(() => void (root = mkdtempSync(path.join(os.tmpdir(), 'tidy-mac-'))))
afterEach(() => rmSync(root, { recursive: true, force: true }))
const put = (p: string, text = 'same'): string => {
  const full = path.join(root, p)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, text)
  return full
}

it('never goes inside what Finder shows as one file', async () => {
  const names = ['Note.rtfd', 'Essay.pages', 'Talk.key', 'Film.fcpbundle', 'Song.band', 'A.dSYM']
  for (const n of names) {
    expect(keepTogether(n, ['x'])).toBe('app')
    expect(inPackage.test(`/Users/me/${n}/x`)).toBe(true)
    put(`${n}/clip.mov`)
  }
  put('Holiday/clip.mov')
  const map = await walkDrive(root)
  expect(map.files.map((f) => path.basename(f.folder))).toEqual(['Holiday'])
  expect(map.skipped).toHaveLength(names.length)
  expect(keepTogether('My pages', ['x'])).toBeNull()
})

it('sees a folder with only a Finder note as empty', async () => {
  put('Opened/.DS_Store')
  put('Used/.DS_Store')
  put('Used/letter.pdf')
  expect(findEmpty(await walkDrive(root)).map((p) => path.basename(p))).toEqual(['Opened'])
  expect(await stillEmpty(path.join(root, 'Opened'))).toBe(true)
  expect(await stillEmpty(path.join(root, 'Used'))).toBe(false)
})

it('does not read files that are only in the cloud to compare them', async () => {
  const { files } = (put('a/one.pdf'), put('b/one.pdf'), await walkDrive(root))
  expect(await findDuplicates(() => root, files)).toHaveLength(1)
  expect(
    await findDuplicates(
      () => root,
      files.map((f) => ({ ...f, online: true }))
    )
  ).toEqual([])
})

it('says when deleting reaches other devices', async () => {
  const known = { home: root } as KnownFolders
  const from = async (folder: string): Promise<string[]> =>
    effectsOf(put(`Library/CloudStorage/${folder}/a.pdf`), known, [], {
      records: null,
      running: []
    })
  const say = (name: string): string[] => [`Also deleted from ${name} on your other devices`]
  expect(await from('OneDrive-Personal')).toEqual(say('OneDrive'))
  expect(await from('Box-Box')).toEqual(say('Box'))
  expect(await from('GoogleDrive-me@site.com')).toEqual(say('Google Drive'))
  expect(await from('Dropbox')).toEqual(say('Dropbox'))
})

it('says which app is open, without the records of Windows', async () => {
  const app = path.dirname(put('Apps/Drawing.app/Contents/MacOS/Drawing'))
  const known = { home: root } as KnownFolders
  const running = [path.join(app, 'Drawing'), path.join(app, 'Helper')]
  expect(
    await effectsOf(path.join(root, 'Apps', 'Drawing.app'), known, [], { records: null, running })
  ).toContain('Open right now: Drawing')
})

it('finds the caches of a Mac', async () => {
  put('Library/Caches/Google/Chrome/Default/Cache/x')
  const found = await knownCaches({ local: null, roaming: null, macHome: root, home: root })
  expect(found.map((c) => c.name)).toEqual(
    expect.arrayContaining(['Homebrew cache', 'Chrome cache', 'Xcode build files', 'Gradle cache'])
  )
})
