import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Undone } from '../../../shared/types'
import { BIN, errorText, files, type GoingBack } from '../lib'
import { useSorting } from '../useSorting'
import Scene from './Scene'
import SortedTree from './SortedTree'

/** Puts these files back as soon as it is shown, then shows where they are. */
export default function PutBack({
  entries,
  undo,
  binned = 0,
  root,
  corner
}: GoingBack & {
  root?: string
  corner: ReactNode
}): React.JSX.Element {
  const { sorting, putBack } = useSorting('pile')
  const [result, setResult] = useState<Undone | null>(null)
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    putBack(entries, undo).then(setResult, (e) => setError(errorText(e)))
  }, [putBack, entries, undo])

  if (error) return <Scene kind="error" title={error} corner={corner} />
  if (!result) return sorting ?? <Scene kind="back" title="Putting them back" progress={null} />
  return (
    <>
      <Scene
        kind={result.failed ? 'error' : 'back'}
        title={`${files(result.undone)} put back`}
        sub={[
          result.failed && `${files(result.failed)} had been moved since`,
          binned && `${binned} exact ${binned === 1 ? 'copy' : 'copies'} in the ${BIN}`
        ]
          .filter(Boolean)
          .join(' · ')}
        corner={corner}
      />
      <SortedTree entries={result.back.map((e) => ({ ...e, to: e.from }))} root={root} />
    </>
  )
}
