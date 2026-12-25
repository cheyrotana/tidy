import type { TidyApi } from './types'

type Invokable = Exclude<keyof TidyApi, 'onChange' | 'onNavigate' | 'onSizeProgress'>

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
  leftAlone: 'tidy:left-alone',
  testRule: 'tidy:test-rule',
  pickFolder: 'tidy:pick-folder',
  pickPlaces: 'tidy:pick-places',
  choose: 'tidy:choose',
  makeFolder: 'tidy:make-folder',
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
  binSize: 'tidy:bin-size',
  openBin: 'tidy:open-bin',
  deleteEffects: 'tidy:delete-effects',
  keepReason: 'tidy:keep-reason',
  removeSize: 'tidy:remove-size',
  sizeMenu: 'tidy:size-menu',
  exportSizes: 'tidy:export-sizes',
  scanDrive: 'tidy:scan-drive',
  scanSpace: 'tidy:scan-space',
  stopScan: 'tidy:stop-scan',
  look: 'tidy:look',
  search: 'tidy:search',
  openFile: 'tidy:open-file',
  removeFolders: 'tidy:remove-folders',
  browse: 'tidy:browse',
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
  sizeProgress: 'tidy:size-progress',
  jobProgress: 'tidy:job-progress'
} as const

export type Screen =
  'home' | 'preview' | 'folder' | 'rules' | 'folders' | 'settings' | 'drive' | 'space' | 'search'
