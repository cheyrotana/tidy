import { useState } from 'react'
import type { ActivityEntry, Status } from '../../../shared/types'
import type { Screen } from '../../../shared/ipc'
import {
  CheckIcon,
  FolderIcon,
  MoveIcon,
  OpenIcon,
  PauseIcon,
  PlayIcon,
  SearchIcon,
  SparkleIcon,
  UndoIcon
} from '../components/icons'
import { Button, Paper } from '../components/ui'
import {
  baseName,
  errorText,
  files,
  folderOf,
  timeAgo,
  undoLast,
  useLive,
  BIN,
  CTRL,
  isMac
} from '../lib'

function Task({
  title,
  big,
  line,
  action,
  icon,
  primary,
  onClick,
  guide
}: {
  title: string
  big: string
  line: string
  action: string
  icon: React.ReactNode
  primary?: boolean
  onClick: () => void
  guide?: string
}): React.JSX.Element {
  return (
    <div className="relative h-[168px]" data-guide={guide}>
      <div className="absolute top-0 left-3.5 h-5 w-28 rounded-t-lg bg-manila-mid" />
      <div className="absolute inset-x-0 top-3.5 bottom-0 flex flex-col rounded-[5px_9px_8px_8px] bg-gradient-to-b from-[#f5dc9c] to-manila-mid px-5 pt-4 pb-4 text-ink shadow-[0_12px_22px_rgba(0,0,0,.38)]">
        <div className="flex h-8 items-baseline gap-3">
          <h2 className="m-0 text-[18px] font-bold">{title}</h2>
          <span className="ml-auto font-type text-[24px] font-bold">{big}</span>
        </div>
        <p className="m-0 mt-1.5 max-w-[360px] text-[13.5px] leading-snug text-[#5a4a2a]">{line}</p>
        <div className="mt-auto">
          <Button variant={primary ? 'primary' : 'secondary'} icon={icon} onClick={onClick}>
            {action}
          </Button>
        </div>
      </div>
    </div>
  )
}

const short = (p: string): string => p.split(/[\\/]/).filter(Boolean).slice(-2).join(' › ')

function Recent({ e }: { e: ActivityEntry }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (job: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  const at = e.kind === 'moved' && e.to ? e.to : e.from
  const where =
    e.kind === 'moved' && e.to
      ? `into ${short(folderOf(e.to))}`
      : e.kind === 'duplicate'
        ? `an exact copy, so it went to the ${BIN}`
        : e.kind === 'trashed'
          ? `to the ${BIN}`
          : e.kind === 'failed'
            ? `could not be moved: ${e.error ?? ''}`
            : ''
  const renamed = e.kind === 'moved' && e.to && baseName(e.to) !== baseName(e.from)
  return (
    <li className="flex items-center gap-3 border-t border-paper-line py-2.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p
          className={`m-0 truncate text-[13.5px] font-semibold ${e.undoneAt ? 'line-through opacity-60' : ''}`}
        >
          {baseName(at)}
        </p>
        <p className="m-0 truncate text-[12px] text-ink-muted">
          {e.undoneAt ? 'put back where it was' : where}
          {renamed && ` · was “${baseName(e.from)}”`} · {timeAgo(e.at)}
        </p>
        {error && <p className="m-0 text-[12px] text-stamp">{error}</p>}
      </div>
      {e.kind === 'moved' && !e.undoneAt && (
        <span className="flex shrink-0 gap-1.5">
          <Button size="sm" icon={<OpenIcon />} onClick={() => void window.api.showInFolder(at)}>
            Open
          </Button>
          <Button
            size="sm"
            icon={<MoveIcon />}
            disabled={busy}
            aria-label="Put it somewhere else… (Tidy learns)"
            onClick={() =>
              void run(async () => {
                const folder = await window.api.pickFolder()
                if (folder) await window.api.refile(e.id, folder)
              })
            }
          >
            Move…
          </Button>
          <Button
            size="sm"
            icon={<UndoIcon />}
            disabled={busy}
            aria-label="Undo: put it back"
            onClick={() => void run(() => window.api.undo(e.id))}
          >
            Undo
          </Button>
        </span>
      )}
    </li>
  )
}

function UndoAll({ count }: { count: number }): React.JSX.Element | null {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.undoAll()
      setNote(
        `Put ${files(r.undone)} back where they were.${r.failed ? ` ${files(r.failed)} could not be put back.` : ''}`
      )
    } catch (e) {
      setNote(errorText(e))
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }
  return (
    <>
      {count > 0 && (
        <Button
          size="sm"
          icon={<UndoIcon />}
          label={`Undo everything (${files(count)})`}
          disabled={busy || asking}
          onClick={() => {
            setNote(null)
            setAsking(true)
          }}
        />
      )}
      {(asking || note) && (
        <div className="order-last flex basis-full items-center gap-2">
          <p role="status" className="m-0 flex-1 text-[12.5px] text-ink-muted">
            {busy
              ? 'Putting everything back…'
              : asking
                ? `Put ${files(count)} back where they came from? Automatic sorting leaves them alone afterwards. Files in the ${BIN} stay there.`
                : note}
          </p>
          {asking && (
            <>
              <Button size="sm" disabled={busy} onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void run()}>
                Yes, undo all
              </Button>
            </>
          )}
        </div>
      )}
    </>
  )
}

