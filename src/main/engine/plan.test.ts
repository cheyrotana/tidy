import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Rule, Settings } from '../../shared/types'
import { categoryOf, splitName } from '../../shared/classify'
import { defaultRules } from './defaults'
import { fileInfo, planFile } from './plan'
import {
  cleanName,
  destinationFolder,
  renamed,
  safeSegment,
  unknownTokens,
  type KnownFolders
} from './template'

const home = path.resolve('/Users/me')
const known: KnownFolders = {
  home,
  downloads: path.join(home, 'Downloads'),
  desktop: path.join(home, 'Desktop'),
  documents: path.join(home, 'Documents'),
  pictures: path.join(home, 'Pictures'),
  videos: path.join(home, 'Videos'),
  music: path.join(home, 'Music')
}
const NOW = new Date(2026, 11, 22, 10, 0).getTime()
const DAY = 86_400_000

const file = (name: string, extra: { size?: number; ageDays?: number; folder?: string } = {}) => {
  const folder = extra.folder ?? known.downloads
  return fileInfo(
    path.join(folder, name),
    folder,
    extra.size ?? 1000,
    NOW - (extra.ageDays ?? 0) * DAY
  )
}

const settings = (rules: Rule[] = defaultRules()): Pick<Settings, 'rules' | 'skipShortcuts'> => ({
  rules,
  skipShortcuts: true
})

describe('classify', () => {
  it('splits names and keeps double extensions together', () => {
    expect(splitName('report.final.PDF')).toEqual({
      base: 'report.final',
      ext: 'pdf',
      suffix: '.PDF'
    })
    expect(splitName('logs.tar.gz')).toEqual({ base: 'logs', ext: 'gz', suffix: '.tar.gz' })
    expect(splitName('.env')).toEqual({ base: '.env', ext: '', suffix: '' })
    expect(splitName('README')).toEqual({ base: 'README', ext: '', suffix: '' })
  })

  it('knows screenshots from other images', () => {
    expect(categoryOf('Screenshot 2026-12-22 104512.png', 'png')).toBe('screenshots')
    expect(categoryOf('Screenshot_20261222-104512_Chrome.jpg', 'jpg')).toBe('screenshots')
    expect(categoryOf('holiday.png', 'png')).toBe('images')
    expect(categoryOf('setup.exe', 'exe')).toBe('installers')
    expect(categoryOf('app-release.apk', 'apk')).toBe('installers')
    expect(categoryOf('index.ts', 'ts')).toBe('code')
    expect(categoryOf('mystery.xyz', 'xyz')).toBe('other')
  })
})

describe('templates', () => {
  const ctx = {
    known,
    source: known.downloads,
    base: 'Lecture_05 (1)',
    ext: 'pdf',
    category: 'pdfs' as const,
    date: new Date(2026, 2, 7)
  }

  it('fills folder and date tokens', () => {
    expect(destinationFolder('{documents}/Uni/{yyyy}-{mm}', ctx)).toBe(
      path.join(known.documents, 'Uni', '2026-03')
    )
    expect(destinationFolder('{source}/{category}', ctx)).toBe(path.join(known.downloads, 'PDFs'))
  })

  it('puts relative templates inside the source folder', () => {
    expect(destinationFolder('Sorted/{ext}', ctx)).toBe(path.join(known.downloads, 'Sorted', 'pdf'))
  })

  it('cannot climb out with .. or inject separators through names', () => {
    expect(destinationFolder('{source}/../../{name}', ctx)).toBe(
      path.join(known.downloads, 'Lecture_05 (1)')
    )
    expect(destinationFolder('{source}/{name}', { ...ctx, base: 'a/b\\c' })).toBe(
      path.join(known.downloads, 'a-b-c')
    )
  })

  it('renames but always keeps the extension', () => {
    expect(renamed('{date} {clean}', ctx, '.pdf')).toBe('2026-03-07 Lecture 05.pdf')
    expect(renamed('', ctx, '.pdf')).toBe('Lecture_05 (1).pdf')
    expect(renamed('{name}', { ...ctx, base: 'logs' }, '.tar.gz')).toBe('logs.tar.gz')
  })

  it('cleans copy markers from names', () => {
    expect(cleanName('IMG_2041 (1)')).toBe('IMG 2041')
    expect(cleanName('notes - Copy (2)')).toBe('notes')
    expect(cleanName('Copy of budget')).toBe('budget')
    expect(cleanName('(1)')).toBe('(1)')
  })

  it('makes unsafe names safe', () => {
    expect(safeSegment('a:b?c*')).toBe('a-b-c-')
    expect(safeSegment('CON')).toBe('CON_')
    expect(safeSegment('trailing. ')).toBe('trailing')
  })

  it('lists unknown tokens', () => {
    expect(unknownTokens('{downloads}/{year}/{category}/{foo}')).toEqual(['year', 'foo'])
  })
})

