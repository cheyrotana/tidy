import { useRef, useState } from 'react'
import type { ActivityEntry, Plan, Undone } from '../../shared/types'
import Sorting, { type Item, type Look } from './components/Sorting'
import { baseName, BIN, shelfOf } from './lib'

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

let moving = 0
/** Sorting or putting back right now: a second one would fight over the same files. */
export const isMoving = (): boolean => moving > 0

/** Moves files while showing them go, and gives the result once the last one has landed. */
export function useSorting(look: Exclude<Look, 'back'>): {
  sorting: React.JSX.Element | null
  sort: (plans: Plan[]) => Promise<ActivityEntry[]>
  putBack: (entries: ActivityEntry[], undo: () => Promise<Undone>) => Promise<Undone>
} {
  const [job, setJob] = useState<{
    look: Look
    items: Item[]
    done: number
    ended: boolean
  } | null>(null)
  const end = useRef<() => void>(() => {})
  const show = async <T,>(how: Look, items: Item[], work: () => Promise<T>): Promise<T> => {
    const shown = new Promise<void>((r) => (end.current = r))
    if (items.length) setJob({ look: how, items, done: 0, ended: false })
    const off = window.api.onSortProgress((done) => setJob((j) => j && { ...j, done }))
    moving++
    try {
      const result = await work()
      setJob((j) => j && { ...j, ended: true })
      if (items.length) await Promise.race([shown, pause(7000)])
      return result
    } finally {
      moving--
      off()
      setJob(null)
    }
  }
  return {
    sort: (plans) =>
      show(
        look,
        plans.map((p) => ({
          name: p.file.name,
          folder: p.kind === 'move' ? baseName(shelfOf(p.to)) : BIN
        })),
        () => window.api.apply(plans)
      ),
    putBack: (entries, undo) =>
      show(
        'back',
        entries.map((e) => ({ name: baseName(e.from), folder: baseName(shelfOf(e.to ?? e.from)) })),
        undo
      ),
    sorting: job && (
      <Sorting
        look={job.look}
        items={job.items}
        done={job.done}
        ended={job.ended}
        onEnd={() => end.current()}
      />
    )
  }
}
