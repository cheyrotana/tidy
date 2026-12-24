import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { whyKeep } from './removable'

const win = process.platform === 'win32'
const home = win ? 'C:\\Users\\me' : '/Users/me'
const at = (n: string): string => path.join(home, n)
const known = {
  home,
  downloads: win ? 'D:\\Stuff\\Download' : at('Downloads'),
  desktop: at('Desktop'),
  documents: at('Documents'),
  pictures: at('Pictures'),
  videos: at('Videos'),
  music: at('Music')
}
const own = [at('TidyApp')]
const kept = (p: string): boolean => whyKeep(p, known, own) !== null

describe('what may go to the bin', () => {
  it.runIf(win)('keeps Windows, programs, user folders and anything that holds them', () => {
    for (const p of [
      'C:\\',
      'D:\\',
      'C:\\Windows',
      'C:\\Windows\\System32\\x.dll',
      'C:\\Windows.old',
      'C:\\$Recycle.Bin',
      'D:\\$RECYCLE.BIN\\x',
      'D:\\System Volume Information',
      'C:\\pagefile.sys',
      'C:\\Program Files\\App',
      'D:\\Program Files (x86)\\App',
      'C:\\Users',
      'C:\\Users\\someone',
      'C:\\Users\\me\\NTUSER.DAT',
      'C:\\Users\\me\\AppData\\Roaming\\App',
      'C:\\Users\\me\\Documents',
      'D:\\Stuff',
      'D:\\Stuff\\Download',
      'C:\\Users\\me\\Desktop\\..\\..\\..\\Windows'
    ])
      expect(kept(p), p).toBe(true)
  })

  it.skipIf(win)('keeps Mac system, app and user folders', () => {
    for (const p of [
      '/',
      '/System/x',
      '/Applications/App.app',
      '/Users',
      '/Users/someone',
      '/Users/someone/Movies/film.mov',
      '/Users/me/Library/Mail',
      '/Users/me/Library/Mobile Documents/com~apple~CloudDocs',
      '/Users/me/.Trash/old.zip',
      '/Users/me/Pictures/Photos Library.photoslibrary',
      '/Users/me/Pictures/Photos Library.photoslibrary/originals/a.heic',
      '/Users/me/Tools/App.app/Contents/x',
      '/Volumes/USB',
      '/Volumes/USB/.Spotlight-V100',
      '/Volumes/Other Mac/Users/me'
    ])
      expect(kept(p), p).toBe(true)
    for (const p of [
      '/Users/me/Movies/film.mov',
      '/Users/Shared/old game',
      '/Users/me/Tools/App.app',
      '/Users/me/Library/Mobile Documents/com~apple~CloudDocs/old.zip',
      '/Volumes/USB/Games/Old game'
    ])
      expect(kept(p), p).toBe(false)
  })

  it('keeps the main folders and Tidy itself, but not what the user put in them', () => {
    expect(kept(home)).toBe(true)
    expect(kept(known.downloads)).toBe(true)
    expect(kept(at('TidyApp'))).toBe(true)
    expect(kept(path.join(at('TidyApp'), 'settings.json'))).toBe(true)
    expect(kept(path.join(known.downloads, 'old.zip'))).toBe(false)
    expect(kept(at('Documents Old'))).toBe(false)
    if (win) expect(kept('D:\\Games\\Old game')).toBe(false)
  })
})