describe('planFile', () => {
  it('sorts by kind into the source folder with the default rules', () => {
    const plan = planFile(file('slides.pptx'), settings(), known, NOW)
    expect(plan).toMatchObject({
      kind: 'move',
      to: path.join(known.downloads, 'Slides', 'slides.pptx')
    })
  })

  it('sends screenshots to Pictures by month', () => {
    const plan = planFile(file('Screenshot 2026-12-22 104512.png'), settings(), known, NOW)
    expect(plan).toMatchObject({
      kind: 'move',
      to: path.join(known.pictures, 'Screenshots', '2026-12', 'Screenshot 2026-12-22 104512.png')
    })
  })

  it('never touches partial downloads, hidden, system, lock files or shortcuts', () => {
    for (const name of [
      'movie.mp4.crdownload',
      'big.zip.part',
      '.hidden.pdf',
      'desktop.ini',
      '~$report.docx',
      'Chrome.lnk'
    ]) {
      expect(planFile(file(name), settings(), known, NOW).kind, name).toBe('none')
    }
  })

  it('leaves unknown kinds alone by default', () => {
    expect(planFile(file('data.xyz'), settings(), known, NOW)).toMatchObject({
      kind: 'none',
      reason: 'No rule matches'
    })
  })

  it('uses the first enabled rule that matches', () => {
    const rules: Rule[] = [
      { id: 'off', name: 'off', enabled: false, when: {}, action: { type: 'trash' } },
      {
        id: 'uni',
        name: 'Uni',
        enabled: true,
        when: { nameContains: ['lecture', 'assignment'] },
        action: { type: 'move', to: '{documents}/Uni' }
      },
      {
        id: 'all',
        name: 'all',
        enabled: true,
        when: {},
        action: { type: 'move', to: '{source}/{category}' }
      }
    ]
    expect(planFile(file('Lecture 5.pdf'), settings(rules), known, NOW)).toMatchObject({
      kind: 'move',
      ruleId: 'uni'
    })
    expect(planFile(file('cat.png'), settings(rules), known, NOW)).toMatchObject({
      kind: 'move',
      ruleId: 'all'
    })
  })

  it('checks size, age, extension, pattern and folder conditions', () => {
    const rule = (when: Rule['when']): Rule[] => [
      { id: 'r', name: 'r', enabled: true, when, action: { type: 'trash' } }
    ]
    const kind = (
      when: Rule['when'],
      f = file('a.zip', { size: 600 * 1024 * 1024, ageDays: 40 })
    ) => planFile(f, settings(rule(when)), known, NOW).kind

    expect(kind({ minSizeMB: 500 })).toBe('trash')
    expect(kind({ maxSizeMB: 500 })).toBe('none')
    expect(kind({ olderThanDays: 30 })).toBe('trash')
    expect(kind({ olderThanDays: 60 })).toBe('none')
    expect(kind({ extensions: ['.ZIP'] })).toBe('trash')
    expect(kind({ extensions: ['rar'] })).toBe('none')
    expect(kind({ namePattern: '^a\\.' })).toBe('trash')
    expect(kind({ namePattern: '([' })).toBe('none') // a broken pattern matches nothing
    expect(kind({ fromFolder: known.desktop })).toBe('none')
    expect(kind({ fromFolder: known.downloads.toUpperCase() })).toBe('trash')
  })

  it('does nothing when the file is already where the rule puts it', () => {
    const f = file('a.pdf', { folder: path.join(known.downloads, 'PDFs') })
    const rules: Rule[] = [
      { id: 'r', name: 'r', enabled: true, when: {}, action: { type: 'move', to: '{source}' } }
    ]
    expect(planFile(f, settings(rules), known, NOW)).toMatchObject({
      kind: 'none',
      reason: 'Already in place'
    })
  })
})
