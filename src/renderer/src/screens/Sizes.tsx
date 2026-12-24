import { useEffect, useState } from 'react'
import type {
  DriveSpace,
  SizeItem,
  SizeLevel,
  SizeProgress,
  SizeReport
} from '../../../shared/types'
import { FileTile } from '../components/FileTile'
import {
  FolderIcon,
  NextIcon,
  OpenIcon,
  RefreshIcon,
  RulesIcon,
  SearchIcon,
  SparkleIcon,
  XIcon
} from '../components/icons'
import Scene from '../components/Scene'
import SizeTree from '../components/SizeTree'
import { Button, Notice, Options, Panel, Spinner } from '../components/ui'
import { folderColor } from '../fileColors'
import { baseName, errorText, folderOf, formatBytes } from '../lib'
import { scanSizes, useSizeScan } from '../sizeScan'
import { colorOf, share } from '../sizes'
import { treemap } from '../treemap'

const MAP_W = 880
const MAP_H = 190
const BLOCKS = 16
const REST = '#4f665c'

const driveLabel = (p: string): string => {
  const letter = /^([a-z]):\\?$/i.exec(p)?.[1]
  return letter ? `Drive ${letter.toUpperCase()}` : baseName(p)
}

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
            : `${formatBytes(used)} of ${formatBytes(drive.total)}`}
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
  open
}: {
  level: SizeLevel
  open: (i: SizeItem) => void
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

function Biggest({ items, whole }: { items: SizeItem[]; whole: number }): React.JSX.Element {
  return (
    <>
      {items.map((i) => (
        <div
          key={i.path}
          className="flex items-center gap-4 border-b border-line py-2 pr-3 pl-4 last:border-b-0"
        >
          <FileTile name={i.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold">{i.name}</span>
            <span className="block truncate text-[12.5px] text-muted">{folderOf(i.path)}</span>
          </span>
          <span className="w-24 shrink-0 text-right text-[13px] text-muted tabular-nums">
            {new Date(i.mtimeMs).toLocaleDateString()}
          </span>
          <span className="w-20 shrink-0 text-right text-[15px] font-bold tabular-nums">
            {formatBytes(i.size)}
            <span className="block text-[12.5px] font-medium text-muted">
              {share(i.size, whole)}
            </span>
          </span>
          <Button
            size="sm"
            icon={<OpenIcon />}
            label="Show in folder"
            onClick={() => void window.api.showInFolder(i.path)}
          />
        </div>
      ))}
    </>
  )
}

function Types({ types, whole }: { types: SizeReport['types']; whole: number }): React.JSX.Element {
  const top = types[0]?.size || 1
  return (
    <>
      {types.slice(0, 100).map((t) => {
        const name = t.ext ? `.${t.ext}` : 'No type'
        return (
          <div
            key={t.ext}
            className="flex items-center gap-4 border-b border-line px-4 py-2.5 text-[14px] tabular-nums last:border-b-0"
          >
            <b className="w-28 shrink-0 truncate">{name}</b>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-field">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(t.size / top) * 100}%`,
                  background: colorOf({ name: `x.${t.ext}`, folder: false })
                }}
              />
            </span>
            <span className="w-28 shrink-0 text-right text-muted">
              {t.files.toLocaleString()} {t.files === 1 ? 'file' : 'files'}
            </span>
            <span className="w-12 shrink-0 text-right text-muted">{share(t.size, whole)}</span>
            <b className="w-20 shrink-0 text-right">{formatBytes(t.size)}</b>
          </div>
        )
      })}
    </>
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
  const error = failed ?? scanError
  const [view, setView] = useState<'folders' | 'files' | 'types'>('folders')
  const [report, setReport] = useState<SizeReport | null>(null)
  const [kids, setKids] = useState<Record<string, SizeLevel>>({})
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState('')

  useEffect(() => {
    window.api.driveSpace().then(setDrives, (e) => setError(errorText(e)))
  }, [])
  const enter = (l: SizeLevel): void => {
    setLevel(l)
    setKids({ [l.path]: l })
    setOpened(new Set())
    setSelected(l.path)
    setView('folders')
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
      const l = await window.api.openSize(path)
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
  const open = (i: SizeItem): void =>
    void (i.folder ? reveal(i.path) : window.api.showInFolder(i.path))
  const scanning = queue.length > 0

  if (!level)
    return (
      <>
        <div className="flex min-h-11 items-center gap-3">
          <h1 className="m-0 mr-auto font-title text-[34px] leading-none font-extrabold tracking-[-0.03em]">
            Drives
          </h1>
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
        {!drives && !error && <Scene kind="search" title="Looking for drives" />}
        {drives?.length === 0 && <Scene kind="empty" title="No drives" />}
        <div className="flex flex-col gap-3 pb-8">
          {drives?.map((d) => (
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
                { id: 'files', label: 'Biggest files', icon: <SparkleIcon /> },
                { id: 'types', label: 'File types', icon: <RulesIcon /> }
              ]}
            />
          </div>
          {view === 'folders' && shown.size > 0 && <Map level={shown} open={open} />}
          <Panel className="mb-8 shrink-0">
            {view === 'folders' && (
              <SizeTree
                root={level.path}
                levels={kids}
                opened={opened}
                selected={selected}
                onToggle={toggle}
                onSelect={select}
              />
            )}
            {view === 'files' && <Biggest items={report?.biggest ?? []} whole={level.size} />}
            {view === 'types' && <Types types={report?.types ?? []} whole={level.size} />}
          </Panel>
        </>
      )}
      {level.blocked > 0 && (
        <p className="m-0 pb-8 text-center text-[13px] text-muted">
          {level.blocked.toLocaleString()} locked folders not counted
        </p>
      )}
    </>
  )
}
