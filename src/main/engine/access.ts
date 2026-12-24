import { promises as fs } from 'original-fs'
import path from 'node:path'
import { isMac } from './platform'

/** Whether Tidy may open every folder. On a Mac only Full Disk Access gives that. */
export async function fullAccess(home: string): Promise<boolean> {
  if (!isMac) return true
  // Only readable with that permission, and trying it never makes macOS ask the user.
  const guarded = path.join(home, 'Library/Application Support/com.apple.TCC/TCC.db')
  try {
    await (await fs.open(guarded, 'r')).close()
    return true
  } catch {
    return false
  }
}

const ASKS = [
  'desktop',
  'documents',
  'downloads',
  'music/music',
  'music/itunes',
  'movies/tv',
  'library/mobile documents',
  'library/cloudstorage',
  'library/containers',
  'library/group containers',
  'library/calendars',
  'library/reminders',
  'library/photos',
  'library/application support/addressbook',
  'library/application support/callhistorydb',
  'library/application support/fileprovider',
  'library/application support/mobilesync'
]

/** Folders macOS asks about one by one: opening them all would ask a dozen questions. */
export function asksFirst(folder: string): boolean {
  const lower = folder.toLowerCase()
  const inHome = /^\/users\/[^/]+\/(.+)$/.exec(lower)?.[1]
  return !!inHome && (ASKS.includes(inHome) || lower.endsWith('.photoslibrary'))
}
