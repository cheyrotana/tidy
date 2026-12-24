import { useSyncExternalStore } from 'react'
import type { SizeLevel, SizeProgress } from '../../shared/types'
import { errorText } from './lib'

interface ScanState {
  /** Drives still to do; the first one is being scanned. */
  queue: string[]
  progress: SizeProgress | null
  levels: Record<string, SizeLevel>
  error: string | null
}

let state: ScanState = { queue: [], progress: null, levels: {}, error: null }
const listeners = new Set<() => void>()
const set = (change: Partial<ScanState>): void => {
  state = { ...state, ...change }
  listeners.forEach((l) => l())
}

async function run(): Promise<void> {
  const off = window.api.onSizeProgress((progress) => set({ progress }))
  while (state.queue.length) {
    const root = state.queue[0]
    set({ progress: { root, files: 0, bytes: 0, folder: root } })
    try {
      const level = await window.api.scanSizes(root)
      set({ levels: { ...state.levels, [root]: level } })
    } catch (e) {
      if (/abort/i.test(errorText(e))) set({ queue: [] })
      else set({ error: errorText(e) })
    }
    set({ queue: state.queue.slice(1), progress: null })
  }
  off()
}

export async function refreshLevels(): Promise<void> {
  const fresh = await Promise.all(
    Object.keys(state.levels).map(async (r) => [r, await window.api.openSize(r, r)] as const)
  )
  const levels = { ...state.levels }
  for (const [r, l] of fresh) if (l) levels[r] = l
  set({ levels })
}

export function scanSizes(roots: string[]): void {
  const idle = !state.queue.length
  set({ error: null, queue: [...new Set([...state.queue, ...roots])] })
  if (idle) void run()
}

export const useSizeScan = (): ScanState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state
  )
