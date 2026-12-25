import { useEffect, useState } from 'react'
import type {
  DriveSpace,
  SizeItem,
  SizeLevel,
  SizeProgress,
  SizeReport,
  Suggestion
} from '../../../shared/types'
import { browse, pickFolder } from '../browsing'
import {
  CheckIcon,
  DownloadIcon,
  DriveIcon,
  FolderIcon,
  NextIcon,
  RefreshIcon,
  RulesIcon,
  SearchIcon,
  SettingsIcon,
  XIcon
} from '../components/icons'
import Scene from '../components/Scene'
import { Affects, Biggest, Suggestions, Types } from '../components/SizeLists'
import SizeTree from '../components/SizeTree'
import { Button, Notice, Options, Panel, Spinner } from '../components/ui'
import { folderColor } from '../fileColors'
import { BIN, driveLabel, errorText, files, folderOf, formatBytes } from '../lib'
import { refreshLevels, scanSizes, useSizeScan } from '../sizeScan'
import { colorOf, effectOf, itemsCsv, openRows, tickedAtFirst, typesCsv } from '../sizes'
import { treemap } from '../treemap'

const MAP_W = 880
const MAP_H = 190
const BLOCKS = 16
const REST = '#4f665c'

function Drive({
  drive,
  level,
  progress,
  waiting,
  open
}: {
  drive: DriveSpace
  level?: SizeLevel
  progress: SizeProgress | null
  waiting: boolean
  open: () => void
}): React.JSX.Element {
  const used = drive.total - drive.free
  const part = (n: number): string => `${drive.total ? Math.min(100, (n / drive.total) * 100) : 0}%`
  return (
    <button
      type="button"
      aria-label={`Look inside ${driveLabel(drive.path)}`}
      onClick={open}
      disabled={!!progress || waiting}
      className="group relative flex h-[118px] w-full cursor-pointer items-end overflow-hidden rounded-3xl bg-panel text-left transition-transform enabled:hover:scale-[1.01] disabled:cursor-default"
    >
      <span aria-hidden="true" className="absolute inset-0 flex">
        {level && !progress ? (
          <>
            {level.items.slice(0, 6).map((i) => (
              <span key={i.path} style={{ width: part(i.size), background: colorOf(i) }} />
            ))}
            <span
              style={{
                width: part(
                  used - level.items.slice(0, 6).reduce((n, i) => n + Math.min(i.size, used), 0)
                ),
                background: REST
              }}
            />
          </>
        ) : (
          <span
            className="transition-[width] duration-300"
            style={{
              width: part(progress ? progress.bytes : used),
              background: progress ? 'var(--color-accent)' : folderColor(driveLabel(drive.path))
            }}
          />
        )}
      </span>
      <span className="relative m-3 flex items-baseline gap-3 rounded-2xl bg-bg/85 px-4 py-2.5">
        <b className="font-title text-[25px] leading-none font-extrabold tracking-[-0.03em]">
          {driveLabel(drive.path)}
        </b>
        <span className="text-[14px] font-semibold text-muted tabular-nums">
          {progress
            ? `${formatBytes(progress.bytes)} · ${progress.files.toLocaleString()} files`
            : !drive.total
              ? ''
              : drive.free
                ? `${formatBytes(used)} of ${formatBytes(drive.total)}`
                : formatBytes(used)}
        </span>
        {(progress || waiting) && <Spinner />}
      </span>
      {!progress && !waiting && (
        <span className="relative mr-5 mb-6 ml-auto rounded-full bg-bg/85 p-1.5 transition-transform group-hover:translate-x-1">
          <NextIcon />
        </span>
      )}
    </button>
  )
}

