import type { TidyApi } from './types'

type Invokable = Exclude<
  keyof TidyApi,
  | 'onChange'
  | 'onNavigate'
  | 'onDriveProgress'
  | 'onSizeProgress'
  | 'onPreviewProgress'
  | 'onSortProgress'
>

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
  driveSpace: 'tidy:drive-space',
  scanSizes: 'tidy:scan-sizes',
  stopSizes: 'tidy:stop-sizes',
  openSize: 'tidy:open-size',
  fullAccess: 'tidy:full-access',
  allowAll: 'tidy:allow-all',
  sizeReport: 'tidy:size-report',
  suggestSizes: 'tidy:suggest-sizes',
  removeSuggested: 'tidy:remove-suggested',
  deleteEffects: 'tidy:delete-effects',
  keepReason: 'tidy:keep-reason',
  removeSize: 'tidy:remove-size',
  sizeMenu: 'tidy:size-menu',
  exportSizes: 'tidy:export-sizes',
  scanDrive: 'tidy:scan-drive',
  scanSpace: 'tidy:scan-space',
  search: 'tidy:search',
  openFile: 'tidy:open-file',
  removeFolders: 'tidy:remove-folders',
  showInFolder: 'tidy:show-in-folder',
  knownFolders: 'tidy:known-folders',
  version: 'tidy:version',
  applyUpdate: 'tidy:apply-update',
  usualFolders: 'tidy:usual-folders',
  countKinds: 'tidy:count-kinds',
  setupDone: 'tidy:setup-done'
}

/** Main -> window events. */
export const EVENTS = {
  changed: 'tidy:changed',
  navigate: 'tidy:navigate',
  driveProgress: 'tidy:drive-progress',
  sizeProgress: 'tidy:size-progress',
  previewProgress: 'tidy:preview-progress',
  sortProgress: 'tidy:sort-progress'
} as const

export type Screen =
  'home' | 'preview' | 'folder' | 'rules' | 'folders' | 'settings' | 'drive' | 'space' | 'search'
