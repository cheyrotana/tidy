import { DEFAULT_TYPES } from './content'
import type { Rule, Settings } from '../../shared/types'
import { BIN } from './platform'
import type { KnownFolders } from './template'

/**
 * First-run setup. Kept close to what most people want and easy to undo: files mostly stay
 * inside the folder they arrived in ("Downloads/PDFs"), screenshots go to Pictures, and
 * anything that deletes is switched off until the user turns it on.
 */
export function defaultRules(): Rule[] {
  const rule = (
    id: string,
    name: string,
    enabled: boolean,
    r: Pick<Rule, 'when' | 'action'>
  ): Rule => ({
    id,
    name,
    enabled,
    ...r
  })
  return [
    rule('screenshots', 'Screenshots to Pictures, by month', true, {
      when: { categories: ['screenshots'] },
      action: { type: 'move', to: '{pictures}/Screenshots/{yyyy}-{mm}' }
    }),
    rule('old-installers', `Installers older than 30 days to the ${BIN}`, false, {
      when: { categories: ['installers'], olderThanDays: 30 },
      action: { type: 'trash' }
    }),
    rule('installers', 'Installers into one folder', true, {
      when: { categories: ['installers'] },
      action: { type: 'move', to: '{source}/Installers' }
    }),
    rule('archives', 'Zips and archives', true, {
      when: { categories: ['archives'] },
      action: { type: 'move', to: '{source}/Archives' }
    }),
    rule('sort-rest', 'Everything else by kind (PDFs, Images, Slides…)', true, {
      when: {
        categories: [
          'images',
          'pdfs',
          'documents',
          'slides',
          'spreadsheets',
          'ebooks',
          'videos',
          'audio',
          'code',
          'fonts',
          'design'
        ]
      },
      action: { type: 'move', to: '{source}/{category}' }
    })
  ]
}

export function defaultSettings(known: KnownFolders): Settings {
  return {
    folders: [
      { path: known.downloads, enabled: true },
      { path: known.desktop, enabled: false }
    ],
    rules: defaultRules(),
    autoSort: false,
    sortTo: '',
    mode: 'auto',
    settleSeconds: 3,
    duplicates: 'trash',
    skipShortcuts: true,
    notify: true,
    runAtLogin: false,
    paused: false,
    watchAppFolders: true,
    betterNames: true,
    readScans: true,
    learned: [],
    contentSort: true,
    topics: [],
    types: DEFAULT_TYPES,
    contentFolder: '{documents}'
  }
}

/** Fills in anything missing from an older or hand-edited settings file. */
export function withDefaults(saved: Partial<Settings> | null, known: KnownFolders): Settings {
  const base = defaultSettings(known)
  if (!saved || typeof saved !== 'object') return base
  return {
    ...base,
    ...saved,
    autoSort: saved.autoSort === true,
    folders: Array.isArray(saved.folders) ? saved.folders : base.folders,
    rules: Array.isArray(saved.rules) ? saved.rules : base.rules,
    topics: Array.isArray(saved.topics) ? saved.topics : base.topics,
    learned: Array.isArray(saved.learned) ? saved.learned : base.learned,
    types: Array.isArray(saved.types) ? saved.types : base.types,
    settleSeconds: Math.min(120, Math.max(1, Number(saved.settleSeconds) || base.settleSeconds))
  }
}
