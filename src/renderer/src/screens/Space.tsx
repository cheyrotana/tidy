import { useLayoutEffect, useMemo, useState } from 'react'
import { browse, pickFolder } from '../browsing'
import type { FileInfo, Plan } from '../../../shared/types'
import { FileTile, FolderGlyph } from '../components/FileTile'
import {
  CheckIcon,
  CopyIcon,
  DriveIcon,
  EyeIcon,
  FolderIcon,
  OpenIcon,
  SearchIcon,
  LastSortIcon,
  XIcon
} from '../components/icons'
import { Tiles } from '../components/Banner'
import Scene, { Working } from '../components/Scene'
import {
  ActionBar,
  Button,
  Group,
  Hero,
  Notice,
  PageHead,
  PickRow,
  Spinner
} from '../components/ui'
import Look, { type LookAt } from '../components/Look'
import TabTiles from '../components/TabTiles'
import { lookForSpace, spaceBusy, spaceError, spaceOn, spaceScan } from '../scans'
import Sizes from './Sizes'
import { baseName, errorText, files, folderOf, formatBytes, BIN, joinPath, SHOW } from '../lib'
import { whileMoving } from '../useSorting'
import { BUILT_IN } from '../../../shared/planIds'

const SHOWN = 8
const dirName = (p: string): string => p.split(/[\\/]/).slice(-2, -1)[0] ?? p
const sum = (list: FileInfo[]): string => formatBytes(list.reduce((n, f) => n + f.size, 0))

interface Item {
  id: string
  path: string
  name: string
  about: string
  folder?: boolean
  /** The file that stays, to compare it with. */
  keep?: LookAt
}

