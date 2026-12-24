import { app, net, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { Update } from '../shared/types'
import { isMac } from './engine/platform'
import { macDownload, type Release } from './engine/release'

const LATEST = 'https://api.github.com/repos/cheyrotana/tidy/releases/latest'
const FIRST_CHECK = 20_000
const EVERY = 6 * 60 * 60 * 1000

let next: Update | null = null
let download = ''

export const nextUpdate = (): Update | null => next

export function watchForUpdates(changed: () => void): void {
  if (!app.isPackaged || (!isMac && process.platform !== 'win32')) return
  const found = (update: Update): void => {
    next = update
    changed()
  }
  autoUpdater.logger = null
  autoUpdater.on('error', (e) => console.error('Update failed', e))
  autoUpdater.on('update-downloaded', ({ version }) => found({ version, how: 'restart' }))

  // macOS only lets an app replace itself when it is signed with an Apple Developer ID.
  const checkMac = async (): Promise<void> => {
    const reply = await net.fetch(LATEST)
    if (!reply.ok) return
    const arm = process.arch === 'arm64' || app.runningUnderARM64Translation
    const release = (await reply.json()) as Release
    const hit = macDownload(release, app.getVersion(), arm ? 'arm64' : 'x64')
    if (!hit) return
    download = hit.url
    found({ version: hit.version, how: 'download' })
  }
  const check = (): void => {
    const checking = isMac ? checkMac() : autoUpdater.checkForUpdates()
    checking.catch((e) => console.error('Could not look for an update', e))
  }
  setTimeout(check, FIRST_CHECK)
  setInterval(check, EVERY)
}

export async function applyUpdate(): Promise<void> {
  if (next?.how === 'download') await shell.openExternal(download)
  if (next?.how === 'restart') autoUpdater.quitAndInstall(false)
}
