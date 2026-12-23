import { useRef, useState } from 'react'
import type { ActivityEntry, Plan } from '../../shared/types'
import Sorting, { type Look } from './components/Sorting'

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Sorts the files while showing them go in, and gives the result once the last one has landed. */
export function useSorting(look: Look): {
  sorting: React.JSX.Element | null
  sort: (plans: Plan[]) => Promise<ActivityEntry[]>
} {
  const [job, setJob] = useState<{ plans: Plan[]; done: number; ended: boolean } | null>(null)
  const end = useRef<() => void>(() => {})
  const sort = async (plans: Plan[]): Promise<ActivityEntry[]> => {
    const shown = new Promise<void>((r) => (end.current = r))
    setJob({ plans, done: 0, ended: false })
    const off = window.api.onSortProgress((done) => setJob((j) => j && { ...j, done }))
    try {
      const result = await window.api.apply(plans)
      setJob((j) => j && { ...j, ended: true })
      await Promise.race([shown, pause(7000)])
      return result
    } finally {
      off()
      setJob(null)
    }
  }
  return {
    sort,
    sorting: job && (
      <Sorting
        look={look}
        plans={job.plans}
        done={job.done}
        ended={job.ended}
        onEnd={() => end.current()}
      />
    )
  }
}
