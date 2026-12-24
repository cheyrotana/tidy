import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { effectsOf } from './effects'
import type { KnownFolders } from './template'

let D: string
const at = (rel: string): string => path.join(D, ...rel.split('/'))
const put = (rel: string): void => {
  mkdirSync(path.dirname(at(rel)), { recursive: true })
  writeFileSync(at(rel), rel)
}
const known = (): KnownFolders => ({
  home: at('me'),
  downloads: at('me/Downloads'),
  desktop: at('me/Desktop'),
  documents: at('me/Documents'),
  pictures: at('me/Pictures'),
  videos: at('me/Videos'),
  music: at('me/Music')
})
const effects = async (rel: string, sorted: string[] = []): Promise<string[]> =>
  effectsOf(at(rel), known(), sorted.map(at))

beforeAll(() => {
  const base = process.platform === 'win32' ? path.parse(process.cwd()).root : tmpdir()
  D = realpathSync.native(mkdtempSync(path.join(base, 'tidy-eff-')))
  put('Tools/Player/player.exe')
  put('Tools/Player/core.dll')
  put('Tools/Player/skins/dark.zip')
  put('Games/Racer/racer.exe')
  put('Games/Racer/data/track.bin')
  put('Work/site/package.json')
  put('Work/site/photos/big.png')
  put('Work/notes.txt')
  put('OneDrive - School/essay.docx')
  put('Films/film.mp4')
  put('me/.vscode/settings.json')
  put('me/.ssh/id_ed25519')
  put('me/.gitconfig')
  put('me/Downloads/film.mp4')
  put('me/Code/app/package.json')
})
afterAll(() => rmSync(D, { recursive: true, force: true }))

describe('what deleting something would affect', () => {
  it('names the app, game or project a file belongs to', async () => {
    expect(await effects('Tools/Player/skins/dark.zip')).toEqual(['“Player” may stop working'])
    expect(await effects('Games/Racer/data/track.bin')).toEqual(['“Racer” may stop working'])
    expect(await effects('Games/Racer')).toEqual(['“Racer” will stop working'])
    expect(await effects('Tools/Player')).toEqual(['“Player” will stop working'])
    expect(await effects('Work/site/photos/big.png')).toEqual([
      'The project “site” may stop working'
    ])
    expect(await effects('Work/site')).toEqual(['The project “site” will be gone'])
  })

  it('names what is inside a folder', async () => {
    expect(await effects('Tools')).toEqual(['Has apps or projects inside: Player'])
    expect(await effects('Games')).toEqual(['Has apps or projects inside: Racer'])
    expect(await effects('Work')).toEqual(['Has apps or projects inside: site'])
  })

  it('knows cloud folders and the folders Tidy sorts into', async () => {
    expect(await effects('OneDrive - School/essay.docx')).toEqual([
      'Also deleted from OneDrive on your other devices'
    ])
    expect(await effects('Films', ['Films/2026'])).toEqual(['Tidy sorts files here'])
  })

  it('warns about hidden folders that hold keys and settings', async () => {
    for (const rel of ['me/.ssh', 'me/.ssh/id_ed25519'])
      expect(await effects(rel)).toEqual(['“.ssh” may hold an app’s settings, keys or sign-ins'])
    expect(await effects('me/.gitconfig')).toEqual([
      '“.gitconfig” may hold an app’s settings, keys or sign-ins'
    ])
  })

  it('says nothing about ordinary files', async () => {
    expect(await effects('Films/film.mp4')).toEqual([])
    expect(await effects('Films')).toEqual([])
    expect(await effects('me/Downloads/film.mp4')).toEqual([])
    expect(await effects('me/Code/app/package.json')).toEqual([
      'The project “app” may stop working'
    ])
    expect(await effects('Work/notes.txt')).toEqual([])
  })
})
