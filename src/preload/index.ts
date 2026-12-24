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

// The only things the window can ask the main process to do.
const api: TidyApi = {
  getSettings: () => ipcRenderer.invoke(CHANNELS.getSettings),
  saveSettings: (settings) => ipcRenderer.invoke(CHANNELS.saveSettings, settings),
  status: () => ipcRenderer.invoke(CHANNELS.status),
  activity: (limit) => ipcRenderer.invoke(CHANNELS.activity, limit),
  undo: (id) => ipcRenderer.invoke(CHANNELS.undo, id),
  undoBatch: (batch) => ipcRenderer.invoke(CHANNELS.undoBatch, batch),
  undoAll: () => ipcRenderer.invoke(CHANNELS.undoAll),
  refile: (id, folder) => ipcRenderer.invoke(CHANNELS.refile, id, folder),
  preview: (folder, into) => ipcRenderer.invoke(CHANNELS.preview, folder, into),
  apply: (plans) => ipcRenderer.invoke(CHANNELS.apply, plans),
  inbox: () => ipcRenderer.invoke(CHANNELS.inbox),
  shelves: () => ipcRenderer.invoke(CHANNELS.shelves),
  dismissInbox: (paths) => ipcRenderer.invoke(CHANNELS.dismissInbox, paths),
  testRule: (name, folder, sizeMB, ageDays, rules) =>
    ipcRenderer.invoke(CHANNELS.testRule, name, folder, sizeMB, ageDays, rules),
  drives: () => ipcRenderer.invoke(CHANNELS.drives),
  pickFolder: () => ipcRenderer.invoke(CHANNELS.pickFolder),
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
  sizeMenu: (path) => ipcRenderer.invoke(CHANNELS.sizeMenu, path),
  exportSizes: (name, csv) => ipcRenderer.invoke(CHANNELS.exportSizes, name, csv),
  sizeReport: (root) => ipcRenderer.invoke(CHANNELS.sizeReport, root),
  scanDrive: (root) => ipcRenderer.invoke(CHANNELS.scanDrive, root),
  scanSpace: (root) => ipcRenderer.invoke(CHANNELS.scanSpace, root),
  search: (query) => ipcRenderer.invoke(CHANNELS.search, query),
  openFile: (path) => ipcRenderer.invoke(CHANNELS.openFile, path),
  removeFolders: (paths) => ipcRenderer.invoke(CHANNELS.removeFolders, paths),
  showInFolder: (path) => ipcRenderer.invoke(CHANNELS.showInFolder, path),
  knownFolders: () => ipcRenderer.invoke(CHANNELS.knownFolders),
  version: () => ipcRenderer.invoke(CHANNELS.version),
  applyUpdate: () => ipcRenderer.invoke(CHANNELS.applyUpdate),
  usualFolders: () => ipcRenderer.invoke(CHANNELS.usualFolders),
  countKinds: (folder) => ipcRenderer.invoke(CHANNELS.countKinds, folder),
  setupDone: () => ipcRenderer.invoke(CHANNELS.setupDone),
  onChange: listen(EVENTS.changed),
  onNavigate: listen(EVENTS.navigate),
  onDriveProgress: listen(EVENTS.driveProgress),
  onSizeProgress: listen(EVENTS.sizeProgress),
  onPreviewProgress: listen(EVENTS.previewProgress),
  onSortProgress: listen(EVENTS.sortProgress)
}

contextBridge.exposeInMainWorld('api', api)
