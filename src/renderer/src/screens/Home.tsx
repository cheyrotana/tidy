import { useState } from 'react'
import type { ActivityEntry, Plan, Status } from '../../../shared/types'
import type { Screen } from '../../../shared/ipc'
import { FileTile } from '../components/FileTile'
import {
  CheckIcon,
  DriveIcon,
  EyeIcon,
  FolderIcon,
  MoveIcon,
  OpenIcon,
  UndoAllIcon,
  UndoIcon,
  XIcon
} from '../components/icons'
import { FolderBanner } from '../components/Banner'
import Scene from '../components/Scene'
import { Button, Panel, Spinner } from '../components/ui'
import TabTiles from '../components/TabTiles'
import WaitingList from '../components/WaitingList'
import DriveSort from './DriveSort'
import {
  baseName,
  errorText,
  files,
  folderOf,
  leftAlone,
  timeAgo,
  undoLast,
  useLive,
  BIN,
  CTRL
} from '../lib'

const TILES = 7

function Waiting({ plans, go }: { plans: Plan[]; go: (s: Screen) => void }): React.JSX.Element {
  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl bg-accent-wash px-6 py-5">
      <div className="min-w-[240px] flex-1">
        <h2 className="m-0 font-title text-[19px] font-bold">Sort what is waiting</h2>
        <p className="m-0 mt-1 text-[14px] text-muted">{files(plans.length)}</p>
      </div>
      <div aria-hidden="true" className="flex items-center gap-1.5">
        {plans.slice(0, TILES).map((p) => (
          <FileTile key={p.file.path} name={p.file.name} />
        ))}
        {plans.length > TILES && (
          <span className="pl-1.5 text-[14px] font-semibold text-muted tabular-nums">
            +{plans.length - TILES}
          </span>
        )}
      </div>
      <Button
        label="Sort them"
        variant="primary"
        icon={<CheckIcon />}
        onClick={() => go('preview')}
      />
    </section>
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
      ? `${short(folderOf(e.to))}`
      : e.kind === 'duplicate'
        ? `exact copy, to the ${BIN}`
        : e.kind === 'trashed'
          ? `to the ${BIN}`
          : e.kind === 'failed'
            ? `could not be moved: ${e.error ?? ''}`
            : ''
  const renamed = e.kind === 'moved' && e.to && baseName(e.to) !== baseName(e.from)
  return (
    <li className="flex items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
      <FileTile name={baseName(at)} off={!!e.undoneAt} />
      <div className="min-w-0 flex-1">
        <p
          className={`m-0 truncate text-[14px] font-medium ${e.undoneAt ? 'text-muted line-through' : ''}`}
        >
          {baseName(at)}
        </p>
        <p className="m-0 truncate text-[12.5px] text-muted">
          {e.undoneAt ? 'put back' : where}
          {renamed && ` · was “${baseName(e.from)}”`} · {timeAgo(e.at)}
        </p>
        {error && <p className="m-0 text-[12.5px] text-bad">{error}</p>}
      </div>
      {e.kind === 'moved' && !e.undoneAt && (
        <span className="flex shrink-0 gap-1.5">
          <Button
            size="sm"
            icon={<OpenIcon />}
            label="Show in folder"
            onClick={() => void window.api.showInFolder(at)}
          />
          <Button
            size="sm"
            icon={<MoveIcon />}
            disabled={busy}
            label="Put it somewhere else… (Tidy learns)"
            onClick={() =>
              void run(async () => {
                const folder = await window.api.pickFolder()
                if (folder) await window.api.refile(e.id, folder)
              })
            }
          />
          <Button
            size="sm"
            icon={<UndoIcon />}
            disabled={busy}
            label="Undo: put it back"
            onClick={() => void run(() => window.api.undo(e.id))}
          />
        </span>
      )}
    </li>
  )
}

