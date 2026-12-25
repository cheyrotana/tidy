import { useLayoutEffect, useState } from 'react'
import { pickFolder } from '../browsing'
import type { Plan } from '../../../shared/types'
import { BUILT_IN } from '../../../shared/planIds'
import {
  baseName,
  BIN,
  errorText,
  files,
  folderOf,
  formatBytes,
  joinPath,
  pathParts,
  useKnown
} from '../lib'
import { FileTile } from './FileTile'
import { CheckIcon, DownIcon, MoveIcon, UpIcon, XIcon } from './icons'
import { useSorting } from '../useSorting'
import { Button, Notice, Panel, PickRow, Spinner } from './ui'

const SHOWN = 4

export default function WaitingList({
  plans,
  onSorting
}: {
  plans: Plan[]
  onSorting: (sorting: boolean) => void
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [flipped, setFlipped] = useState<Set<string>>(new Set())
  const [moved, setMoved] = useState<Record<string, Plan>>({})
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const { sorting, sort } = useSorting('pile')
  const active = !!sorting
  useLayoutEffect(() => {
    onSorting(active)
    return () => onSorting(false)
  }, [active, onSorting])
  const [error, setError] = useState<string | null>(null)

  const items = plans.map((p) => moved[p.file.path] ?? p)
  // Moves start ticked; sending to the Recycle Bin is opt-in, one file at a time.
  const ticked = (p: Plan): boolean => (p.kind === 'move') !== flipped.has(p.file.path)
  const chosen = items.filter(ticked)

  const run = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const accept = (): Promise<void> =>
    run(async () => {
      const failed = (await sort(chosen)).filter((e) => e.kind === 'failed')
      if (failed.length) setError(`${files(failed.length)} stuck: ${failed[0].error}`)
    })
  const leave = (): Promise<void> =>
    run(async () => {
      const paths = chosen.map((p) => p.file.path)
      await window.api.dismissInbox(paths)
    })
  const elsewhere = (p: Plan): Promise<void> =>
    run(async () => {
      const folder = await pickFolder()
      if (!folder) return
      const { file } = p
      setMoved((m) => ({
        ...m,
        [file.path]: {
          kind: 'move',
          file,
          to: joinPath(folder, file.name),
          ruleId: BUILT_IN.chosen,
          ruleName: 'Where you put it'
        }
      }))
      setFlipped((s) => new Set([...s].filter((x) => x !== file.path)))
    })
  const flip = (path: string): void =>
    setFlipped((s) => {
      const next = new Set(s)
      if (!next.delete(path)) next.add(path)
      return next
    })

  if (sorting) return sorting

  return (
    <>
      {error && <Notice tone="bad">{error}</Notice>}
      <Panel>
        <div className="flex items-center gap-2.5 rounded-t-2xl bg-accent-wash py-3.5 pr-4 pl-5">
          <h2 className="m-0 font-title text-[20px] font-extrabold tracking-[-0.02em]">
            Waiting for your yes
          </h2>
          <span className="mr-auto rounded-md bg-accent px-2 text-[14px] leading-6 font-bold text-ink tabular-nums">
            {items.length}
          </span>
          {items.length > SHOWN && (
            <Button
              label={all ? 'Show fewer' : `Show all ${items.length}`}
              icon={all ? <UpIcon /> : <DownIcon />}
              onClick={() => setAll(!all)}
            />
          )}
          <Button
            label="Leave them"
            icon={<XIcon />}
            disabled={!chosen.length || busy}
            onClick={() => void leave()}
          />
          <Button
            label={`Sort ${files(chosen.length)}`}
            variant="primary"
            icon={busy ? <Spinner /> : <CheckIcon />}
            disabled={!chosen.length || busy}
            onClick={() => void accept()}
          />
        </div>
        {(all ? items : items.slice(0, SHOWN)).map((p) => (
          <PickRow
            key={p.file.path}
            checked={ticked(p)}
            onChange={() => flip(p.file.path)}
            tile={<FileTile name={p.file.name} off={!ticked(p)} />}
            name={p.file.name}
            sub={
              <>
                {p.kind === 'move' ? pathParts(folderOf(p.to), known).join(' › ') : BIN}
                {p.kind === 'move' &&
                  baseName(p.to) !== p.file.name &&
                  ` · will be named “${baseName(p.to)}”`}{' '}
                · {formatBytes(p.file.size)}
              </>
            }
            action={
              <Button
                size="sm"
                icon={<MoveIcon />}
                label="Put it somewhere else…"
                onClick={() => void elsewhere(p)}
              />
            }
          />
        ))}
      </Panel>
    </>
  )
}
