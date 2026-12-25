import { useCallback, useEffect, useMemo, useState } from 'react'
import { pickFolder } from '../browsing'
import type { Screen } from '../../../shared/ipc'
import type { ActivityEntry, DriveProgress, Plan } from '../../../shared/types'
import { BUILT_IN } from '../../../shared/planIds'
import {
  CheckIcon,
  FolderIcon,
  HomeIcon,
  MoveIcon,
  RefreshIcon,
  LastSortIcon,
  XIcon
} from '../components/icons'
import { FileTile } from '../components/FileTile'
import PutBack from '../components/PutBack'
import SortedTree from '../components/SortedTree'
import SortTo from '../components/SortTo'
import Scene, { Working } from '../components/Scene'
import { useSorting } from '../useSorting'
import { ActionBar, Button, Group, Notice, PageHead, PickRow, Spinner } from '../components/ui'
import {
  baseName,
  binnedOf,
  movedOf,
  errorText,
  files,
  folderOf,
  formatBytes,
  BIN,
  inside,
  joinPath,
  pathParts,
  shelfOf,
  useKnown,
  useLive
} from '../lib'

type Kind = 'preview' | 'folder'

interface Target {
  key: string
  title: string
  trash: boolean
  check: boolean
  plans: Plan[]
}

const WAITING_INTO = 'waiting-into'

const keyOf = (p: Plan): string => p.file.path

