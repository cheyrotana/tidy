import { useLayoutEffect, useMemo, useState } from 'react'
import type { ActivityEntry, DriveProgress, DriveScan, Plan } from '../../../shared/types'
import type { Screen } from '../../../shared/ipc'
import { FileTile } from '../components/FileTile'
import {
  CheckIcon,
  DownIcon,
  DriveIcon,
  UpIcon,
  FolderIcon,
  HomeIcon,
  LastSortIcon,
  XIcon
} from '../components/icons'
import { Blocks } from '../components/Banner'
import PutBack from '../components/PutBack'
import SortedTree from '../components/SortedTree'
import Scene, { Working } from '../components/Scene'
import { useSorting } from '../useSorting'
import {
  ActionBar,
  Button,
  Checkbox,
  Group,
  Hero,
  Notice,
  PageHead,
  PickRow,
  Spinner
} from '../components/ui'
import { baseName, binnedOf, errorText, files, movedOf, useLive } from '../lib'

type Move = Extract<Plan, { kind: 'move' }>

const SHOWN = 6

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

type Stage =
  | { at: 'start' }
  | { at: 'looking'; progress: DriveProgress }
  | { at: 'choosing' | 'sorting'; scan: DriveScan }
  | { at: 'sorted' | 'undoing'; scan: DriveScan; done: ActivityEntry[] }

