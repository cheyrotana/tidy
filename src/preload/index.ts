import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, EVENTS } from '../shared/ipc'
import type { TidyApi } from '../shared/types'

const listen =
  (channel: string) =>
  <T extends unknown[]>(listener: (...args: T) => void): (() => void) => {
    const handler = (_: unknown, ...args: unknown[]): void => listener(...(args as T))
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }

let jobs = 0
/** Progress goes only to the call that started the work. */
const tracked = <P, R>(
  channel: string,
  onProgress: ((p: P) => void) | undefined,
  ...args: unknown[]
): Promise<R> => {
  const job = `${Date.now()}-${++jobs}`
  const off = listen(EVENTS.jobProgress)((id: string, p: P) => {
    if (id === job) onProgress?.(p)
  })
  return ipcRenderer.invoke(channel, job, ...args).finally(off)
}

// The only things the window can ask the main process to do.
const api: TidyApi = {
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (settings) => ipcRenderer.invoke(CHANNELS.saveSettings, settings),
  status: () => ipcRenderer.invoke(CHANNELS.status),
  activity: (limit) => ipcRenderer.invoke(CHANNELS.activity, limit),
  undo: (id) => ipcRenderer.invoke(CHANNELS.undo, id),
  undoBatch: (batch, onProgress) => tracked(CHANNELS.undoBatch, onProgress, batch),
  undoAll: (onProgress) => tracked(CHANNELS.undoAll, onProgress),
  refile: (id, folder) => ipcRenderer.invoke(CHANNELS.refile, id, folder),
  preview: (folder, into, onProgress) => tracked(CHANNELS.preview, onProgress, folder, into),
  apply: (plans, onProgress) => tracked(CHANNELS.apply, onProgress, plans),
  inbox: () => ipcRenderer.invoke(CHANNELS.inbox),
  shelves: () => ipcRenderer.invoke(CHANNELS.shelves),
  dismissInbox: (paths) => ipcRenderer.invoke(CHANNELS.dismissInbox, paths),
  leftAlone: () => ipcRenderer.invoke(CHANNELS.leftAlone),
  testRule: (name, folder, sizeMB, ageDays, rules) =>
    ipcRenderer.invoke(CHANNELS.testRule, name, folder, sizeMB, ageDays, rules),
  drives: () => ipcRenderer.invoke(CHANNELS.drives),
  pickFolder: () => ipcRenderer.invoke(CHANNELS.pickFolder),
  pickPlaces: () => ipcRenderer.invoke(CHANNELS.pickPlaces),
  choose: (folder) => ipcRenderer.invoke(CHANNELS.choose, folder),
  makeFolder: (parent, name) => ipcRenderer.invoke(CHANNELS.makeFolder, parent, name),
  fullAccess: () => ipcRenderer.invoke(CHANNELS.fullAccess),
  allowAll: () => ipcRenderer.invoke(CHANNELS.allowAll),
  driveSpace: () => ipcRenderer.invoke(CHANNELS.driveSpace),
  scanSizes: (root) => ipcRenderer.invoke(CHANNELS.scanSizes, root),
  stopSizes: () => ipcRenderer.invoke(CHANNELS.stopSizes),
  openSize: (folder, root) => ipcRenderer.invoke(CHANNELS.openSize, folder, root),
  deleteEffects: (path) => ipcRenderer.invoke(CHANNELS.deleteEffects, path),
  keepReason: (path) => ipcRenderer.invoke(CHANNELS.keepReason, path),
  removeSize: (path) => ipcRenderer.invoke(CHANNELS.removeSize, path),
  suggestSizes: (root) => ipcRenderer.invoke(CHANNELS.suggestSizes, root),
  removeSuggested: (root, paths) => ipcRenderer.invoke(CHANNELS.removeSuggested, root, paths),
  binSize: (root) => ipcRenderer.invoke(CHANNELS.binSize, root),
  openBin: () => ipcRenderer.invoke(CHANNELS.openBin),
  sizeMenu: (path) => ipcRenderer.invoke(CHANNELS.sizeMenu, path),
  exportSizes: (name, csv) => ipcRenderer.invoke(CHANNELS.exportSizes, name, csv),
  sizeReport: (root) => ipcRenderer.invoke(CHANNELS.sizeReport, root),
  scanDrive: (root, onProgress) => tracked(CHANNELS.scanDrive, onProgress, root),
  scanSpace: (root, onProgress) => tracked(CHANNELS.scanSpace, onProgress, root),
  stopScan: (which) => ipcRenderer.invoke(CHANNELS.stopScan, which),
  look: (path) => ipcRenderer.invoke(CHANNELS.look, path),
  search: (query) => ipcRenderer.invoke(CHANNELS.search, query),
  openFile: (path) => ipcRenderer.invoke(CHANNELS.openFile, path),
  removeFolders: (paths) => ipcRenderer.invoke(CHANNELS.removeFolders, paths),
  browse: (path) => ipcRenderer.invoke(CHANNELS.browse, path),
  showInFolder: (path) => ipcRenderer.invoke(CHANNELS.showInFolder, path),
  knownFolders: () => ipcRenderer.invoke(CHANNELS.knownFolders),
  version: () => ipcRenderer.invoke(CHANNELS.version),
  applyUpdate: () => ipcRenderer.invoke(CHANNELS.applyUpdate),
  usualFolders: () => ipcRenderer.invoke(CHANNELS.usualFolders),
  countKinds: (folder) => ipcRenderer.invoke(CHANNELS.countKinds, folder),
  setupDone: () => ipcRenderer.invoke(CHANNELS.setupDone),
  onChange: listen(EVENTS.changed),
  onNavigate: listen(EVENTS.navigate),
  onSizeProgress: listen(EVENTS.sizeProgress)
}

contextBridge.exposeInMainWorld('api', api)