export default function Review({
  kind,
  folder,
  pickAnother,
  go
}: {
  kind: Kind
  folder?: string
  pickAnother?: () => void
  go: (s: Screen) => void
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [status] = useLive(() => window.api.status())
  const [into, setInto] = useState(() => localStorage.getItem(WAITING_INTO) ?? '')
  const sortTo = kind === 'folder' ? status?.sortTo : into || undefined
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const elsewhere = async (p: Plan): Promise<void> => {
    const folder = await pickFolder()
    if (!folder || !plans) return
    const to = joinPath(folder, p.file.name)
    const next: Plan = {
      kind: 'move',
      file: p.file,
      to,
      ruleId: BUILT_IN.chosen,
      ruleName: 'Where you put it'
    }
    setPlans(plans.map((x) => (x.file.path === p.file.path ? next : x)))
    setSelected((s) => new Set([...s, p.file.path]))
  }
  const takeOther = (p: Plan): void => {
    if (p.kind !== 'move' || !p.other) return
    const next: Plan = {
      kind: 'move',
      file: p.file,
      to: joinPath(p.other.folder, baseName(p.to)),
      ruleId: BUILT_IN.chosen,
      ruleName: 'Where you put it'
    }
    setPlans((all) => all?.map((x) => (x === p ? next : x)) ?? null)
  }
  const keepName = (p: Plan): void =>
    setPlans(
      (all) =>
        all?.map((x) =>
          x === p && x.kind === 'move' ? { ...x, to: joinPath(folderOf(x.to), x.file.name) } : x
        ) ?? null
    )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ActivityEntry[] | null>(null)
  const [undoing, setUndoing] = useState(false)
  const [reading, setReading] = useState<DriveProgress | null>(null)
  const { sorting, sort } = useSorting('pile')
  const [error, setError] = useState<string | null>(null)

  const show = useCallback((next: Plan[]) => {
    setPlans(next)
    // Moves start ticked; sending to the Recycle Bin is opt-in, one file at a time.
    setSelected(new Set(next.filter((p) => p.kind === 'move').map(keyOf)))
  }, [])
  const goesTo = (dir: string): string => {
    const rel = sortTo ? inside(sortTo, dir) : null
    return (rel ? rel.split(/[\\/]/) : pathParts(dir, known)).join(' › ')
  }
  const changeTarget = async (picked: string): Promise<void> => {
    setError(null)
    try {
      setReading(null)
      setResult(null)
      setPlans(null)
      if (kind === 'preview') {
        localStorage.setItem(WAITING_INTO, picked)
        return setInto(picked)
      }
      await window.api.saveSettings({ ...(await window.api.getSettings()), sortTo: picked })
      await load()
    } catch (e) {
      setError(errorText(e))
      setPlans([])
    }
  }
  const target = kind === 'preview' ? into : ''
  const load = useCallback(
    () => window.api.preview(folder, target || undefined, setReading).then(show),
    [folder, target, show]
  )

  useEffect(() => {
    let alive = true
    const run = (): void =>
      void window.api
        .preview(folder, target || undefined, (p) => alive && setReading(p))
        .then(
          (next) => alive && show(next),
          (e) => {
            if (!alive) return
            setError(errorText(e))
            setPlans([])
          }
        )
    run()
    return () => {
      alive = false
    }
  }, [folder, target, show])

  const actionable = useMemo(() => plans?.filter((p) => p.kind !== 'none') ?? [], [plans])
  const left = useMemo(() => plans?.filter((p) => p.kind === 'none') ?? [], [plans])

  const groups = useMemo(() => {
    const map = new Map<string, Target>()
    for (const p of actionable) {
      const check = p.kind === 'move' && !!p.unsure
      const k = check ? '__check' : p.kind === 'move' ? folderOf(p.to).toLowerCase() : '__trash'
      let g = map.get(k)
      if (!g) {
        g =
          p.kind === 'move'
            ? {
                key: k,
                title: folderOf(p.to),
                trash: false,
                check,
                plans: []
              }
            : { key: k, title: BIN, trash: true, check, plans: [] }
        map.set(k, g)
      }
      g.plans.push(p)
    }
    return [...map.values()].sort(
      (a, b) =>
        Number(b.check) - Number(a.check) ||
        Number(a.trash) - Number(b.trash) ||
        (sortTo ? a.key.localeCompare(b.key) : b.plans.length - a.plans.length)
    )
  }, [actionable, sortTo])

  const toggle = (keys: string[], on: boolean): void =>
    setSelected((s) => {
      const next = new Set(s)
      for (const k of keys) {
        if (on) next.add(k)
        else next.delete(k)
      }
      return next
    })

  const chosen = actionable.filter((p) => selected.has(keyOf(p)))

  const apply = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const sorted = await sort(chosen)
      setPlans([])
      setResult(sorted)
      await load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const failed = result?.filter((e) => e.kind === 'failed') ?? []
  const batch = result?.find((e) => e.batch)?.batch
  const done = (result?.length ?? 0) - failed.length

  const lookAgain = (): void => {
    setError(null)
    setResult(null)
    setUndoing(false)
    setReading(null)
    setPlans(null)
    void load().catch((e) => {
      setError(errorText(e))
      setPlans([])
    })
  }

  const home = (
    <Button label="Back to Home" size="sm" icon={<HomeIcon />} onClick={() => go('home')} />
  )
  const title =
    kind === 'folder' ? `Sort ${pathParts(folder ?? '', known).pop()}` : 'Sort what is waiting'

  if (sorting)
    return (
      <>
        <PageHead title={title} />
        {sorting}
      </>
    )

  return (
    <>
      <PageHead
        title={title}
        actions={
          <>
            {pickAnother && (
              <Button
                label="Choose another…"
                size="sm"
                icon={<FolderIcon />}
                onClick={pickAnother}
                disabled={busy}
              />
            )}
            <Button
              label="Look again"
              size="sm"
              icon={<RefreshIcon />}
              onClick={lookAgain}
              disabled={busy}
            />
          </>
        }
      >
        {kind === 'folder' && <span className="selectable break-all">{folder}</span>}
      </PageHead>

      {(sortTo || kind === 'preview') && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[14px] font-semibold">Sort into</span>
          <SortTo
            value={sortTo ?? ''}
            rules={kind === 'preview'}
            disabled={busy || plans === null}
            onChange={(p) => void changeTarget(p)}
          />
        </div>
      )}

      {result && undoing && batch && (
        <PutBack
          entries={movedOf(result)}
          binned={binnedOf(result)}
          undo={(onProgress) => window.api.undoBatch(batch, onProgress)}
          root={sortTo}
          corner={home}
        />
      )}
      {result && !undoing && (
        <SortedTree
          kind={failed.length ? 'error' : 'done'}
          title={failed.length ? `${files(failed.length)} stuck` : `${files(done)} sorted`}
          sub={failed.length > 0 && `${failed[0].error}${done ? ` · ${files(done)} sorted` : ''}`}
          corner={
            <>
              {batch && result.some((e) => e.kind === 'moved') && (
                <Button
                  label={`Put back this sort: ${files(movedOf(result).length)}`}
                  size="sm"
                  icon={<LastSortIcon />}
                  onClick={() => setUndoing(true)}
                />
              )}
              {home}
            </>
          }
          entries={result}
          root={sortTo}
        />
      )}
      {error && <Notice tone="bad">{error}</Notice>}

      {plans === null ? (
        reading ? (
          <Working busy={reading} />
        ) : (
          <Scene kind="search" title="Reading your files" progress={null} />
        )
      ) : actionable.length > 0 ? (
        <div className="flex flex-col gap-4" data-guide="review">
          {groups.map((g) => (
            <Group
              key={g.key}
              title={g.check ? 'Not sure' : goesTo(g.title)}
              trash={g.trash}
              folder={g.trash || g.check ? undefined : baseName(shelfOf(joinPath(g.title, 'x')))}
              items={g.plans}
              idOf={keyOf}
              selected={(id) => selected.has(id)}
              onSelect={toggle}
              row={(p) => {
                const newName = p.kind === 'move' ? baseName(p.to) : p.file.name
                return (
                  <PickRow
                    key={keyOf(p)}
                    checked={selected.has(keyOf(p))}
                    onChange={(v) => toggle([keyOf(p)], v)}
                    tile={<FileTile name={p.file.name} off={!selected.has(keyOf(p))} />}
                    name={p.file.name}
                    sub={
                      <>
                        {g.check && p.kind === 'move' && `${goesTo(folderOf(p.to))} · `}
                        {newName !== p.file.name && `will be named “${newName}” · `}
                        {formatBytes(p.file.size)}
                      </>
                    }
                    action={
                      <div className="flex gap-2">
                        {p.kind === 'move' && p.other && (
                          <Button
                            size="sm"
                            icon={<FolderIcon />}
                            label={`${p.other.label} instead`}
                            onClick={() => takeOther(p)}
                          />
                        )}
                        {newName !== p.file.name && (
                          <Button
                            size="sm"
                            icon={<XIcon />}
                            label="Keep the old name"
                            onClick={() => keepName(p)}
                          />
                        )}
                        <Button
                          size="sm"
                          icon={<MoveIcon />}
                          label="Put it somewhere else…"
                          onClick={() => void elsewhere(p)}
                        />
                      </div>
                    }
                  />
                )
              }}
            />
          ))}
        </div>
      ) : (
        !error && !result && <Scene kind="empty" title="All sorted" guide="review" />
      )}

      {left.length > 0 && (
        <section className="px-4 pb-6">
          <h2 className="m-0 text-[14px] font-bold text-muted">Left where they are</h2>
          <ul className="m-0 mt-2 list-none p-0 text-[13px] text-muted">
            {left.map((p) => (
              <li key={keyOf(p)} className="flex justify-between gap-4 py-1">
                <span className="truncate">{p.file.name}</span>
                <span className="shrink-0">{p.kind === 'none' && p.reason.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {actionable.length > 0 && (
        <ActionBar
          info={
            <>
              <b className="text-text tabular-nums">{chosen.length}</b> of {actionable.length}{' '}
              ticked
              {chosen.some((p) => p.kind === 'trash') && ` · exact copies go to the ${BIN}`}
            </>
          }
        >
          <Button
            label={`Sort ${files(chosen.length)}`}
            variant="primary"
            icon={busy ? <Spinner /> : <CheckIcon />}
            disabled={!chosen.length || busy}
            onClick={() => void apply()}
          />
        </ActionBar>
      )}
    </>
  )
}
