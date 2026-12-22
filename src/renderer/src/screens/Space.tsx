import { useEffect, useMemo, useState } from 'react'
import type { DriveProgress, FileInfo, Plan, SpaceScan } from '../../../shared/types'
import { CheckIcon, FolderIcon, OpenIcon, UndoIcon } from '../components/icons'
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
import { errorText, formatBytes } from '../lib'

const SHOWN = 8
const dirName = (p: string): string => p.split(/[\\/]/).slice(-2, -1)[0] ?? p

function Row({
  on,
  toggle,
  title,
  sub
}: {
  on: boolean
  toggle: (v: boolean) => void
  title: string
  sub: string
}): React.JSX.Element {
  return (
    <li className="flex items-center gap-3 border-t border-paper-line py-1.5">
      <Checkbox checked={on} label={title} onChange={toggle} />
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate text-[13px]">{title}</p>
        <p className="selectable m-0 truncate text-[11.5px] text-ink-muted">{sub}</p>
      </div>
      <Button
        size="sm"
        icon={<OpenIcon />}
        label="Show in folder"
        onClick={() => void window.api.showInFolder(sub)}
      />
    </li>
  )
}

function Section({
  title,
  aside,
  hint,
  ids,
  on,
  set,
  children
}: {
  title: string
  aside: string
  hint: string
  ids: string[]
  on: Set<string>
  set: (ids: string[], v: boolean) => void
  children: (limit: number) => React.ReactNode
}): React.JSX.Element | null {
  const [all, setAll] = useState(false)
  if (!ids.length) return null
  const ticked = ids.filter((i) => on.has(i)).length
  return (
    <Paper className="px-6 py-4">
      <div className="flex items-start gap-3">
        <Checkbox
          checked={ticked === ids.length}
          indeterminate={ticked > 0 && ticked < ids.length}
          label={`All ${title}`}
          onChange={(v) => set(ids, v)}
        />
        <div className="min-w-0 flex-1">
          <SheetHead title={title} aside={aside} />
          <p className="mt-1 mb-0 text-[12.5px] text-ink-muted">{hint}</p>
        </div>
      </div>
      <ul className="mt-2 mb-0 list-none p-0">{children(all ? Infinity : SHOWN)}</ul>
      {ids.length > SHOWN && (
        <div className="mt-2">
          <Button size="sm" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${ids.length.toLocaleString()}`}
          </Button>
        </div>
      )}
    </Paper>
  )
}

export default function Space(): React.JSX.Element {
  const [scan, setScan] = useState<SpaceScan | null>(null)
  const [busy, setBusy] = useState<DriveProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [on, setOn] = useState<Set<string>>(new Set())
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<{
    freed: number
    moved: number
    folders: number
    failed: number
    batch?: string
  } | null>(null)
  const [undone, setUndone] = useState<number | null>(null)

  useEffect(() => window.api.onDriveProgress((p) => setBusy(p)), [])

  const look = async (root: string | null): Promise<void> => {
    setError(null)
    setResult(null)
    setUndone(null)
    setBusy({ stage: 'looking', count: 0 })
    try {
      const s = await window.api.scanSpace(root)
      setScan(s)
      setOn(
        new Set([
          ...s.duplicates.flatMap((d) => d.extra.map((f) => f.path)),
          ...s.versions.flatMap((v) => v.older.map((f) => f.path)),
          ...s.empty.map((p) => `dir:${p}`)
        ])
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const choose = async (): Promise<void> => {
    const root = await window.api.pickFolder()
    if (root) await look(root)
  }

  const set = (ids: string[], v: boolean): void => {
    const next = new Set(on)
    for (const i of ids) {
      if (v) next.add(i)
      else next.delete(i)
    }
    setOn(next)
  }
  const tick = (id: string) => (v: boolean) => set([id], v)

  const copies = useMemo(
    () => scan?.duplicates.flatMap((d) => d.extra.map((f) => ({ f, keep: d.keep }))) ?? [],
    [scan]
  )
  const older = useMemo(
    () => scan?.versions.flatMap((v) => v.older.map((f) => ({ f, keep: v.keep, to: v.to }))) ?? [],
    [scan]
  )
  const toBin: FileInfo[] = scan
    ? [...copies.map((c) => c.f), ...scan.installers, ...scan.big].filter((f) => on.has(f.path))
    : []
  const toMove = older.filter((o) => on.has(o.f.path))
  const folders = scan?.empty.filter((p) => on.has(`dir:${p}`)) ?? []
  const bytes = toBin.reduce((n, f) => n + f.size, 0)
  const count = toBin.length + toMove.length + folders.length

  const clean = async (): Promise<void> => {
    setWorking(true)
    try {
      const plans: Plan[] = [
        ...toBin.map((file): Plan => ({
          kind: 'trash',
          file,
          ruleId: 'space',
          ruleName: 'Free up space',
          reason: 'Freed up space'
        })),
        ...toMove.map(({ f, to }): Plan => ({
          kind: 'move',
          file: f,
          to: `${to}\\${f.name}`.replace(/\//g, '\\'),
          ruleId: 'space',
          ruleName: 'Older versions'
        }))
      ]
      const done = plans.length ? await window.api.apply(plans) : []
      const gone = folders.length ? await window.api.removeFolders(folders) : 0
      const failed = done.filter((d) => d.kind === 'failed').length
      setResult({
        freed: done.filter((d) => d.kind === 'trashed').reduce((n, d) => n + d.size, 0),
        moved: done.filter((d) => d.kind === 'moved').length,
        folders: gone,
        failed,
        batch: done.find((d) => d.kind === 'moved')?.batch
      })
      setScan(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="pb-28">
      <DeskTitle
        title="Free up space"
        actions={
          !busy && (
            <div className="flex gap-2">
              <Button icon={<FolderIcon />} onClick={() => void choose()}>
                Choose a drive or folder…
              </Button>
              <Button variant="primary" onClick={() => void look(null)}>
                Look in my watched folders
              </Button>
            </div>
          )
        }
      >
        {scan
          ? `${scan.files.toLocaleString()} files looked at in ${scan.roots.length === 1 ? scan.roots[0] : `${scan.roots.length} folders`}`
          : 'Exact copies, older versions, empty folders, old installers and very big files. Everything goes to the Recycle Bin, so nothing is lost for good.'}
      </DeskTitle>

      {error && (
        <div className="mt-5">
          <Sticky tone="pink">{error}</Sticky>
        </div>
      )}

      {busy && (
        <Paper className="mt-6 flex max-w-[640px] items-center gap-4 px-7 py-6">
          <Spinner />
          <div className="min-w-0">
            <p className="m-0 font-type text-[15px]">
              {busy.stage === 'comparing'
                ? `Comparing files… ${busy.count.toLocaleString()} of ${(busy.total ?? 0).toLocaleString()}`
                : `Looking through… ${busy.count.toLocaleString()} files`}
            </p>
            {busy.folder && (
              <p className="m-0 mt-1 truncate text-[12.5px] text-ink-muted">{busy.folder}</p>
            )}
          </div>
        </Paper>
      )}

      {result && (
        <Paper className="mt-6 max-w-[640px] px-7 py-6">
          <Hand>
            <CheckIcon /> Freed {formatBytes(result.freed)}
          </Hand>
          <p className="mt-2 mb-4 text-[14px] text-ink-muted">
            {result.moved > 0 && `${result.moved} older versions moved to “Older versions”. `}
            {result.folders > 0 && `${result.folders} empty folders removed. `}
            {result.failed > 0 && `${result.failed} could not be removed (open in another app?). `}
            Binned files can be restored from the Recycle Bin.
          </p>
          {result.batch && undone === null && (
            <Button
              icon={<UndoIcon />}
              onClick={() =>
                void window.api.undoBatch(result.batch!).then((r) => setUndone(r.undone))
              }
            >
              Put the older versions back
            </Button>
          )}
          {undone !== null && (
            <p className="m-0 text-[13px] text-ink-muted">Put {undone} older versions back.</p>
          )}
        </Paper>
      )}

      {!scan && !busy && !result && !error && (
        <Paper className="mt-6 max-w-[640px] px-7 py-6">
          <SheetHead title="What it looks for" />
          <ul className="mt-3 mb-0 flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed">
            <li>Files that are exactly the same, byte for byte. One copy stays.</li>
            <li>Versions of one document (CV, CV (1), CV-final, CV_v2): the newest stays.</li>
            <li>Folders with nothing in them.</li>
            <li>Installers older than a month, and very big files in Downloads.</li>
          </ul>
          <p className="mt-3 mb-0 text-[12.5px] text-ink-muted">
            Programs, games and code projects are never looked inside.
          </p>
        </Paper>
      )}

      {scan && (
        <>
          {copies.length +
            older.length +
            scan.empty.length +
            scan.installers.length +
            scan.big.length ===
          0 ? (
            <Paper className="mt-6 max-w-[640px] px-7 py-6 text-center">
              <Hand>Nothing to clear</Hand>
              <p className="m-0 mt-1 text-[14px] text-ink-muted">
                No copies, old versions or empty folders.
              </p>
            </Paper>
          ) : (
            <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(440px,1fr))] items-start gap-5">
              <Section
                title="Exact copies"
                aside={formatBytes(copies.reduce((n, c) => n + c.f.size, 0))}
                hint="The same file more than once. The copy in an organised folder, with the plainest name, stays."
                ids={copies.map((c) => c.f.path)}
                on={on}
                set={set}
              >
                {(n) =>
                  copies
                    .slice(0, n)
                    .map((c) => (
                      <Row
                        key={c.f.path}
                        on={on.has(c.f.path)}
                        toggle={tick(c.f.path)}
                        title={`${c.f.name} · ${formatBytes(c.f.size)} · kept in ${dirName(c.keep)}`}
                        sub={c.f.path}
                      />
                    ))
                }
              </Section>
              <Section
                title="Older versions"
                aside={`${older.length} files`}
                hint="The newest version stays where it is; older ones move to an “Older versions” folder beside it."
                ids={older.map((o) => o.f.path)}
                on={on}
                set={set}
              >
                {(n) =>
                  older
                    .slice(0, n)
                    .map((o) => (
                      <Row
                        key={o.f.path}
                        on={on.has(o.f.path)}
                        toggle={tick(o.f.path)}
                        title={`${o.f.name} · newer: ${o.keep.split(/[\\/]/).pop()}`}
                        sub={o.f.path}
                      />
                    ))
                }
              </Section>
              <Section
                title="Empty folders"
                aside={`${scan.empty.length}`}
                hint="Folders with nothing in them, often left behind after sorting."
                ids={scan.empty.map((p) => `dir:${p}`)}
                on={on}
                set={set}
              >
                {(n) =>
                  scan.empty
                    .slice(0, n)
                    .map((p) => (
                      <Row
                        key={p}
                        on={on.has(`dir:${p}`)}
                        toggle={tick(`dir:${p}`)}
                        title={p.split(/[\\/]/).pop() ?? p}
                        sub={p}
                      />
                    ))
                }
              </Section>
              <Section
                title="Old installers"
                aside={formatBytes(scan.installers.reduce((n, f) => n + f.size, 0))}
                hint="Setup files older than a month. The program is installed by now, or was not wanted. Tick the ones to bin."
                ids={scan.installers.map((f) => f.path)}
                on={on}
                set={set}
              >
                {(n) =>
                  scan.installers
                    .slice(0, n)
                    .map((f) => (
                      <Row
                        key={f.path}
                        on={on.has(f.path)}
                        toggle={tick(f.path)}
                        title={`${f.name} · ${formatBytes(f.size)}`}
                        sub={f.path}
                      />
                    ))
                }
              </Section>
              <Section
                title="Very big files"
                aside={formatBytes(scan.big.reduce((n, f) => n + f.size, 0))}
                hint="Over 500 MB, lying in Downloads. Worth a look; tick only what you are sure of."
                ids={scan.big.map((f) => f.path)}
                on={on}
                set={set}
              >
                {(n) =>
                  scan.big
                    .slice(0, n)
                    .map((f) => (
                      <Row
                        key={f.path}
                        on={on.has(f.path)}
                        toggle={tick(f.path)}
                        title={`${f.name} · ${formatBytes(f.size)}`}
                        sub={f.path}
                      />
                    ))
                }
              </Section>
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-black/30 bg-desk/95 px-9 py-4 backdrop-blur">
            <div className="mx-auto flex max-w-[1200px] items-center gap-4">
              <p className="m-0 text-[13px] text-desk-muted">
                {count.toLocaleString()} ticked · {formatBytes(bytes)} to the Recycle Bin
                {toMove.length ? ` · ${toMove.length} to Older versions` : ''}
              </p>
              <div className="ml-auto flex gap-2">
                <Button onClick={() => setScan(null)}>Cancel</Button>
                <Button
                  variant="primary"
                  icon={<CheckIcon />}
                  disabled={working || count === 0}
                  onClick={() => void clean()}
                >
                  {working ? 'Cleaning…' : `Clean up ${formatBytes(bytes)}`}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
