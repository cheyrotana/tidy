import type { TidyApi } from './types'

type Invokable = Exclude<keyof TidyApi, 'onChange' | 'onNavigate' | 'onDriveProgress'>

export const CHANNELS: Record<Invokable, string> = {
  getSettings: 'tidy:get-settings',
  saveSettings: 'tidy:save-settings',
  status: 'tidy:status',
  activity: 'tidy:activity',
  undo: 'tidy:undo',
  undoBatch: 'tidy:undo-batch',
  undoAll: 'tidy:undo-all',
  refile: 'tidy:refile',
  preview: 'tidy:preview',
  apply: 'tidy:apply',
  inbox: 'tidy:inbox',
  shelves: 'tidy:shelves',
  dismissInbox: 'tidy:dismiss-inbox',
  testRule: 'tidy:test-rule',
  pickFolder: 'tidy:pick-folder',
  drives: 'tidy:drives',
  scanDrive: 'tidy:scan-drive',
  scanSpace: 'tidy:scan-space',
  search: 'tidy:search',
  openFile: 'tidy:open-file',
  removeFolders: 'tidy:remove-folders',
  showInFolder: 'tidy:show-in-folder',
  knownFolders: 'tidy:known-folders',
  setupDone: 'tidy:setup-done'
}

/** Main -> window events. */
export const EVENTS = {
  changed: 'tidy:changed',
  navigate: 'tidy:navigate',
  driveProgress: 'tidy:drive-progress'
} as const

export type Screen =
  | 'home'
  | 'preview'
  | 'folder'
  | 'inbox'
  | 'rules'
  | 'folders'
  | 'settings'
  | 'drive'
  | 'space'
  | 'search'
