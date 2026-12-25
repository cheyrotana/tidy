import path from 'node:path'

export const isMac = process.platform === 'darwin'
export const BIN = isMac ? 'Trash' : 'Recycle Bin'

/** Finder leaves one in every folder it opens, so a folder with only this is empty. */
export const isFinderNote = (name: string): boolean => name.toLowerCase() === '.ds_store'

/** Kept in iCloud or OneDrive and not on this disk: reading it would download it. */
export const onlineOnly = (st: { size: number; blocks: number }): boolean =>
  st.blocks === 0 && st.size > 4096

/** C:\, or a drive plugged into a Mac. */
export const isDrive = (folder: string): boolean =>
  path.dirname(folder) === folder || (isMac && /^\/volumes\/[^/]+\/?$/i.test(folder))

/** Where a drive keeps what was thrown away: it still takes space there. */
export function binOn(root: string, home: string, demo = false, mac = isMac): string | null {
  if (mac) return root === '/' ? path.join(home, '.Trash') : null
  return demo || isDrive(root) ? path.join(root, '$Recycle.Bin') : null
}

// A Mac lists the same files twice: /Users is also /System/Volumes/Data/Users. Other drives show
// up under /Volumes, and the rest here is not on the disk at all.
const NOT_ON_MAC_DISK = /^\/(volumes|system\/volumes|dev|net|home|\.vol|\.nofollow|\.resolve)$/i
export const elsewhere = (folder: string, mac = isMac): boolean =>
  mac && NOT_ON_MAC_DISK.test(folder)