function UndoAll({ count }: { count: number }): React.JSX.Element | null {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ title: string; sub?: string; bad?: boolean } | null>(null)
  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.undoAll()
      setNote({
        title: `${files(r.undone)} put back`,
        sub: r.failed ? `${files(r.failed)} could not be put back` : undefined,
        bad: r.failed > 0
      })
    } catch (e) {
      setNote({ title: errorText(e), bad: true })
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }
  return (
    <>
      {count > 0 && (
        <Button
          label="Undo everything"
          size="sm"
          icon={<UndoAllIcon />}
          disabled={busy || asking}
          onClick={() => {
            setNote(null)
            setAsking(true)
          }}
        />
      )}
      {asking ? (
        <div className="order-last basis-full">
          <Scene
            bare
            kind="ask"
            title={busy ? 'Putting them back' : `Put ${files(count)} back?`}
            left={
              <Button
                label="Leave them"
                size="round"
                icon={<XIcon />}
                disabled={busy}
                onClick={() => setAsking(false)}
              />
            }
            right={
              <Button
                label="Yes, undo all"
                size="round"
                icon={busy ? <Spinner /> : <CheckIcon />}
                variant="primary"
                disabled={busy}
                onClick={() => void run()}
              />
            }
          />
        </div>
      ) : (
        note && (
          <div className="order-last basis-full">
            <Scene
              bare
              kind={note.bad ? 'error' : 'back'}
              title={note.title}
              sub={note.sub}
              corner={
                <Button label="Close" size="sm" icon={<XIcon />} onClick={() => setNote(null)} />
              }
            />
          </div>
        )
      )}
    </>
  )
}

export default function Home({
  drive,
  go,
  status,
  sortFolder
}: {
  drive: boolean
  go: (s: Screen) => void
  status: Status | null
  sortFolder: () => void
}): React.JSX.Element {
  const [plans] = useLive(async () =>
    (await window.api.getSettings()).autoSort ? window.api.preview() : []
  )
  const [working, setWorking] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [held] = useLive(async () => (await window.api.inbox()).map((i) => i.plan))
  const [activity] = useLive(() => window.api.activity(40))
  const waiting = plans?.filter((p) => p.kind !== 'none' && !leftAlone.has(p.file.path)) ?? []
  const latest = activity?.find((e) => e.kind === 'moved' && !e.undoneAt)
  const lastBatch = latest?.batch
    ? (activity ?? []).filter((e) => e.batch === latest.batch && e.kind === 'moved' && !e.undoneAt)
        .length
    : 0

  return (
    <div className="parts flex flex-1 flex-col gap-5 pb-8">
      {!working &&
        (held?.length || sorting ? (
          <WaitingList plans={held ?? []} onSorting={setSorting} />
        ) : (
          waiting.length > 0 && <Waiting plans={waiting} go={go} />
        ))}
      {!working && (
        <TabTiles
          name="What to sort"
          value={drive ? 'drive' : 'home'}
          tabs={[
            { id: 'home', label: 'Folder', icon: <FolderIcon /> },
            { id: 'drive', label: 'Drive', icon: <DriveIcon /> }
          ]}
          onChange={go}
        />
      )}

      {drive ? (
        <DriveSort go={go} onWorking={setWorking} />
      ) : (
        <FolderBanner title="Sort a folder" guide="intray">
          <Button
            label="Choose a folder…"
            variant="ink"
            size="lg"
            icon={<FolderIcon />}
            onClick={sortFolder}
          />
          <Button
            label="Look in my usual folders"
            variant="tint"
            size="lg"
            icon={<EyeIcon />}
            onClick={() => go('preview')}
          />
        </FolderBanner>
      )}

      {!working && (
        <Panel guide="justfiled">
          <div className="flex min-h-[52px] flex-wrap items-center gap-2 px-4 py-2.5">
            <h2 className="m-0 mr-auto text-[15px] font-bold">Recently sorted</h2>
            {lastBatch > 1 && (
              <Button
                label={`Put back the last ${lastBatch} (${CTRL}Z)`}
                size="sm"
                icon={<UndoIcon />}
                onClick={() => void undoLast()}
              />
            )}
            <UndoAll count={status?.undoable ?? 0} />
          </div>
          <div className="border-t border-line">
            {activity?.length ? (
              <ul className="m-0 list-none p-0">
                {activity.slice(0, 8).map((e) => (
                  <Recent key={e.id} e={e} />
                ))}
              </ul>
            ) : (
              <Scene bare kind="empty" title="Nothing sorted yet" />
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}