export default function DriveSort({
  go,
  onWorking
}: {
  go: (s: Screen) => void
  onWorking: (working: boolean) => void
}): React.JSX.Element {
  const [stage, setStage] = useState<Stage>({ at: 'start' })
  const scan = 'scan' in stage ? stage.scan : null
  const done = 'done' in stage ? stage.done : null
  const filing = stage.at === 'sorting'
  const [error, setError] = useState<string | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [status] = useLive(() => window.api.status())
  const autoSort = !!status?.autoSort
  const [wantWatch, setWatch] = useState(true)
  const watch = autoSort && wantWatch
  const [showSkipped, setShowSkipped] = useState(false)
  const { sorting, sort } = useSorting('belt')
  const batch = done?.find((d) => d.batch)?.batch
  const working = stage.at !== 'start'
  useLayoutEffect(() => {
    onWorking(working)
    return () => onWorking(false)
  }, [working, onWorking])

  const start = async (): Promise<void> => {
    const root = await window.api.pickFolder()
    if (!root) return
    setError(null)
    setOff(new Set())
    const looking = (progress: DriveProgress): void => setStage({ at: 'looking', progress })
    looking({ stage: 'looking', count: 0 })
    try {
      setStage({ at: 'choosing', scan: await window.api.scanDrive(root, looking) })
    } catch (e) {
      setError(errorText(e))
      setStage({ at: 'start' })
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
    setStage({ at: 'sorting', scan })
    try {
      setStage({ at: 'sorted', scan, done: await sort(chosen) })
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
      setStage((s) => (s.at === 'sorting' ? { at: 'choosing', scan } : s))
    }
  }

  const skipped = scan?.skipped ?? []
  const apps = skipped.filter((s) => s.why === 'app').length
  const code = skipped.length - apps

  const rootName = scan ? baseName(scan.root) || scan.root : ''
  const failed = done?.filter((d) => d.kind === 'failed').length ?? 0

  const home = (
    <Button label="Back to Home" size="sm" icon={<HomeIcon />} onClick={() => go('home')} />
  )

  if (sorting)
    return (
      <>
        <PageHead title={`Sort ${rootName}`} />
        {sorting}
      </>
    )

  return (
    <>
      {scan ? (
        <PageHead
          title={`Sort ${rootName}`}
          actions={
            <Button
              label="Choose another…"
              size="sm"
              icon={<FolderIcon />}
              onClick={() => void start()}
            />
          }
        >
          {scan.files.toLocaleString()} files looked at · {chosen.length.toLocaleString()} to sort
        </PageHead>
      ) : (
        stage.at === 'start' && (
          <Hero title="Sort a drive" line="Programs and code are left alone." art={<Blocks />}>
            <Button
              label="Choose a drive or folder…"
              variant="primary"
              size="lg"
              icon={<DriveIcon />}
              onClick={() => void start()}
            />
          </Hero>
        )
      )}

      {error && <Notice tone="bad">{error}</Notice>}

      {stage.at === 'looking' && <Working busy={stage.progress} />}

      {done && scan && stage.at === 'undoing' && batch && (
        <PutBack
          entries={movedOf(done)}
          binned={binnedOf(done)}
          undo={(onProgress) => window.api.undoBatch(batch, onProgress)}
          root={scan.root}
          corner={home}
        />
      )}
      {done && scan && stage.at === 'sorted' && (
        <SortedTree
          kind={failed ? 'error' : 'done'}
          title={failed ? `${files(failed)} stuck` : `${files(done.length)} sorted`}
          sub={failed > 0 && `Open in another app? · ${files(done.length - failed)} sorted`}
          corner={
            <>
              {batch && done.some((d) => d.kind === 'moved') && (
                <Button
                  label={`Put back this sort: ${files(movedOf(done).length)}`}
                  size="sm"
                  icon={<LastSortIcon />}
                  onClick={() => setStage({ at: 'undoing', scan, done })}
                />
              )}
              {home}
            </>
          }
          entries={done}
          root={scan.root}
        />
      )}

      {scan && !done && (
        <>
          {skipped.length > 0 && (
            <Notice
              action={
                <Button
                  label={showSkipped ? 'Hide' : 'Show them'}
                  icon={showSkipped ? <UpIcon /> : <DownIcon />}
                  size="sm"
                  onClick={() => setShowSkipped(!showSkipped)}
                />
              }
            >
              <b>Left alone:</b>{' '}
              {[
                apps && `${apps} ${apps === 1 ? 'program or game' : 'programs and games'}`,
                code && `${code} ${code === 1 ? 'code project' : 'code projects'}`
              ]
                .filter(Boolean)
                .join(', ')}
              {showSkipped && (
                <ul className="mt-2 mb-0 max-h-60 list-none overflow-auto p-0 text-[13px] text-muted">
                  {skipped.map((s) => (
                    <li key={s.path}>
                      {under(scan.root, s.path)} ({s.why === 'app' ? 'program' : 'code'})
                    </li>
                  ))}
                </ul>
              )}
            </Notice>
          )}
          {scan.partial && (
            <Notice>Only the first 150,000 files were looked at. Run it again for the rest.</Notice>
          )}

          {groups.length === 0 ? (
            <Scene kind="empty" title="Nothing to move" />
          ) : (
            groups.map(([dir, moves]) => (
              <Group
                key={dir}
                title={under(scan.root, dir)}
                folder={baseName(dir)}
                items={moves}
                idOf={(m) => m.file.path}
                selected={(id) => !off.has(id)}
                onSelect={toggle}
                limit={SHOWN}
                row={(m) => (
                  <PickRow
                    key={m.file.path}
                    checked={!off.has(m.file.path)}
                    onChange={(v) => toggle([m.file.path], v)}
                    tile={<FileTile name={m.file.name} off={off.has(m.file.path)} />}
                    name={m.file.name}
                    sub={`from ${under(scan.root, m.file.folder)}`}
                  />
                )}
              />
            ))
          )}

          <ActionBar
            info={
              autoSort && (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <Checkbox checked={watch} label="Keep watching" onChange={setWatch} />
                  Keep sorting new files on {rootName}
                </label>
              )
            }
          >
            <Button label="Cancel" icon={<XIcon />} onClick={() => setStage({ at: 'start' })} />
            <Button
              label={`Sort ${files(chosen.length)}`}
              variant="primary"
              icon={filing ? <Spinner /> : <CheckIcon />}
              disabled={filing || chosen.length === 0}
              onClick={() => void file()}
            />
          </ActionBar>
        </>
      )}
    </>
  )
}
