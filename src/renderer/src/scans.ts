import type {
  ActivityEntry,
  DriveProgress,
  DriveScan,
  FileInfo,
  SpaceScan
} from '../../shared/types'
import { errorText } from './lib'
import { shared } from './store'

export type DriveStage =
  | { at: 'start' }
  | { at: 'looking'; progress: DriveProgress }
  | { at: 'choosing' | 'sorting'; scan: DriveScan }
  | { at: 'sorted' | 'undoing'; scan: DriveScan; done: ActivityEntry[] }

export const driveStage = shared<DriveStage>({ at: 'start' })
export const driveOff = shared<Set<string>>(new Set())
export const driveError = shared<string | null>(null)

export async function lookThroughDrive(root: string): Promise<void> {
  driveError.set(null)
  driveOff.set(new Set())
  const looking = (progress: DriveProgress): void => driveStage.set({ at: 'looking', progress })
  looking({ stage: 'looking', count: 0 })
  try {
    const scan = await window.api.scanDrive(root, looking)
    driveStage.set(scan ? { at: 'choosing', scan } : { at: 'start' })
  } catch (e) {
    driveError.set(errorText(e))
    driveStage.set({ at: 'start' })
  }
}

export const spaceScan = shared<SpaceScan | null>(null)
export const spaceBusy = shared<DriveProgress | null>(null)
export const spaceOn = shared<Set<string>>(new Set())
export const spaceError = shared<string | null>(null)

const pathsOf = (files: FileInfo[]): string[] => files.map((f) => f.path)

export async function lookForSpace(root: string | null): Promise<void> {
  spaceError.set(null)
  spaceBusy.set({ stage: 'looking', count: 0 })
  try {
    const s = await window.api.scanSpace(root, spaceBusy.set)
    spaceScan.set(s)
    if (s)
      spaceOn.set(
        new Set([
          ...s.duplicates.flatMap((d) => pathsOf(d.extra)),
          ...s.versions.flatMap((v) => pathsOf(v.older)),
          ...s.empty.map((p) => `dir:${p}`)
        ])
      )
  } catch (e) {
    spaceError.set(errorText(e))
  } finally {
    spaceBusy.set(null)
  }
}