export default function Home({
  go,
  status,
  search,
  sortFolder
}: {
  go: (s: Screen) => void
  status: Status | null
  search: () => void
  sortFolder: () => void
}): React.JSX.Element {
  const [plans] = useLive(async () =>
    (await window.api.getSettings()).autoSort ? window.api.preview() : []
  )
  const [activity] = useLive(() => window.api.activity(40))
  const [found] = useLive(() => window.api.search(''))
  const waiting = plans?.filter((p) => p.kind !== 'none').length ?? 0
  const latest = activity?.find((e) => e.kind === 'moved' && !e.undoneAt)
  const lastBatch = latest?.batch
    ? (activity ?? []).filter((e) => e.batch === latest.batch && e.kind === 'moved' && !e.undoneAt)
        .length
    : 0
  const inbox = status?.inbox ?? 0
  const watched = [...(status?.watching ?? []), ...(status?.apps ?? [])].map(
    (p) => p.split(/[\\/]/).filter(Boolean).pop() ?? p
  )

  const togglePause = async (): Promise<void> => {
    const s = await window.api.getSettings()
    await window.api.saveSettings({ ...s, paused: !s.paused })
  }

  return (
    <div className="flex flex-col gap-5">
      <div data-guide="status" className="flex items-center gap-3 text-[14px]">
        <span
          className={`size-2.5 rounded-full ${!status || status.paused || !status.autoSort ? 'bg-steel' : status.problems.length ? 'bg-[#f0b44c]' : 'bg-go'}`}
        />
        <span>
          {!status
            ? ''
            : !status.autoSort
              ? 'Automatic sorting is off. Files move only when you press Sort.'
              : status.paused
                ? 'Tidy is paused. New files are left where they land.'
                : watched.length
                  ? `Tidy sorts new files in ${watched.join(', ')} as they arrive.`
                  : 'No folder is switched on. Choose one in Settings.'}
        </span>
        {!!status?.today.files && (
          <span className="text-desk-muted">{status.today.files} sorted today</span>
        )}
        <span className="ml-auto">
          {status?.autoSort && (
            <Button
              size="sm"
              icon={status.paused ? <PlayIcon /> : <PauseIcon />}
              onClick={() => void togglePause()}
            >
              {status.paused ? 'Resume' : 'Pause'}
            </Button>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        <Task
          guide="intray"
          title="Sort a folder"
          big=""
          line="Pick any folder. Tidy works out what each file is about and sorts it into named folders on the drive you choose."
          action="Choose a folder…"
          icon={<FolderIcon />}
          primary
          onClick={sortFolder}
        />
        {(status?.autoSort || inbox > 0) && (
          <Task
            title={inbox ? 'Waiting for your yes' : 'Sort what is waiting'}
            big={plans === null ? '…' : String(inbox || waiting)}
            line={
              inbox
                ? 'New files Tidy is holding until you say where they go.'
                : waiting
                  ? 'Files sitting in your watched folders. Tidy has a place for each; you check them first.'
                  : 'Nothing is waiting. New downloads are sorted as they arrive.'
            }
            action={inbox ? 'Check them' : waiting ? 'Sort them' : 'Look again'}
            icon={<CheckIcon />}
            primary={!!(inbox || waiting)}
            onClick={() => go(inbox ? 'inbox' : 'preview')}
          />
        )}
        <Task
          title="Free up space"
          big=""
          line="Exact copies, older versions of one document, empty folders and old installers."
          action="See what can go"
          icon={<SparkleIcon />}
          onClick={() => go('space')}
        />
        <Task
          title="Sort a whole drive"
          big=""
          line="Put everything on a drive into the folders it already has. Programs and code are left alone."
          action="Choose a drive…"
          icon={<FolderIcon />}
          onClick={() => go('drive')}
        />
        <Task
          title="Find a file"
          big={found ? found.indexed.toLocaleString() : ''}
          line={`By its name or by what is written inside. ${isMac ? '⌘⌥F' : 'Ctrl+Alt+F'} opens this from anywhere.`}
          action="Search"
          icon={<SearchIcon />}
          onClick={search}
        />
      </div>

      <Paper className="px-6 py-4" guide="justfiled">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 font-type text-[13px] font-bold tracking-wide uppercase">
            Recently sorted
          </h2>
          <UndoAll count={status?.undoable ?? 0} />
          {lastBatch > 1 && (
            <span className="ml-auto flex items-center gap-2">
              <span className="text-[12px] text-ink-muted">or press {CTRL}Z</span>
              <Button size="sm" icon={<UndoIcon />} onClick={() => void undoLast()}>
                Put back all {lastBatch}
              </Button>
            </span>
          )}
        </div>
        {activity && activity.length ? (
          <ul className="m-0 mt-2 list-none p-0">
            {activity.slice(0, 8).map((e) => (
              <Recent key={e.id} e={e} />
            ))}
          </ul>
        ) : (
          <p className="m-0 mt-2 text-[13.5px] text-ink-muted">
            Nothing yet. Files Tidy sorts show up here, each with Open, Move… and Undo.
          </p>
        )}
      </Paper>
    </div>
  )
}
