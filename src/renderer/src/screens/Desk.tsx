import { useMemo, useState } from 'react'
import type { Screen } from '../../../shared/ipc'
import type { ActivityEntry, Plan, Shelf } from '../../../shared/types'
import { BackIcon, EyeIcon, FolderIcon, OpenIcon, UndoIcon } from '../components/icons'
import {
  Button,
  DeskTitle,
  Folder,
  Hand,
  Paper,
  SheetHead,
  Spinner,
  Sticky
} from '../components/ui'
import {
  baseName,
  errorText,
  files,
  folderOf,
  formatBytes,
  pathParts,
  samePath,
  shelfOf,
  timeAgo,
  useKnown,
  useLive
} from '../lib'

const BIN = '__bin'

/** One line on a receipt or in an open folder, with its Undo. */
function LogLine({
  e,
  where,
  wide
}: {
  e: ActivityEntry
  where: string
  wide?: boolean
}): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const undo = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await window.api.undo(e.id)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  const elsewhere = async (): Promise<void> => {
    const folder = await window.api.pickFolder()
    if (!folder) return
    setBusy(true)
    setError(null)
    try {
      await window.api.refile(e.id, folder)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  const name = baseName(e.to && e.kind === 'moved' ? e.to : e.from)
  const renamed = e.kind === 'moved' && e.to && baseName(e.to) !== baseName(e.from)

  let action: React.ReactNode = null
  if (e.undoneAt) action = <Hand className="!text-[16px]">put back</Hand>
  else if (e.kind === 'moved')
    action = (
      <span className="flex gap-1.5">
        <Button
          size="sm"
          icon={<FolderIcon />}
          label="Put it somewhere else… (Tidy learns)"
          onClick={() => void elsewhere()}
          disabled={busy}
        />
        <Button
          size="sm"
          icon={<UndoIcon />}
          label="Undo: put it back"
          onClick={() => void undo()}
          disabled={busy}
        />
      </span>
    )
  else if (e.kind === 'failed')
    action = (
      <Hand tone="stamp" className="!text-[16px]">
        couldn’t
      </Hand>
    )

  return (
    <li className="flex items-start gap-3 border-b border-paper-line py-2 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div
          className={`truncate text-[13.5px] ${e.undoneAt ? 'text-ink-muted line-through' : ''}`}
          title={name}
        >
          {name}
        </div>
        <div className="truncate font-type text-[12px] text-ink-muted">
          {where}
          {wide && ` · ${timeAgo(e.at)}`}
          {renamed && ` · was “${baseName(e.from)}”`}
        </div>
        {e.kind === 'failed' && <div className="text-[12px] text-stamp">{e.error}</div>}
        {error && <div className="text-[12px] text-stamp">{error}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-4 pt-0.5">
        {wide && e.kind === 'moved' && !e.undoneAt && (
          <Button
            size="sm"
            icon={<FolderIcon />}
            onClick={() => void window.api.showInFolder(e.to!)}
            label="Show in folder"
          />
        )}
        {action}
      </div>
    </li>
  )
}

function whereLabel(e: ActivityEntry): string {
  if (e.undoneAt) return `back in ${baseName(folderOf(e.from))}`
  if (e.kind === 'duplicate') return 'a copy, so binned'
  if (e.kind === 'trashed') return '→ Recycle Bin'
  if (e.kind === 'failed') return 'left alone'
  return e.to ? `→ ${baseName(shelfOf(e.to))}` : ''
}

/** Files waiting in the watched folders, as papers in a wire tray. */
function InTray({
  plans,
  go
}: {
  plans: Plan[] | null
  go: (s: Screen) => void
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const moves = plans?.filter((p) => p.kind === 'move') ?? []
  const downloading =
    plans?.filter((p) => p.kind === 'none' && p.reason === 'Still downloading') ?? []
  const shown = moves.slice(0, 3).map((p) => p.file.name)

  const fileThem = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.api.apply(moves)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-guide="intray">
      <div className="mb-6 flex items-baseline justify-between">
        <h2 className="m-0 text-[15px] font-semibold">In-tray</h2>
        <span className="text-[12.5px] text-desk-muted">waiting in your watched folders</span>
      </div>
      <div className="relative h-[176px] rounded-b-[10px] border-[3px] border-t-0 border-[#9aa6ad] bg-black/20">
        {plans === null ? (
          <div className="flex h-full items-center justify-center text-desk-muted">
            <Spinner />
          </div>
        ) : moves.length + downloading.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
            <Hand tone="desk" className="!text-[24px]">
              Empty. Nice.
            </Hand>
            <span className="text-[12.5px] text-desk-muted">
              New downloads land here for a moment, then go into their folder.
            </span>
          </div>
        ) : (
          <>
            {moves.length > 1 && (
              <div className="paper absolute top-[-14px] right-[22px] left-[18px] h-[120px] rotate-[-2.5deg]" />
            )}
            {moves.length > 2 && (
              <div className="paper absolute top-[-8px] right-[16px] left-[24px] h-[120px] rotate-[1.5deg]" />
            )}
            <div className="paper absolute top-[-2px] right-5 left-5 px-4 py-3 font-type text-[13px] leading-[1.75]">
              {shown.map((n) => (
                <div key={n} className="truncate">
                  {n}
                </div>
              ))}
              {moves.length > shown.length && (
                <Hand className="!text-[17px]">+ {moves.length - shown.length} more</Hand>
              )}
              {downloading.slice(0, 1).map((p) => (
                <div key={p.file.path} className="truncate text-ink-muted">
                  {p.file.name.replace(/\.(crdownload|part|partial|download|opdownload)$/i, '')}{' '}
                  <Hand tone="stamp" className="!text-[16px]">
                    still downloading…
                  </Hand>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="absolute inset-x-[-3px] bottom-[-3px] h-5 rounded-b-[10px] border-[3px] border-t-0 border-[#9aa6ad] bg-[#56636a]" />
      </div>
      <div className="mt-3.5 flex gap-2.5">
        {moves.length ? (
          <>
            <Button
              variant="primary"
              className="flex-1"
              disabled={busy}
              icon={busy ? <Spinner /> : <FolderIcon />}
              onClick={() => void fileThem()}
            >
              {moves.length === 1 ? 'File it' : `File ${moves.length} papers`}
            </Button>
            <Button icon={<EyeIcon />} onClick={() => go('preview')}>
              Look first
            </Button>
          </>
        ) : (
          <Button className="flex-1" icon={<EyeIcon />} onClick={() => go('preview')}>
            Look through my folders
          </Button>
        )}
      </div>
    </div>
  )
}

/** An opened folder: what Tidy put in it, on paper inside the manila. */
function OpenFolder({
  shelf,
  entries,
  onClose
}: {
  shelf: Shelf | 'bin'
  entries: ActivityEntry[]
  onClose: () => void
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const isBin = shelf === 'bin'
  const title = isBin ? 'Copies (bin)' : shelf.name
  const list = entries.filter((e) =>
    isBin
      ? e.kind === 'duplicate' || e.kind === 'trashed'
      : e.kind === 'moved' && e.to && samePath(shelfOf(e.to), shelf.path)
  )
  return (
    <div className="rounded-[6px_12px_10px_10px] bg-gradient-to-b from-[#f5dc9c] to-[#e2bd6c] p-5 shadow-[0_14px_26px_rgba(0,0,0,.4)]">
      <div className="mb-4 flex items-center gap-3 text-ink">
        <Button size="sm" icon={<BackIcon />} onClick={onClose}>
          All folders
        </Button>
        <h2 className="m-0 font-type text-[20px] font-bold">{title}</h2>
        <span className="truncate text-[13px] text-ink-muted">
          {isBin
            ? 'Exact copies and old files Tidy sent to the Recycle Bin'
            : pathParts(shelf.path, known).join(' › ')}
        </span>
        {!isBin && (
          <Button
            size="sm"
            icon={<OpenIcon />}
            className="ml-auto"
            onClick={() => void window.api.showInFolder(shelf.path)}
          >
            Open in Explorer
          </Button>
        )}
      </div>
      <Paper className="px-6 py-4">
        <SheetHead
          title={isBin ? 'Binned' : 'Filed here by Tidy'}
          aside={
            isBin ? 'restore them from the Recycle Bin' : `${files(shelf.files)} in the folder now`
          }
        />
        {list.length === 0 ? (
          <p className="py-6 text-center text-ink-muted">Nothing yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {list.slice(0, 200).map((e) => (
              <LogLine
                key={e.id}
                e={e}
                where={
                  isBin
                    ? `${formatBytes(e.size)} freed`
                    : `from ${pathParts(folderOf(e.from), known).slice(-1)[0]}`
                }
                wide
              />
            ))}
          </ul>
        )}
      </Paper>
    </div>
  )
}

export default function Desk({ go }: { go: (s: Screen) => void }): React.JSX.Element {
  const [status] = useLive(() => window.api.status())
  const [shelves] = useLive(() => window.api.shelves())
  const [activity] = useLive(() => window.api.activity(2000))
  const [plans] = useLive(() => window.api.preview())
  const known = useKnown()?.folders ?? null
  const [open, setOpen] = useState<string | null>(null)

  const binned = useMemo(
    () =>
      activity?.filter((e) => (e.kind === 'duplicate' || e.kind === 'trashed') && !e.undoneAt) ??
      [],
    [activity]
  )
  const openShelf = open === BIN ? 'bin' : shelves?.find((s) => samePath(s.path, open ?? ''))

  const summary = status
    ? `${status.today.files} filed today · ${status.week.files} this week` +
      (status.week.duplicateBytes
        ? ` · ${formatBytes(status.week.duplicateBytes)} of copies binned`
        : '')
    : ' '

  return (
    <>
      {status?.problems.map((p) => (
        <Sticky key={p.folder} tone="pink">
          Can’t watch <b>{pathParts(p.folder, known).join(' › ')}</b>: {p.error}. Tidy keeps trying
          every 30 seconds.
        </Sticky>
      ))}

      <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-9">
        <section className="min-w-0">
          {openShelf && activity ? (
            <OpenFolder shelf={openShelf} entries={activity} onClose={() => setOpen(null)} />
          ) : (
            <>
              <DeskTitle title="Your folders">{summary}</DeskTitle>
              <div
                data-guide="folders"
                className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-6"
              >
                {shelves === null ? null : shelves.length === 0 ? (
                  <>
                    <Folder empty name="PDFs go here" count="" />
                    <Folder empty name="Installers here" count="" tab={1} />
                    <Folder empty name="Screenshots here" count="" tab={2} />
                  </>
                ) : (
                  shelves.map((s, i) => (
                    <Folder
                      key={s.path}
                      name={s.name}
                      count={files(s.files)}
                      tab={(i % 3) as 0 | 1 | 2}
                      onClick={() => setOpen(s.path)}
                    />
                  ))
                )}
                {binned.length > 0 && (
                  <Folder
                    look="bin"
                    name="Copies (bin)"
                    count={`${formatBytes(binned.reduce((n, e) => n + e.size, 0))} freed`}
                    tab={((shelves?.length ?? 0) % 3) as 0 | 1 | 2}
                    onClick={() => setOpen(BIN)}
                  />
                )}
              </div>
              {shelves?.length === 0 && (
                <p className="mt-4 text-[13.5px] text-desk-muted">
                  Folders show up here as Tidy files things. Download something, or file what’s in
                  the in-tray.
                </p>
              )}
            </>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-6">
          <InTray plans={plans} go={go} />
          <Paper className="px-[18px] py-4" guide="justfiled">
            <SheetHead
              title="Just filed"
              aside={new Date()
                .toLocaleDateString([], { day: 'numeric', month: 'short' })
                .toUpperCase()}
            />
            {activity === null ? null : activity.length === 0 ? (
              <p className="py-5 text-center text-[13px] text-ink-muted">Nothing filed yet.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {activity.slice(0, 8).map((e) => (
                  <LogLine key={e.id} e={e} where={whereLabel(e)} />
                ))}
              </ul>
            )}
            <p className="mt-2 text-[12px] text-ink-muted">
              Undo puts a file back, and Tidy leaves it there.
            </p>
          </Paper>
        </aside>
      </div>
    </>
  )
}
