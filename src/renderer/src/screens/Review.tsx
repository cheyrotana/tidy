import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Screen } from '../../../shared/ipc'
import type { ActivityEntry, Plan } from '../../../shared/types'
import {
  BackIcon,
  EyeIcon,
  FolderIcon,
  MoveIcon,
  TrashIcon,
  UndoIcon,
  XIcon
} from '../components/icons'
import SortTo from '../components/SortTo'
import { Button, Checkbox, DeskTitle, Hand, Paper, Spinner, Sticky } from '../components/ui'
import {
  baseName,
  errorText,
  folderOf,
  formatBytes,
  BIN,
  inside,
  joinPath,
  pathParts,
  useKnown,
  useLive
} from '../lib'

type Kind = 'preview' | 'folder' | 'inbox'

interface Group {
  key: string
  title: string
  trash: boolean
  plans: Plan[]
}

const keyOf = (p: Plan): string => p.file.path

const fetchPlans = async (kind: Kind, folder?: string): Promise<Plan[]> =>
  kind !== 'inbox' ? window.api.preview(folder) : (await window.api.inbox()).map((i) => i.plan)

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
  const sortTo = kind === 'folder' ? status?.sortTo : undefined
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const elsewhere = async (p: Plan): Promise<void> => {
    const folder = await window.api.pickFolder()
    if (!folder || !plans) return
    const to = joinPath(folder, p.file.name)
    const next: Plan = {
      kind: 'move',
      file: p.file,
      to,
      ruleId: 'chosen',
      ruleName: 'Where you put it'
    }
    setPlans(plans.map((x) => (x.file.path === p.file.path ? next : x)))
    setSelected((s) => new Set([...s, p.file.path]))
  }
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ActivityEntry[] | null>(null)
  const [undone, setUndone] = useState(0)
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
      await window.api.saveSettings({ ...(await window.api.getSettings()), sortTo: picked })
      setPlans(null)
      await load()
    } catch (e) {
      setError(errorText(e))
    }
  }
  const load = useCallback(() => fetchPlans(kind, folder).then(show), [kind, folder, show])

  useEffect(() => {
    let alive = true
    const run = (): void =>
      void fetchPlans(kind, folder).then(
        (next) => alive && show(next),
        (e) => {
          if (!alive) return
          setError(errorText(e))
          setPlans([])
        }
      )
    run()
    // The inbox fills while the screen is open; the preview is a snapshot until looked at again.
    const off = kind === 'inbox' ? window.api.onChange(run) : undefined
    return () => {
      alive = false
      off?.()
    }
  }, [kind, folder, show])

  const actionable = useMemo(() => plans?.filter((p) => p.kind !== 'none') ?? [], [plans])
  const left = useMemo(() => plans?.filter((p) => p.kind === 'none') ?? [], [plans])

  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    for (const p of actionable) {
      const k = p.kind === 'move' ? folderOf(p.to).toLowerCase() : '__trash'
      let g = map.get(k)
      if (!g) {
        g =
          p.kind === 'move'
            ? {
                key: k,
                title: folderOf(p.to),
                trash: false,
                plans: []
              }
            : { key: k, title: BIN, trash: true, plans: [] }
        map.set(k, g)
      }
      g.plans.push(p)
    }
    return [...map.values()].sort(
      (a, b) =>
        Number(a.trash) - Number(b.trash) ||
        (kind === 'folder' ? a.key.localeCompare(b.key) : b.plans.length - a.plans.length)
    )
  }, [actionable, kind])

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
      setResult(await window.api.apply(chosen))
      await load()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const dismiss = async (): Promise<void> => {
    await window.api.dismissInbox(chosen.map(keyOf))
    await load()
  }

  const failed = result?.filter((e) => e.kind === 'failed') ?? []
  const batch = result?.find((e) => e.batch)?.batch
  const undoAll = async (b: string): Promise<void> => {
    try {
      setUndone((await window.api.undoBatch(b)).undone)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const done = (result?.length ?? 0) - failed.length

  return (
    <>
      <DeskTitle
        title={
          kind === 'folder'
            ? `Sort ${pathParts(folder ?? '', known).pop()}`
            : kind === 'preview'
              ? 'Sort what is waiting'
              : 'Waiting for your yes'
        }
        actions={
          kind !== 'inbox' && (
            <div className="flex gap-2">
              {pickAnother && (
                <Button size="sm" icon={<FolderIcon />} onClick={pickAnother} disabled={busy}>
                  Choose another…
                </Button>
              )}
              <Button
                size="sm"
                icon={<EyeIcon />}
                onClick={() => {
                  setError(null)
                  void load().catch((e) => setError(errorText(e)))
                }}
                disabled={busy}
              >
                Look again
              </Button>
            </div>
          )
        }
      >
        {kind === 'folder' && <span className="block break-all">{folder}</span>}
        {kind === 'folder'
          ? 'The files in this folder, and the folders Tidy would make for them by subject. Subfolders are left alone. Untick what should stay, then press Sort.'
          : kind === 'preview'
            ? 'Files already in your watched folders, and where each would go. Untick what should stay. Nothing moves until you press Sort.'
            : 'New files Tidy is holding until you say yes. Switch “Ask me first” off in Settings to sort them straight away.'}
      </DeskTitle>

      {result && (
        <Sticky
          tone={failed.length ? 'pink' : 'green'}
          action={
            <div className="flex gap-2">
              {done > 1 && batch && !undone && (
                <Button size="sm" icon={<UndoIcon />} onClick={() => void undoAll(batch)}>
                  Undo all {done}
                </Button>
              )}
              <Button size="sm" icon={<BackIcon />} onClick={() => go('home')}>
                Back to the desk
              </Button>
            </div>
          }
        >
          {undone
            ? `Put ${undone} paper${undone > 1 ? 's' : ''} back where they were. `
            : done > 0 &&
              `Filed ${done} paper${done > 1 ? 's' : ''}. Each one can be undone from the desk. `}
          {failed.length > 0 && `${failed.length} couldn’t be moved: ${failed[0].error}.`}
        </Sticky>
      )}
      {sortTo && (
        <Paper className="flex items-center gap-3 px-6 py-3">
          <span className="text-[14px] font-semibold">Sort into</span>
          <SortTo
            value={sortTo}
            disabled={busy || plans === null}
            onChange={(p) => void changeTarget(p)}
          />
        </Paper>
      )}
      {error && <Sticky tone="pink">{error}</Sticky>}

      {plans === null ? (
        <div className="flex items-center gap-2 text-desk-muted">
          <Spinner /> Going through your folders…
        </div>
      ) : actionable.length === 0 && error ? null : actionable.length === 0 ? (
        <Paper className="flex flex-col items-center gap-1 px-6 py-12 text-center" guide="review">
          <Hand className="!text-[30px]">
            {kind !== 'inbox' ? 'All filed!' : 'Nothing waiting.'}
          </Hand>
          <p className="m-0 text-ink-muted">
            {kind !== 'inbox'
              ? left.length
                ? `${left.length} file${left.length > 1 ? 's are' : ' is'} left alone on purpose. The note below says why.`
                : kind === 'folder'
                  ? 'There are no loose files in this folder.'
                  : 'There are no files in your watched folders.'
              : 'New files show up here while “Ask me first” is on.'}
          </p>
        </Paper>
      ) : (
        <div className="flex flex-col gap-5" data-guide="review">
          <Paper className="px-6 py-2">
            <div className="flex items-center gap-3 border-b-2 border-paper-line py-2.5">
              <Checkbox
                label="Tick every file"
                checked={chosen.length === actionable.length}
                indeterminate={chosen.length > 0 && chosen.length < actionable.length}
                onChange={(v) => toggle(actionable.map(keyOf), v)}
              />
              <span className="flex-1 font-type text-[13px] font-bold tracking-wide uppercase">
                File
              </span>
              <span className="w-[300px] font-type text-[13px] font-bold tracking-wide uppercase">
                Goes to
              </span>
              <span className="w-[120px]" />
            </div>
            <ul className="m-0 list-none p-0">
              {groups.flatMap((g) =>
                g.plans.map((p) => {
                  const newName = p.kind === 'move' ? baseName(p.to) : p.file.name
                  return (
                    <li key={keyOf(p)} className="border-b border-paper-line last:border-b-0">
                      <label className="flex cursor-pointer items-center gap-3 py-2.5">
                        <Checkbox
                          label={`File ${p.file.name}`}
                          checked={selected.has(keyOf(p))}
                          onChange={(v) => toggle([keyOf(p)], v)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">
                            {p.file.name}
                          </span>
                          <span className="block truncate text-[12px] text-ink-muted">
                            {newName !== p.file.name && <>will be named “{newName}” · </>}
                            {formatBytes(p.file.size)} · {p.ruleName}
                          </span>
                        </span>
                        <span className="w-[300px] min-w-0">
                          <span
                            className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-[5px] border px-2 py-0.5 text-[12px] font-semibold ${g.trash ? 'border-[#e5b8b0] bg-[#fbeae6] text-stamp' : 'border-[#e3cf9b] bg-[#f6ecd0] text-[#5a4520]'}`}
                          >
                            {g.trash ? <TrashIcon /> : <FolderIcon />}
                            <span className="truncate">{g.trash ? BIN : goesTo(g.title)}</span>
                          </span>
                        </span>
                        <span className="w-[120px] text-right" onClick={(e) => e.preventDefault()}>
                          <Button size="sm" icon={<MoveIcon />} onClick={() => void elsewhere(p)}>
                            Elsewhere…
                          </Button>
                        </span>
                      </label>
                    </li>
                  )
                })
              )}
            </ul>
          </Paper>

          <div className="sticky bottom-0 -mx-9 flex items-center justify-between gap-3 bg-desk-deep/95 px-9 py-3.5 backdrop-blur">
            <span className="text-desk-muted">
              <Hand tone="desk" className="mr-1.5 !text-[22px]">
                {chosen.length}
              </Hand>
              of {actionable.length} ticked
              {chosen.some((p) => p.kind === 'trash') && ` · copies go to the ${BIN}`}
            </span>
            <div className="flex gap-2.5">
              {kind === 'inbox' && (
                <Button
                  icon={<XIcon />}
                  disabled={!chosen.length || busy}
                  onClick={() => void dismiss()}
                >
                  Leave them
                </Button>
              )}
              <Button
                variant="primary"
                icon={busy ? <Spinner /> : <FolderIcon />}
                disabled={!chosen.length || busy}
                onClick={() => void apply()}
              >
                Sort {chosen.length} file{chosen.length === 1 ? '' : 's'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {kind !== 'inbox' && left.length > 0 && (
        <div className="w-[400px] rotate-[-0.6deg] bg-[#fbeea0] px-5 py-4 text-ink shadow-[0_8px_16px_rgba(0,0,0,.35)]">
          <Hand className="!text-[22px]">Left where they are</Hand>
          <ul className="m-0 mt-2 list-none p-0 text-[13px]">
            {left.map((p) => (
              <li
                key={keyOf(p)}
                className="flex justify-between gap-3 border-b border-black/10 py-1 last:border-b-0"
              >
                <span className="truncate">{p.file.name}</span>
                <span className="shrink-0 text-ink-muted">
                  {p.kind === 'none' && p.reason.toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
