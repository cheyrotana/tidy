import { useEffect, useState } from 'react'
import type { DriveSpace, SizeItem, SizeLevel, SizeProgress } from '../../../shared/types'
import { categoryOf, splitName } from '../../../shared/classify'
import { FileTile, FolderGlyph } from '../components/FileTile'
import { DownIcon, NextIcon, OpenIcon, RefreshIcon, SearchIcon, XIcon } from '../components/icons'
import Scene from '../components/Scene'
import { Button, Notice, Panel, Spinner } from '../components/ui'
import { COLOR, folderColor } from '../fileColors'
import { baseName, errorText, formatBytes } from '../lib'
import { treemap } from '../treemap'

const MAP_W = 880
const MAP_H = 380
const BLOCKS = 16
const ROWS = 12
const REST = '#4f665c'

const driveLabel = (p: string): string => {
  const letter = /^([a-z]):\\?$/i.exec(p)?.[1]
  return letter ? `Drive ${letter.toUpperCase()}` : baseName(p)
}
const colorOf = (i: SizeItem): string =>
  i.folder ? folderColor(i.name) : COLOR[categoryOf(i.name, splitName(i.name).ext)]
const share = (part: number, whole: number): string => {
  const p = whole ? (part / whole) * 100 : 0
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`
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

export default function Sizes({
  onWorking
}: {
  onWorking: (working: boolean) => void
}): React.JSX.Element {
  const [drives, setDrives] = useState<DriveSpace[] | null>(null)
  const [levels, setLevels] = useState<Record<string, SizeLevel>>({})
  const [level, setLevel] = useState<SizeLevel | null>(null)
  const [progress, setProgress] = useState<SizeProgress | null>(null)
  const [queue, setQueue] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  useEffect(() => {
    let live = true
    window.api.driveSpace().then(
      (d) => {
        if (!live) return
        setDrives(d)
        for (const { path } of d)
          void window.api
            .openSize(path)
            .then((l) => live && l && setLevels((m) => ({ ...m, [path]: l })))
      },
      (e) => live && setError(errorText(e))
    )
    const off = window.api.onSizeProgress(setProgress)
    return () => {
      live = false
      off()
      void window.api.stopSizes()
    }
  }, [])
  useEffect(() => {
    onWorking(!!level)
    return () => onWorking(false)
  }, [level, onWorking])

  const scan = async (roots: string[], show: boolean): Promise<void> => {
    setError(null)
    try {
      for (const [i, root] of roots.entries()) {
        setQueue(roots.slice(i))
        setProgress({ root, files: 0, bytes: 0, folder: root })
        const l = await window.api.scanSizes(root)
        setLevels((m) => ({ ...m, [root]: l }))
        if (show) setLevel(l)
      }
    } catch (e) {
      if (!/abort/i.test(errorText(e))) setError(errorText(e))
    } finally {
      setQueue([])
      setProgress(null)
    }
  }
  const go = async (path: string): Promise<void> => {
    try {
      const l = await window.api.openSize(path)
      setAll(false)
      if (l) setLevel(l)
      document.querySelector('main')?.scrollTo(0, 0)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const open = (i: SizeItem): void => void (i.folder ? go(i.path) : window.api.showInFolder(i.path))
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
                void scan(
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
              waiting={scanning && progress?.root !== d.path}
              open={() => (levels[d.path] ? void go(d.path) : void scan([d.path], true))}
            />
          ))}
        </div>
      </>
    )

  const inside = level.path.slice(level.root.length).split(/[\\/]/).filter(Boolean)
  const sepChar = level.path.includes('\\') ? '\\' : '/'
  const trail = [
    { label: driveLabel(level.root), path: level.root },
    ...inside.map((label, i) => ({
      label,
      path: level.root.replace(/[\\/]$/, '') + sepChar + inside.slice(0, i + 1).join(sepChar)
    }))
  ]
  const near = trail.slice(-3)
  const biggest = level.items[0]?.size || 1
  const rows = level.items.slice(0, all ? undefined : ROWS)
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
                  onClick={() => void go(t.path)}
                  className="cursor-pointer truncate text-muted transition-colors hover:text-accent"
                >
                  {t.label}
                </button>
              )}
            </span>
          ))}
        </h1>
        <span className="shrink-0 text-[15px] font-bold text-muted tabular-nums">
          {formatBytes(level.size)} · {level.files.toLocaleString()} files
        </span>
        <Button
          label="Scan again"
          icon={<RefreshIcon />}
          onClick={() => {
            setLevel(null)
            void scan([level.root], true)
          }}
        />
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {level.size === 0 ? (
        <Scene kind="empty" title="Nothing here" />
      ) : (
        <Map level={level} open={open} />
      )}
      {!!level.items.length && (
        <Panel className="mb-8 shrink-0">
          {rows.map((i) => (
            <div
              key={i.path}
              className="flex items-center gap-3 border-b border-line py-2 pr-3 pl-4 last:border-b-0"
            >
              <button
                type="button"
                aria-label={`${i.folder ? 'Look inside' : 'Show'} ${i.name}`}
                onClick={() => open(i)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-left"
              >
                <span className="flex w-[30px] shrink-0 justify-center">
                  {i.folder ? <FolderGlyph size={30} name={i.name} /> : <FileTile name={i.name} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold">{i.name}</span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-field">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${(i.size / biggest) * 100}%`, background: colorOf(i) }}
                    />
                  </span>
                </span>
                <span className="w-24 shrink-0 text-right text-[15px] font-bold tabular-nums">
                  {formatBytes(i.size)}
                  <span className="block text-[12.5px] font-medium text-muted">
                    {share(i.size, level.size)}
                  </span>
                </span>
              </button>
              <Button
                size="sm"
                icon={<OpenIcon />}
                label="Show in folder"
                onClick={() => void window.api.showInFolder(i.path)}
              />
            </div>
          ))}
          {!all && level.items.length > ROWS && (
            <button
              type="button"
              aria-label="Show more"
              data-tip={`${level.items.length - ROWS} more`}
              onClick={() => setAll(true)}
              className="flex w-full cursor-pointer justify-center py-3 text-muted transition-colors hover:text-accent"
            >
              <DownIcon />
            </button>
          )}
        </Panel>
      )}
      {level.blocked > 0 && (
        <p className="m-0 pb-8 text-center text-[13px] text-muted">
          {level.blocked.toLocaleString()} locked folders not counted
        </p>
      )}
    </>
  )
}