function ClearOut({ onWorking }: { onWorking: (working: boolean) => void }): React.JSX.Element {
  const scan = spaceScan.use()
  const setScan = spaceScan.set
  const busy = spaceBusy.use()
  const error = spaceError.use()
  const setError = spaceError.set
  const on = spaceOn.use()
  const setOn = spaceOn.set
  const [looking, setLooking] = useState<LookAt[] | null>(null)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<{
    freed: number
    moved: number
    folders: number
    failed: number
    batch?: string
  } | null>(null)
  const [undone, setUndone] = useState<number | null>(null)
  const active = !!(scan || busy)
  useLayoutEffect(() => {
    onWorking(active)
    return () => onWorking(false)
  }, [active, onWorking])

  const look = async (root: string | null): Promise<void> => {
    setResult(null)
    setUndone(null)
    await lookForSpace(root)
  }
  const choose = async (): Promise<void> => {
    const root = await pickFolder()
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
          ruleId: BUILT_IN.space,
          ruleName: 'Free up space',
          reason: 'Freed up space'
        })),
        ...toMove.map(({ f, to }): Plan => ({
          kind: 'move',
          file: f,
          to: joinPath(to, f.name),
          ruleId: BUILT_IN.space,
          ruleName: 'Older versions'
        }))
      ]
      const { done, gone } = await whileMoving(async () => ({
        done: plans.length ? await window.api.apply(plans) : [],
        gone: folders.length ? await window.api.removeFolders(folders) : 0
      }))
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

  const sections: { title: string; aside: string; hint?: string; items: Item[] }[] = scan
    ? [
        {
          title: 'Exact copies',
          aside: sum(copies.map((c) => c.f)),
          items: copies.map(({ f, keep }) => ({
            id: f.path,
            path: f.path,
            name: f.name,
            about: `${formatBytes(f.size)} · kept in ${dirName(keep)}`,
            keep: { path: keep, note: 'Stays' }
          }))
        },
        {
          title: 'Older versions',
          aside: files(older.length),
          hint: 'Moved to an “Older versions” folder',
          items: older.map(({ f, keep }) => ({
            id: f.path,
            path: f.path,
            name: f.name,
            about: `newer: ${baseName(keep)}`,
            keep: { path: keep, note: 'Newer' }
          }))
        },
        {
          title: 'Empty folders',
          aside: `${scan.empty.length} ${scan.empty.length === 1 ? 'folder' : 'folders'}`,
          items: scan.empty.map((p) => ({
            id: `dir:${p}`,
            path: p,
            name: baseName(p),
            about: '',
            folder: true
          }))
        },
        {
          title: 'Old installers',
          aside: sum(scan.installers),
          items: scan.installers.map((f) => ({
            id: f.path,
            path: f.path,
            name: f.name,
            about: formatBytes(f.size)
          }))
        },
        {
          title: 'Very big files',
          aside: sum(scan.big),
          items: scan.big.map((f) => ({
            id: f.path,
            path: f.path,
            name: f.name,
            about: formatBytes(f.size)
          }))
        }
      ]
    : []

  return (
    <>
      {scan ? (
        <PageHead
          title="Free up space"
          actions={
            <Button
              label="Choose another…"
              size="sm"
              icon={<FolderIcon />}
              onClick={() => void choose()}
            />
          }
        />
      ) : (
        !busy && (
          <Hero
            title="Free up space"
            line="Copies, old versions, empty folders, installers"
            art={<Tiles />}
          >
            <Button
              label="Look in my usual folders"
              variant="primary"
              size="lg"
              icon={<SearchIcon />}
              onClick={() => void look(null)}
            />
            <Button
              label="Choose a drive or folder…"
              size="lg"
              icon={<FolderIcon />}
              onClick={() => void choose()}
            />
          </Hero>
        )
      )}

      {error && <Notice tone="bad">{error}</Notice>}
      {busy && <Working busy={busy} onStop={() => void window.api.stopScan('space')} />}
      {looking && <Look files={looking} onClose={() => setLooking(null)} />}

      {result && (
        <Scene
          kind={result.failed ? 'error' : undone !== null ? 'back' : 'done'}
          title={`Freed ${formatBytes(result.freed)}`}
          sub={[
            result.moved > 0 &&
              undone === null &&
              `${files(result.moved)} moved to “Older versions”`,
            undone !== null && `${files(undone)} put back`,
            result.folders > 0 && `${result.folders} empty folders removed`,
            result.failed > 0 && `${result.failed} stuck, open in another app?`
          ]
            .filter(Boolean)
            .join(' · ')}
          corner={
            result.batch &&
            undone === null && (
              <Button
                label="Put back the older versions"
                size="sm"
                icon={<LastSortIcon />}
                onClick={() =>
                  void whileMoving(() => window.api.undoBatch(result.batch!))
                    .then((r) => setUndone(r.undone))
                    .catch((e) => setError(errorText(e)))
                }
              />
            )
          }
        />
      )}

      {scan &&
        (sections.every((s) => !s.items.length) ? (
          <Scene kind="empty" title="Nothing to clear" />
        ) : (
          <>
            {sections.map((s) => (
              <Group
                key={s.title}
                title={s.title}
                note={s.hint}
                aside={s.aside}
                plain
                items={s.items}
                idOf={(i) => i.id}
                selected={(id) => on.has(id)}
                onSelect={set}
                limit={SHOWN}
                row={(i) => (
                  <PickRow
                    key={i.id}
                    checked={on.has(i.id)}
                    onChange={(v) => set([i.id], v)}
                    tile={
                      i.folder ? (
                        <span className="flex w-7 justify-center">
                          <FolderGlyph />
                        </span>
                      ) : (
                        <FileTile name={i.name} off={!on.has(i.id)} />
                      )
                    }
                    name={i.name}
                    sub={
                      <>
                        {i.about && `${i.about} · `}
                        {folderOf(i.path)}
                      </>
                    }
                    action={
                      <span className="flex gap-1.5">
                        {!i.folder && (
                          <Button
                            size="sm"
                            icon={<EyeIcon />}
                            label="Look at it"
                            onClick={() =>
                              setLooking([{ path: i.path }, ...(i.keep ? [i.keep] : [])])
                            }
                          />
                        )}
                        <Button
                          size="sm"
                          icon={<OpenIcon />}
                          label={SHOW}
                          onClick={() => browse(i.path)}
                        />
                      </span>
                    }
                  />
                )}
              />
            ))}
            <ActionBar
              info={
                <>
                  <b className="text-text tabular-nums">{count.toLocaleString()}</b> ticked ·{' '}
                  {formatBytes(bytes)} to the {BIN}
                  {toMove.length ? ` · ${toMove.length} to Older versions` : ''}
                </>
              }
            >
              <Button label="Cancel" icon={<XIcon />} onClick={() => setScan(null)} />
              <Button
                label={bytes ? `Clean up ${formatBytes(bytes)}` : 'Clean up'}
                variant="primary"
                icon={working ? <Spinner /> : <CheckIcon />}
                disabled={working || count === 0}
                onClick={() => void clean()}
              />
            </ActionBar>
          </>
        ))}
    </>
  )
}

export default function Space(): React.JSX.Element {
  const [tab, setTab] = useState<'clear' | 'sizes'>('clear')
  const [working, setWorking] = useState(false)
  return (
    <div data-way={tab === 'sizes' ? 'in' : 'out'} className="parts flex flex-1 flex-col gap-5">
      {!working && (
        <TabTiles
          name="Free up space"
          value={tab}
          tabs={[
            { id: 'clear', label: 'Clear out', icon: <CopyIcon /> },
            { id: 'sizes', label: 'Sizes', icon: <DriveIcon /> }
          ]}
          onChange={setTab}
        />
      )}
      {tab === 'clear' ? <ClearOut onWorking={setWorking} /> : <Sizes onWorking={setWorking} />}
    </div>
  )
}
