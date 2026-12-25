import { useEffect, useRef, useState } from 'react'
import type { BrowseItem, BrowseLevel } from '../../../shared/types'
import { browsing, closeBrowser, type Browsing } from '../browsing'
import { baseName, driveLabel, errorText, formatBytes, isMac, samePath, timeAgo } from '../lib'
import { DriveGlyph, FileTile, FolderGlyph } from './FileTile'
import {
  BackIcon,
  CheckIcon,
  DownIcon,
  NextIcon,
  OpenIcon,
  PlayIcon,
  PlusIcon,
  UpIcon,
  XIcon
} from './icons'
import { One } from './Look'
import Scene from './Scene'
import { Button, Input, Spinner } from './ui'

const PAGE = 200
const CRUMBS = 3

const foldersOnly = (l: BrowseLevel): BrowseLevel => ({
  ...l,
  at: null,
  items: l.items.filter((i) => i.folder)
})

const label = (p: string): string =>
  /^[a-z]:\\?$/i.test(p) || p === '/' ? driveLabel(p) : baseName(p)

export default function Browser(): React.JSX.Element | null {
  const now = browsing.use()
  return now && <Files key={now.path} {...now} />
}

function Files({ path, places, onPick }: Browsing): React.JSX.Element {
  const [visits, setVisits] = useState([path])
  const [level, setLevel] = useState<BrowseLevel | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [show, setShow] = useState(PAGE)
  const [error, setError] = useState<string | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [before] = useState(() => document.activeElement)
  const list = useRef<HTMLUListElement>(null)
  const target = visits[visits.length - 1]
  const picking = !!onPick

  useEffect(() => {
    let alive = true
    window.api.browse(target).then(
      (l) => {
        if (!alive) return
        const shown = picking ? foldersOnly(l) : l
        setLevel(shown)
        setSelected(shown.at)
        setShow(Math.max(PAGE, shown.items.findIndex((i) => i.path === shown.at) + PAGE))
        setError(null)
      },
      (e) => alive && setError(errorText(e))
    )
    const off = window.api.onChange(
      () =>
        void window.api.browse(target).then(
          (l) => alive && setLevel(picking ? foldersOnly(l) : l),
          () => {}
        )
    )
    return () => {
      alive = false
      off()
    }
  }, [target, picking])

  const folder = level?.folder
  useEffect(() => {
    const row = list.current?.querySelector('[aria-current=true]')
    if (row) row.scrollIntoView({ block: 'center' })
    else list.current?.scrollTo(0, 0)
  }, [folder])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closeBrowser()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(
    () => () => {
      if (before instanceof HTMLElement) before.focus()
    },
    [before]
  )

  const go = (to: string): void => setVisits((v) => [...v, to])
  const openFile = (file: string): void =>
    void window.api.openFile(file).then(
      () => setError(null),
      (e) => setError(errorText(e))
    )
  const systemPick = async (): Promise<void> => {
    const picked = await window.api.pickFolder()
    if (picked) closeBrowser(picked)
  }
  const choose = async (folder: string): Promise<void> => {
    try {
      closeBrowser(await window.api.choose(folder))
    } catch (e) {
      setError(errorText(e))
    }
  }
  const make = async (): Promise<void> => {
    try {
      go(await window.api.makeFolder(level!.folder, naming ?? ''))
      setNaming(null)
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const press = (i: BrowseItem): void => (i.folder ? go(i.path) : setSelected(i.path))

  const trail = level?.trail ?? []
  const file = level?.items.find((i) => i.path === selected && !i.folder)
  const left = (level?.items.length ?? 0) - show
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={onPick ? 'Choose a folder' : 'Files'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && closeBrowser()}
    >
      <div className="flex h-[80vh] w-[min(1000px,94vw)] flex-col overflow-hidden rounded-2xl border border-edge bg-panel shadow-[0_24px_60px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-2 border-b border-line p-3.5">
          <Button
            size="sm"
            icon={<BackIcon />}
            label="Back"
            disabled={visits.length < 2}
            onClick={() => setVisits((v) => v.slice(0, -1))}
          />
          <Button
            size="sm"
            icon={<UpIcon />}
            label="Up one folder"
            disabled={trail.length < 2}
            onClick={() => go(trail[trail.length - 2])}
          />
          <h2 className="m-0 mr-auto flex min-w-0 items-center gap-1.5 px-2 text-[16px] font-bold">
            {trail.slice(-CRUMBS).map((p, i, near) => (
              <span key={p} className="flex min-w-0 items-center gap-1.5">
                {i > 0 && (
                  <span aria-hidden="true" className="shrink-0 text-muted">
                    <NextIcon />
                  </span>
                )}
                {i === near.length - 1 ? (
                  <span className="truncate">{label(p)}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => go(p)}
                    className="cursor-pointer truncate text-muted transition-colors hover:text-accent"
                  >
                    {label(p)}
                  </button>
                )}
              </span>
            ))}
          </h2>
          <Button
            size="sm"
            icon={<OpenIcon />}
            label={`${onPick ? 'Choose' : 'Open'} in ${isMac ? 'Finder' : 'File Explorer'}`}
            disabled={!level && !onPick}
            onClick={() =>
              void (onPick ? systemPick() : window.api.showInFolder(file?.path ?? level!.folder))
            }
          />
          <Button
            size="sm"
            icon={<XIcon />}
            label="Close"
            autoFocus
            onClick={() => closeBrowser()}
          />
        </div>
        {error && (
          <p role="alert" className="m-0 border-b border-line px-5 py-2 text-[13px] text-bad">
            {error}
          </p>
        )}
        <div className="flex min-h-0 flex-1">
          {places && (
            <ul
              aria-label="Places"
              className="m-0 w-[210px] shrink-0 list-none overflow-y-auto border-r border-line p-2"
            >
              {places.map((p) => {
                const here = !!level && samePath(p, level.folder)
                return (
                  <li key={p}>
                    <button
                      type="button"
                      aria-current={here}
                      onClick={() => go(p)}
                      className={`flex h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-[14px] font-semibold ${
                        here ? 'bg-raise-hi' : 'hover:bg-raise'
                      }`}
                    >
                      <span className="flex w-6 shrink-0 justify-center">
                        {/^(drive|macintosh)/i.test(label(p)) || p.startsWith('/Volumes/') ? (
                          <DriveGlyph />
                        ) : (
                          <FolderGlyph size={22} name={label(p)} />
                        )}
                      </span>
                      <span className="truncate">{label(p)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {!level && !error && (
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          )}
          {level?.items.length === 0 && (
            <div className="flex flex-1 items-center justify-center">
              <Scene bare kind="empty" title="Nothing here" />
            </div>
          )}
          {!!level?.items.length && (
            <ul
              ref={list}
              aria-label={label(level.folder)}
              className="m-0 min-w-0 flex-1 list-none overflow-y-auto p-2"
            >
              {level.items.slice(0, show).map((i) => (
                <li key={i.path}>
                  <button
                    type="button"
                    aria-current={i.path === selected}
                    onClick={() => press(i)}
                    onDoubleClick={() => !i.folder && openFile(i.path)}
                    className={`flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left ${
                      i.path === selected ? 'bg-raise-hi' : 'hover:bg-raise'
                    }`}
                  >
                    <span className="flex w-6 shrink-0 justify-center">
                      {i.folder ? (
                        <FolderGlyph size={24} name={i.name} />
                      ) : (
                        <FileTile name={i.name} size={22} />
                      )}
                    </span>
                    <span
                      className={`min-w-0 flex-1 truncate text-[14px] ${i.folder ? 'font-bold' : 'font-medium'}`}
                    >
                      {i.name}
                    </span>
                    {!file && (
                      <span className="shrink-0 text-[12.5px] text-muted tabular-nums">
                        {i.mtimeMs ? timeAgo(i.mtimeMs) : ''}
                      </span>
                    )}
                    <span className="w-16 shrink-0 text-right text-[12.5px] text-muted tabular-nums">
                      {i.folder ? '' : formatBytes(i.size)}
                    </span>
                  </button>
                </li>
              ))}
              {left > 0 && (
                <li>
                  <button
                    type="button"
                    aria-label="Show more"
                    data-tip={`${left.toLocaleString()} more`}
                    onClick={() => setShow(show + PAGE)}
                    className="flex w-full cursor-pointer justify-center py-2 text-muted hover:text-accent"
                  >
                    <DownIcon />
                  </button>
                </li>
              )}
            </ul>
          )}
          {file && (
            <aside className="flex w-[42%] shrink-0 flex-col items-center gap-4 overflow-y-auto border-l border-line p-5">
              <div className="flex w-full">
                <One key={file.path} path={file.path} />
              </div>
              <Button
                variant="primary"
                icon={<PlayIcon />}
                label="Open the file"
                onClick={() => openFile(file.path)}
              />
            </aside>
          )}
        </div>
        {onPick && (
          <div className="flex items-center gap-2.5 border-t border-line bg-raise py-2.5 pr-2.5 pl-5">
            {naming === null ? (
              <>
                <span className="mr-auto truncate text-[15px] font-bold">
                  {level && label(level.folder)}
                </span>
                <Button
                  icon={<PlusIcon />}
                  label="New folder"
                  disabled={!level}
                  onClick={() => setNaming('')}
                />
                <Button
                  variant="primary"
                  icon={<CheckIcon />}
                  label={level ? `Choose ${label(level.folder)}` : 'Choose'}
                  disabled={!level}
                  onClick={() => void choose(level!.folder)}
                />
              </>
            ) : (
              <>
                <Input
                  autoFocus
                  aria-label="Name of the new folder"
                  className="mr-auto max-w-[360px]"
                  value={naming}
                  onChange={(e) => setNaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void make()
                    if (e.key !== 'Escape') return
                    e.stopPropagation()
                    setNaming(null)
                  }}
                />
                <Button icon={<XIcon />} label="Cancel" onClick={() => setNaming(null)} />
                <Button
                  variant="primary"
                  icon={<CheckIcon />}
                  label="Make the folder"
                  disabled={!naming.trim()}
                  onClick={() => void make()}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
