import { useEffect, useMemo, useState } from 'react'
import type { ActivityEntry, DriveProgress, DriveScan, Plan } from '../../../shared/types'
import type { Screen } from '../../../shared/ipc'
import { CheckIcon, FolderIcon, UndoIcon } from '../components/icons'
import {
  Button,
  Checkbox,
  DeskTitle,
  Hand,
  Paper,
  SheetHead,
  Spinner,
  Sticky
} from '../components/ui'
import { errorText, useLive } from '../lib'

type Move = Extract<Plan, { kind: 'move' }>

const SHOWN = 6

/** A path shown from the drive down: D:\School\Year-4\Labs → School › Year-4 › Labs. */
function under(root: string, p: string): string {
  const r = root.replace(/[\\/]+$/, '')
  const rel = p.toLowerCase().startsWith(r.toLowerCase()) ? p.slice(r.length) : p
  return (
    rel
      .split(/[\\/]+/)
      .filter(Boolean)
      .join(' › ') || root
  )
}
const dirOf = (p: string): string => p.replace(/[\\/][^\\/]*$/, '')

/** Sort a whole drive: look through it, show every move, then file the ones the user keeps. */
export default function DriveSort({ go }: { go: (s: Screen) => void }): React.JSX.Element {
  const [scan, setScan] = useState<DriveScan | null>(null)
  const [busy, setBusy] = useState<DriveProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [status] = useLive(() => window.api.status())
  const autoSort = !!status?.autoSort
  const [wantWatch, setWatch] = useState(true)
  const watch = autoSort && wantWatch
  const [filing, setFiling] = useState(false)
  const [done, setDone] = useState<ActivityEntry[] | null>(null)
  const [showSkipped, setShowSkipped] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [undone, setUndone] = useState<{ undone: number; failed: number } | null>(null)
  const batch = done?.find((d) => d.batch)?.batch

  const undoAll = async (): Promise<void> => {
    if (!batch) return
    setUndoing(true)
    try {
      setUndone(await window.api.undoBatch(batch))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setUndoing(false)
    }
  }

  useEffect(() => window.api.onDriveProgress((p) => setBusy(p)), [])

  const start = async (): Promise<void> => {
    const root = await window.api.pickFolder()
    if (!root) return
    setError(null)
    setScan(null)
    setDone(null)
    setUndone(null)
    setOff(new Set())
    setBusy({ stage: 'looking', count: 0 })
    try {
      setScan(await window.api.scanDrive(root))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const groups = useMemo(() => {
    const by = new Map<string, Move[]>()
    for (const p of scan?.plans ?? []) {
      if (p.kind !== 'move') continue
      const d = dirOf(p.to)
      by.set(d, [...(by.get(d) ?? []), p])
    }
    return [...by.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [scan])
  const chosen = groups.flatMap(([, ms]) => ms).filter((m) => !off.has(m.file.path))

  const toggle = (paths: string[], on: boolean): void => {
    const next = new Set(off)
    for (const p of paths) {
      if (on) next.delete(p)
      else next.add(p)
    }
    setOff(next)
  }

  const file = async (): Promise<void> => {
    if (!scan) return
    setFiling(true)
    try {
      setDone(await window.api.apply(chosen))
      if (watch) {
        const s = await window.api.getSettings()
        const have = new Set(s.folders.map((f) => f.path.toLowerCase()))
        const extra = scan.watch
          .filter((w) => !have.has(w.toLowerCase()))
          .map((w) => ({ path: w, enabled: true, drive: scan.root }))
        if (extra.length) await window.api.saveSettings({ ...s, folders: [...s.folders, ...extra] })
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setFiling(false)
    }
  }

  const skipped = scan?.skipped ?? []
  const apps = skipped.filter((s) => s.why === 'app').length
  const code = skipped.length - apps

  return (
    <div className="pb-28">
      <DeskTitle
        title={scan ? `Sort ${scan.root}` : 'Sort a whole drive'}
        actions={
          !busy && (
            <Button icon={<FolderIcon />} onClick={() => void start()}>
              {scan ? 'Choose another…' : 'Choose a drive or folder…'}
            </Button>
          )
        }
      >
        {scan
          ? `${scan.files.toLocaleString()} files looked at · ${chosen.length.toLocaleString()} to file`
          : 'Everything on it is filed into the folders it already has. Nothing moves until you say so.'}
      </DeskTitle>

      {error && (
        <div className="mt-5">
          <Sticky tone="pink">{error}</Sticky>
        </div>
      )}

      {!scan && !busy && !error && (
        <Paper className="mt-6 max-w-[640px] px-7 py-6">
          <SheetHead title="How it works" />
          <ol className="mt-3 mb-0 flex list-decimal flex-col gap-2 pl-5 text-[14px] leading-relaxed">
            <li>
              Tidy looks through the whole drive, all the way down, and learns its folders: a file
              about Networking goes to the Networking folder you already have.
            </li>
            <li>
              Programs, games and code projects are never touched. Moving one file out of them would
              break them.
            </li>
            <li>
              Files already in a fitting folder stay put. Stray copies of a folder (a second
              Networking in Downloads) are gathered into the real one.
            </li>
            <li>You see every move first, untick what you like, then press File.</li>
          </ol>
        </Paper>
      )}

      {busy && (
        <Paper className="mt-6 flex max-w-[640px] items-center gap-4 px-7 py-6">
          <Spinner />
          <div className="min-w-0">
            <p className="m-0 font-type text-[15px]">
              {busy.stage === 'looking'
                ? `Looking through… ${busy.count.toLocaleString()} files`
                : `Reading files… ${busy.count.toLocaleString()} of ${(busy.total ?? 0).toLocaleString()}`}
            </p>
            {busy.folder && (
              <p className="m-0 mt-1 truncate text-[12.5px] text-ink-muted">{busy.folder}</p>
            )}
          </div>
        </Paper>
      )}

      {done && scan && (
        <Paper className="mt-6 max-w-[640px] px-7 py-6">
          <Hand>
            <CheckIcon /> Filed {done.filter((d) => d.kind !== 'failed').length.toLocaleString()}
          </Hand>
          <p className="mt-2 mb-4 text-[14px] text-ink-muted">
            {done.some((d) => d.kind === 'failed')
              ? `${done.filter((d) => d.kind === 'failed').length} could not be moved (open in another app?). `
              : ''}
            Every move can be undone from the desk.
            {watch ? ` New files on ${scan.root} are filed the same way from now on.` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => go('home')}>
              Back to the desk
            </Button>
            {batch && !undone && (
              <Button icon={<UndoIcon />} disabled={undoing} onClick={() => void undoAll()}>
                {undoing ? 'Putting everything back…' : 'Undo this whole clean-up'}
              </Button>
            )}
          </div>
          {undone && (
            <p className="mt-3 mb-0 text-[13px] text-ink-muted">
              Put {undone.undone.toLocaleString()} files back where they were
              {undone.failed ? `; ${undone.failed} had been moved since, so they stay` : ''}. Tidy
              leaves them alone from now on.
            </p>
          )}
        </Paper>
      )}

      {scan && !done && (
        <>
          {skipped.length > 0 && (
            <div className="mt-6">
              <Sticky
                tone="green"
                action={
                  <Button size="sm" onClick={() => setShowSkipped(!showSkipped)}>
                    {showSkipped ? 'Hide' : 'Show them'}
                  </Button>
                }
              >
                Left alone:{' '}
                {apps
                  ? `${apps} ${apps === 1 ? 'program or game folder' : 'program and game folders'}`
                  : ''}
                {apps && code ? ', ' : ''}
                {code ? `${code} ${code === 1 ? 'code project' : 'code projects'}` : ''}.
                {showSkipped && (
                  <ul className="mt-2 mb-0 max-h-60 list-none overflow-auto p-0 font-type text-[12px]">
                    {skipped.map((s) => (
                      <li key={s.path}>
                        {s.why === 'app' ? 'program · ' : 'code · '}
                        {under(scan.root, s.path)}
                      </li>
                    ))}
                  </ul>
                )}
              </Sticky>
            </div>
          )}
          {scan.partial && (
            <div className="mt-4">
              <Sticky>
                That drive is very full: Tidy looked at the first 150,000 files. Run it again
                afterwards for the rest.
              </Sticky>
            </div>
          )}

          {groups.length === 0 ? (
            <Paper className="mt-6 max-w-[640px] px-7 py-6 text-center">
              <Hand>Nothing to move</Hand>
              <p className="m-0 mt-1 text-[14px] text-ink-muted">
                Everything is already where it belongs.
              </p>
            </Paper>
          ) : (
            <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] items-start gap-5">
              {groups.map(([dir, moves]) => {
                const paths = moves.map((m) => m.file.path)
                const on = paths.filter((p) => !off.has(p)).length
                const all = open.has(dir)
                return (
                  <Paper key={dir} className="px-5 py-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={on === paths.length}
                        indeterminate={on > 0 && on < paths.length}
                        label={`Move all into ${under(scan.root, dir)}`}
                        onChange={(v) => toggle(paths, v)}
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="m-0 font-type text-[14px] leading-snug break-words">
                          <span className="font-hand text-[18px] text-pen">into </span>
                          {under(scan.root, dir)}
                        </h3>
                        <p className="m-0 mt-0.5 text-[12px] text-ink-muted">
                          {moves.length.toLocaleString()} {moves.length === 1 ? 'file' : 'files'}
                          {moves[0].ruleId === 'gather'
                            ? ' · gathered from a stray copy'
                            : ` · ${moves[0].ruleName}`}
                        </p>
                      </div>
                    </div>
                    <ul className="mt-3 mb-0 list-none p-0">
                      {(all ? moves : moves.slice(0, SHOWN)).map((m) => (
                        <li
                          key={m.file.path}
                          className="flex items-center gap-3 border-t border-paper-line py-1.5"
                        >
                          <Checkbox
                            checked={!off.has(m.file.path)}
                            label={`Move ${m.file.name}`}
                            onChange={(v) => toggle([m.file.path], v)}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate text-[13px]">{m.file.name}</p>
                            <p className="m-0 truncate text-[11.5px] text-ink-muted">
                              from {under(scan.root, m.file.folder)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {moves.length > SHOWN && (
                      <div className="mt-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            const next = new Set(open)
                            if (all) next.delete(dir)
                            else next.add(dir)
                            setOpen(next)
                          }}
                        >
                          {all ? 'Show fewer' : `Show all ${moves.length.toLocaleString()}`}
                        </Button>
                      </div>
                    )}
                  </Paper>
                )
              })}
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-black/30 bg-desk/95 px-9 py-4 backdrop-blur">
            <div className="mx-auto flex max-w-[1200px] items-center gap-4">
              {autoSort && (
                <label className="flex items-center gap-2 text-[13px] text-desk-muted">
                  <Checkbox checked={watch} label="Keep watching" onChange={setWatch} />
                  Keep watching {scan.root} and its Downloads for new files
                </label>
              )}
              <div className="ml-auto flex gap-2">
                <Button onClick={() => setScan(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  icon={<CheckIcon />}
                  disabled={filing || chosen.length === 0}
                  onClick={() => void file()}
                >
                  {filing
                    ? 'Filing…'
                    : `File ${chosen.length.toLocaleString()} ${chosen.length === 1 ? 'paper' : 'papers'}`}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
