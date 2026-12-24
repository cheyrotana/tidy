import path from 'node:path'

export const isMac = process.platform === 'darwin'
export const BIN = isMac ? 'Trash' : 'Recycle Bin'

/** C:\, or a drive plugged into a Mac. */
export const isDrive = (folder: string): boolean =>
  path.dirname(folder) === folder || (isMac && /^\/volumes\/[^/]+\/?$/i.test(folder))

// A Mac lists the same files twice: /Users is also /System/Volumes/Data/Users. Other drives show
// up under /Volumes, and the rest here is not on the disk at all.
const NOT_ON_MAC_DISK = /^\/(volumes|system\/volumes|dev|net|home|\.vol|\.nofollow|\.resolve)$/i
export const elsewhere = (folder: string, mac = isMac): boolean =>
  mac && NOT_ON_MAC_DISK.test(folder)
