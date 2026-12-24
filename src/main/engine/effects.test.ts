import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { effectsOf } from './effects'
import type { Records } from './records'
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
  effectsOf(at(rel), known(), sorted.map(at), { records: null, running: [] })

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
  it('says when it only looks like an app', async () => {
    const maybe = (n: string): string[] => [`“${n}” looks like an app, it may stop working`]
    expect(await effects('Tools/Player/skins/dark.zip')).toEqual(maybe('Player'))
    expect(await effects('Tools/Player')).toEqual(maybe('Player'))
    expect(await effects('Games/Racer/data/track.bin')).toEqual(maybe('Racer'))
    expect(await effects('Games')).toEqual(['May have apps inside: Racer'])
    expect(await effects('Tools')).toEqual(['May have apps inside: Player'])
  })

  it('names projects, and says when there is no other copy', async () => {
    expect(await effects('Work/site/photos/big.png')).toEqual([
      'The project “site” may stop working'
    ])
    expect(await effects('Work/site')).toEqual([
      'The project “site” is not in Git, this may be the only copy'
    ])
    expect(await effects('Work')).toEqual([
      '1 project inside: site',
      'May have work saved nowhere else: site'
    ])
  })

  describe.runIf(process.platform === 'win32')('with what Windows knows', () => {
    const records = (over: Partial<Records>): Records => ({
      apps: [],
      services: [],
      commands: [],
      variables: [],
      cloud: [],
      ...over
    })
    const player = (): Records =>
      records({
        apps: [
          { name: 'Super Player', root: at('Tools/Player'), exe: at('Tools/Player/player.exe') },
          { name: 'Player', exe: at('Tools/Player/player.exe') }
        ]
      })
    const ask = (rel: string, r: Records, running: string[] = []): Promise<string[]> =>
      effectsOf(at(rel), known(), [], { records: r, running })

    it('uses the real name and is sure', async () => {
      expect(await ask('Tools/Player', player())).toEqual(['Super Player will stop working'])
      expect(await ask('Tools', player())).toEqual(['Super Player will stop working'])
      expect(await ask('Tools/Player/skins/dark.zip', player())).toEqual([
        'Super Player may stop working, this is part of it'
      ])
      expect(await ask('Films/film.mp4', player())).toEqual([])
    })

    it('names an app by its folder when only shortcuts lead to it', async () => {
      const exe = at('Tools/Player/player.exe')
      const r = records({
        apps: [
          { name: 'IDLE', exe },
          { name: 'Player 3', exe }
        ]
      })
      expect(await ask('Tools/Player', r)).toEqual(['Player 3 will stop working'])
    })

    it('knows what is open right now', async () => {
      expect(await ask('Tools', player(), [at('Tools/Player/player.exe')])).toEqual([
        'Super Player will stop working',
        'Open right now: Super Player'
      ])
    })

    it('does not blame a whole drive or the user folder on one app', async () => {
      const wide = records({ apps: [{ name: 'Wide', root: at('me') }] })
      expect(await ask('me/Downloads/film.mp4', wide)).toEqual([])
    })

    it('knows commands and developer folders', async () => {
      const r = records({
        commands: [at('Films')],
        variables: [{ name: 'SDK_HOME', path: at('Work/kit') }]
      })
      expect(await ask('Films', r)).toEqual(['Commands you type stop working: Films'])
      expect(await ask('Work/kit', r)).toEqual(['Developer tools use this: SDK_HOME'])
    })

    it('goes by the real cloud folders, not by a name', async () => {
      const r = records({ cloud: [{ name: 'OneDrive', path: at('Films') }] })
      expect(await ask('Films/film.mp4', r)).toEqual([
        'Also deleted from OneDrive on your other devices'
      ])
      expect(await ask('OneDrive - School/essay.docx', r)).toEqual([])
    })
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