function Map({
  level,
  open,
  menu
}: {
  level: SizeLevel
  open: (i: SizeItem) => void
  menu: (i: SizeItem) => void
}): React.JSX.Element {
  const shown = level.items.slice(0, BLOCKS)
  const other = level.size - shown.reduce((n, i) => n + i.size, 0)
  const blocks: { size: number; item?: SizeItem }[] = shown.map((item) => ({
    size: item.size,
    item
  }))
  if (other > 0) blocks.push({ size: other })
  return (
    <div
      key={level.path}
      className="map relative w-full shrink-0 overflow-hidden rounded-3xl"
      style={{ height: MAP_H }}
    >
      {treemap(blocks, MAP_W, MAP_H).map(({ item: b, x, y, w, h }) => {
        const roomy = w > 92 && h > 52
        const name = b.item?.name ?? 'Everything else'
        return (
          <button
            key={b.item?.path ?? 'rest'}
            type="button"
            disabled={!b.item}
            aria-label={`${name}, ${formatBytes(b.size)}`}
            data-tip={`${name} · ${formatBytes(b.size)}`}
            onClick={() => b.item && open(b.item)}
            onContextMenu={() => b.item && menu(b.item)}
            className="absolute flex cursor-pointer flex-col justify-end overflow-hidden rounded-[14px] border-[3px] border-bg px-3.5 py-2.5 text-left text-ink transition-[filter] enabled:hover:brightness-110 disabled:cursor-default"
            style={{
              left: `${(x / MAP_W) * 100}%`,
              top: y,
              width: `${(w / MAP_W) * 100}%`,
              height: h,
              background: b.item ? colorOf(b.item) : REST
            }}
          >
            {roomy && (
              <>
                <span
                  className="w-full truncate font-extrabold tracking-[-0.03em]"
                  style={{ fontSize: Math.min(34, Math.max(15, Math.sqrt(w * h) / 9)) }}
                >
                  {name}
                </span>
                <span className="text-[13.5px] font-bold opacity-70">{formatBytes(b.size)}</span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

function AskDelete({
  items,
  effects,
  busy,
  onNo,
  onYes
}: {
  items: SizeItem[]
  effects: string[] | null
  busy: boolean
  onNo: () => void
  onYes: () => void
}): React.JSX.Element {
  const [first] = items
  const what = items.length === 1 ? `“${first.name}”` : `${items.length.toLocaleString()} items`
  const inside = items.length === 1 && first.folder ? ` · ${files(first.files)}` : ''
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Move ${what} to the ${BIN}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) onNo()
      }}
    >
      <div className="w-full max-w-[720px]">
        <Scene
          kind="ask"
          title={`Move ${what} to the ${BIN}?`}
          sub={
            <>
              {formatBytes(items.reduce((n, i) => n + i.size, 0))}
              {inside}
              {!effects && (
                <span className="mt-3 flex justify-center">
                  <Spinner />
                </span>
              )}
              {!!effects?.length && (
                <span
                  role="alert"
                  className="mt-3 flex flex-col gap-1 rounded-xl bg-field px-4 pt-2 pb-3 text-left font-semibold"
                >
                  <Affects list={effects} />
                </span>
              )}
            </>
          }
          left={
            <Button
              autoFocus
              label="Keep it"
              size="round"
              icon={<XIcon />}
              disabled={busy}
              onClick={onNo}
            />
          }
          right={
            <Button
              label={`Move to the ${BIN}`}
              size="round"
              variant="primary"
              icon={busy ? <Spinner /> : <CheckIcon />}
              disabled={busy || !effects}
              onClick={onYes}
            />
          }
        />
      </div>
    </div>
  )
}

export default function Sizes({
  onWorking
}: {
  onWorking: (working: boolean) => void
}): React.JSX.Element {
  const [drives, setDrives] = useState<DriveSpace[] | null>(null)
  const { queue, progress, levels, error: scanError } = useSizeScan()
  const [awaited, setAwaited] = useState<string | null>(null)
  const [level, setLevel] = useState<SizeLevel | null>(null)
  const [failed, setError] = useState<string | null>(null)
  const [allowed, setAllowed] = useState(true)
  useEffect(() => {
    const look = (): void => void window.api.fullAccess().then(setAllowed)
    look()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [])
  const error = failed ?? scanError
  const [view, setView] = useState<'folders' | 'files' | 'types'>('folders')
  const [report, setReport] = useState<SizeReport | null>(null)
  const [kids, setKids] = useState<Record<string, SizeLevel>>({})
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState('')
  const [asking, setAsking] = useState<{
    items: SizeItem[]
    offered: boolean
    effects: string[] | null
  } | null>(null)
  const [offers, setOffers] = useState<{ level: SizeLevel; list: Suggestion[] } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [freed, setFreed] = useState<{ bytes: number; stayed: number } | null>(null)
  const [binned, setBinned] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.api.driveSpace().then(setDrives, (e) => setError(errorText(e)))
  }, [])
  const enter = (l: SizeLevel): void => {
    setLevel(l)
    setKids({ [l.path]: l })
    setOpened(new Set())
    setSelected(l.path)
    setView('folders')
    setOffers(null)
    setFreed(null)
    setBinned(0)
  }
  if (awaited && !queue.includes(awaited)) {
    setAwaited(null)
    if (levels[awaited] && !level) enter(levels[awaited])
  }
  const root = level?.root
  useEffect(() => {
    if (!root) return
    let alive = true
    window.api.sizeReport(root).then(
      (next) => alive && setReport(next),
      (e) => alive && setError(errorText(e))
    )
    return () => {
      alive = false
    }
  }, [root, level])
  useEffect(() => {
    if (view !== 'files' || !root) return
    let alive = true
    const ask = (): void =>
      void window.api.binSize(root).then(
        (size) => alive && setBinned(size >= 1024 * 1024 ? size : 0),
        () => alive && setBinned(0)
      )
    ask()
    window.addEventListener('focus', ask)
    return () => {
      alive = false
      window.removeEventListener('focus', ask)
    }
  }, [view, root, level])
  const wanted = view === 'files' && level && offers?.level !== level ? level : null
  useEffect(() => {
    if (!wanted) return
    let alive = true
    window.api.suggestSizes(wanted.root).then(
      (list) => {
        if (!alive) return
        setOffers({ level: wanted, list })
        setTicked(tickedAtFirst(list))
      },
      (e) => {
        if (!alive) return
        setOffers({ level: wanted, list: [] })
        setError(errorText(e))
      }
    )
    return () => {
      alive = false
    }
  }, [wanted])
  useEffect(() => {
    onWorking(!!level)
    return () => onWorking(false)
  }, [level, onWorking])

  const scan = (roots: string[], show: boolean): void => {
    setError(null)
    scanSizes(roots)
    setAwaited(show ? roots[0] : null)
  }
  const load = async (path: string): Promise<SizeLevel | null> => {
    if (kids[path]) return kids[path]
    try {
      const l = await window.api.openSize(path, level!.root)
      if (l) setKids((k) => ({ ...k, [path]: l }))
      return l
    } catch (e) {
      setError(errorText(e))
      return null
    }
  }
  const reveal = async (path: string): Promise<void> => {
    if (!(await load(path))) return
    setSelected(path)
    setOpened((o) => new Set(o).add(path))
  }
  const toggle = (i: SizeItem): void => {
    if (!opened.has(i.path)) return void reveal(i.path)
    setOpened((o) => new Set([...o].filter((p) => p !== i.path)))
  }
  const select = (i: SizeItem): void => {
    if (i.folder) void load(i.path)
    setSelected(i.path)
  }
  const open = (i: SizeItem): void => (i.folder ? void reveal(i.path) : browse(i.path))
  const askDelete = async (i: SizeItem): Promise<void> => {
    setError(null)
    try {
      const why = await window.api.keepReason(i.path)
      if (why) return setError(why)
      setAsking({ items: [i], offered: false, effects: null })
      const effects = await window.api.deleteEffects(i.path)
      setAsking((a) => (a?.items[0] === i ? { ...a, effects } : a))
    } catch (e) {
      setAsking((a) => (a?.items[0] === i ? null : a))
      setError(errorText(e))
    }
  }
  const menu = async (i: SizeItem): Promise<void> => {
    setSelected(i.path)
    if (i.folder) void load(i.path)
    try {
      const chosen = await window.api.sizeMenu(i.path)
      if (chosen === 'show') browse(i.path)
      if (chosen === 'delete') await askDelete(i)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const remove = async (items: SizeItem[], offered: boolean): Promise<void> => {
    if (!level) return
    setBusy(true)
    try {
      let gone = items.map((i) => i.path)
      if (offered) {
        const r = await window.api.removeSuggested(level.root, gone)
        gone = r.gone
        setFreed({ bytes: r.freed, stayed: items.length - gone.length })
      } else await window.api.removeSize(gone[0])
      const inIt = (p: string): boolean =>
        gone.some((g) => p === g || p.startsWith(g + '\\') || p.startsWith(g + '/'))
      const fresh = await Promise.all(
        Object.keys(kids)
          .filter((p) => !inIt(p))
          .map((p) => window.api.openSize(p, level.root))
      )
      const next: Record<string, SizeLevel> = {}
      for (const l of fresh) if (l) next[l.path] = l
      const top = next[level.path] ?? level
      setKids(next)
      setOpened((o) => new Set([...o].filter((p) => !inIt(p))))
      if (inIt(selected)) setSelected(offered ? level.path : folderOf(gone[0]))
      setLevel(top)
      setOffers(
        (o) =>
          o && {
            level: top,
            list: o.list.filter((s) => !inIt(s.path) && !(s.keep && inIt(s.keep.path)))
          }
      )
      await refreshLevels()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      setAsking(null)
    }
  }
  const save = (): void => {
    if (!level) return
    window.api
      .exportSizes(
        `${driveLabel(level.root)} ${view}`,
        view === 'types'
          ? typesCsv(report?.types ?? [])
          : itemsCsv(
              view === 'files' ? (report?.biggest ?? []) : openRows(level.path, kids, opened)
            )
      )
      .catch((e) => setError(errorText(e)))
  }
  const scanFolder = async (): Promise<void> => {
    try {
      const picked = await pickFolder()
      if (picked) scan([picked], !scanning)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const scanning = queue.length > 0
  const folders = [...new Set([...Object.keys(levels), ...queue])].filter(
    (p) => drives && !drives.some((d) => d.path === p)
  )

  const access = !allowed && (
    <Notice
      action={
        <Button
          size="sm"
          icon={<SettingsIcon />}
          label="Open Full Disk Access"
          onClick={() => void window.api.allowAll()}
        />
      }
    >
      Not counted without Full Disk Access: Desktop, Documents, Downloads and app data
    </Notice>
  )

  if (!level)
    return (
      <>
        <div className="flex min-h-11 items-center gap-3">
          <h1 className="m-0 mr-auto font-title text-[34px] leading-none font-extrabold tracking-[-0.03em]">
            Drives
          </h1>
          <Button label="Scan a folder" icon={<FolderIcon />} onClick={() => void scanFolder()} />
          {scanning ? (
            <Button label="Stop" icon={<XIcon />} onClick={() => void window.api.stopSizes()} />
          ) : (
            <Button
              label="Scan every drive"
              variant="primary"
              icon={<SearchIcon />}
              disabled={!drives?.length}
              onClick={() =>
                scan(
                  drives!.map((d) => d.path),
                  false
                )
              }
            />
          )}
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        {access}
        {!drives && !error && <Scene kind="search" title="Looking for drives" />}
        {drives?.length === 0 && <Scene kind="empty" title="No drives" />}
        <div className="flex flex-col gap-3 pb-8">
          {[
            ...(drives ?? []),
            ...folders.map((path) => ({ path, total: levels[path]?.size ?? 0, free: 0 }))
          ].map((d) => (
            <Drive
              key={d.path}
              drive={d}
              level={levels[d.path]}
              progress={scanning && progress?.root === d.path ? progress : null}
              waiting={queue.includes(d.path) && progress?.root !== d.path}
              open={() => {
                if (levels[d.path]) enter(levels[d.path])
                else scan([d.path], !scanning)
              }}
            />
          ))}
        </div>
      </>
    )

  const shown = view === 'folders' ? (kids[selected] ?? kids[folderOf(selected)] ?? level) : level
  const inside = shown.path.slice(level.root.length).split(/[\\/]/).filter(Boolean)
  const sepChar = level.root.includes('\\') ? '\\' : '/'
  const trail = [
    { label: driveLabel(level.root), path: level.root },
    ...inside.map((label, i) => ({
      label,
      path: level.root.replace(/[\\/]$/, '') + sepChar + inside.slice(0, i + 1).join(sepChar)
    }))
  ]
  const near = trail.slice(-3)
  return (
    <>
      <div className="flex min-h-11 items-center gap-3">
        <h1 className="m-0 mr-auto flex min-w-0 items-center gap-2 font-title text-[30px] leading-tight font-extrabold tracking-[-0.03em]">
          <button
            type="button"
            onClick={() => setLevel(null)}
            className="shrink-0 cursor-pointer text-muted transition-colors hover:text-accent"
          >
            Drives
          </button>
          {near.map((t, i) => (
            <span key={t.path} className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="shrink-0 text-muted">
                <NextIcon />
              </span>
              {i === near.length - 1 ? (
                <span className="truncate">{t.label}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelected(t.path)}
                  className="cursor-pointer truncate text-muted transition-colors hover:text-accent"
                >
                  {t.label}
                </button>
              )}
            </span>
          ))}
        </h1>
        <span className="shrink-0 text-[15px] font-bold text-muted tabular-nums">
          {formatBytes(shown.size)} · {shown.files.toLocaleString()} files
        </span>
        <Button label="Export" icon={<DownloadIcon />} onClick={save} />
        <Button
          label="Scan again"
          icon={<RefreshIcon />}
          onClick={() => {
            setLevel(null)
            scan([level.root], true)
          }}
        />
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {level.blocked > 0 && access}
      {level.size === 0 ? (
        <Scene kind="empty" title="Nothing here" />
      ) : (
        <>
          <div className="self-start">
            <Options
              name="Show"
              value={view}
              onChange={setView}
              options={[
                { id: 'folders', label: 'Folders', icon: <FolderIcon /> },
                { id: 'files', label: 'Biggest files', icon: <DriveIcon /> },
                { id: 'types', label: 'File types', icon: <RulesIcon /> }
              ]}
            />
          </div>
          {view === 'folders' && shown.size > 0 && (
            <Map level={shown} open={open} menu={(i) => void menu(i)} />
          )}
          {view === 'folders' && (
            <Panel className="mb-8 shrink-0">
              <SizeTree
                root={level.path}
                levels={kids}
                opened={opened}
                selected={selected}
                onToggle={toggle}
                onSelect={select}
                onMenu={(i) => void menu(i)}
                onDelete={(i) => void askDelete(i)}
              />
            </Panel>
          )}
          {view === 'files' && (
            <Suggestions
              list={offers?.level === level ? offers.list : null}
              on={ticked}
              freed={freed}
              binned={binned}
              onTick={(paths, v) =>
                setTicked((t) => {
                  const next = new Set(t)
                  for (const p of paths) {
                    if (v) next.add(p)
                    else next.delete(p)
                  }
                  return next
                })
              }
              onDelete={(items) =>
                setAsking({
                  items,
                  offered: true,
                  effects: [...new Set(items.map(effectOf).filter((e) => e !== undefined))]
                })
              }
            />
          )}
          {view === 'files' && (
            <Biggest
              items={report?.biggest ?? []}
              whole={level.size}
              onMenu={(i) => void menu(i)}
              onDelete={(i) => void askDelete(i)}
            />
          )}
          {view === 'types' && <Types types={report?.types ?? []} whole={level.size} />}
        </>
      )}
      {view === 'folders' && level.blocked > 0 && (
        <p className="m-0 pb-8 text-center text-[13px] text-muted">
          {level.blocked.toLocaleString()} locked folders not counted
        </p>
      )}
      {asking && (
        <AskDelete
          items={asking.items}
          effects={asking.effects}
          busy={busy}
          onNo={() => setAsking(null)}
          onYes={() => void remove(asking.items, asking.offered)}
        />
      )}
    </>
  )
}
