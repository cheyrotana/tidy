import { useLayoutEffect, useState } from 'react'
import type { Settings, WordList } from '../../../shared/types'
import { FolderGlyph } from '../components/FileTile'
import { NextIcon, PlusIcon, TrashIcon } from '../components/icons'
import { Button, Input, Notice, PageHead, Options, Panel, Spinner, Toggle } from '../components/ui'
import Scene from '../components/Scene'
import SortTo from '../components/SortTo'
import {
  baseName,
  errorText,
  pathParts,
  samePath,
  splitList,
  useKnown,
  useLive,
  BIN,
  isMac
} from '../lib'

type Page = 'topics' | 'types' | 'learned'

function Group({
  title,
  guide,
  children
}: {
  title: string
  guide?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section>
      <h2 className="m-0 mb-2 px-4 text-[14px] font-bold">{title}</h2>
      <Panel guide={guide} className="px-4">
        {children}
      </Panel>
    </section>
  )
}

const ROW =
  'flex min-h-[48px] w-full items-center gap-3 border-b border-line py-2 text-left text-[14px] last:border-b-0'

function Row({
  title,
  hint,
  children
}: {
  title: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className={ROW}>
      <div className="min-w-0 flex-1">
        {title}
        {hint && <div className="text-[12.5px] text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

function Switch({
  title,
  hint,
  on,
  set
}: {
  title: string
  hint?: string
  on: boolean
  set: (v: boolean) => void
}): React.JSX.Element {
  return (
    <Row title={title} hint={hint}>
      <Toggle checked={on} label={title} onChange={set} />
    </Row>
  )
}

function PageRow({
  title,
  count,
  open
}: {
  title: string
  count: number
  open: () => void
}): React.JSX.Element {
  return (
    <button type="button" onClick={open} className={`${ROW} group cursor-pointer`}>
      <span className="flex-1">{title}</span>
      <span className="text-muted tabular-nums">{count || 'None'}</span>
      <span className="text-muted transition-colors group-hover:text-accent">
        <NextIcon />
      </span>
    </button>
  )
}

type Entry = { name: string; words: string }
const toRows = (l: WordList[]): Entry[] =>
  l.map((x) => ({ name: x.name, words: x.keywords.join(', ') }))
const toLists = (rows: Entry[]): WordList[] =>
  rows
    .filter((r) => r.name.trim())
    .map((r) => ({ name: r.name.trim(), keywords: splitList(r.words) }))

const BARE =
  'h-9 min-w-0 rounded-lg bg-transparent px-2 outline-none transition-colors placeholder:text-muted/60 hover:bg-field focus:bg-field'

function SubHead({
  title,
  back,
  children
}: {
  title: string
  back: () => void
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-11 items-center gap-4">
      <h1 className="m-0 mr-auto flex items-center gap-2.5 font-title text-[34px] leading-none font-extrabold tracking-[-0.03em]">
        <button
          type="button"
          aria-label="Back to Settings"
          onClick={back}
          className="cursor-pointer text-muted transition-colors hover:text-accent"
        >
          Settings
        </button>
        <span aria-hidden="true" className="text-muted [&_svg]:size-6">
          <NextIcon />
        </span>
        {title}
      </h1>
      {children}
    </div>
  )
}

function WordLists({
  title,
  back,
  lists,
  onSave,
  namePlaceholder,
  wordsPlaceholder,
  addLabel,
  empty
}: {
  title: string
  back: () => void
  lists: WordList[]
  onSave: (next: WordList[]) => void
  namePlaceholder: string
  wordsPlaceholder: string
  addLabel: string
  empty: string
}): React.JSX.Element {
  const [rows, setRows] = useState(() => toRows(lists))
  const [added, setAdded] = useState(false)
  const keep = (next: Entry[]): void => {
    setRows(next)
    onSave(toLists(next))
  }
  const edit = (i: number, patch: Partial<Entry>): void =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const add = (): void => {
    setAdded(true)
    setRows([{ name: '', words: '' }, ...rows])
  }
  if (!rows.length)
    return (
      <>
        <SubHead title={title} back={back} />
        <button
          type="button"
          aria-label={addLabel}
          data-tip={addLabel}
          onClick={add}
          className="block w-full cursor-pointer rounded-2xl bg-panel transition-colors hover:bg-raise"
        >
          <Scene bare kind="add" size={150} title={empty} />
        </button>
      </>
    )
  return (
    <>
      <SubHead title={title} back={back}>
        <Button label={addLabel} variant="primary" icon={<PlusIcon />} onClick={add} />
      </SubHead>
      <Panel>
        <ul className="m-0 list-none p-0">
          {rows.map((r, i) => (
            <li
              key={rows.length - i}
              className="group flex items-center gap-2 border-b border-line py-2 pr-3 pl-4 last:border-b-0"
            >
              <FolderGlyph size={30} name={r.name.trim() || undefined} />
              <input
                aria-label="Name"
                placeholder={namePlaceholder}
                autoFocus={added && i === 0}
                spellCheck={false}
                value={r.name}
                onChange={(e) => edit(i, { name: e.target.value })}
                onBlur={() => keep(rows)}
                className={`${BARE} ml-1 w-[160px] text-[15px] font-bold`}
              />
              <input
                aria-label={`Words for ${r.name || 'this one'}`}
                placeholder={wordsPlaceholder}
                spellCheck={false}
                value={r.words}
                onChange={(e) => edit(i, { words: e.target.value })}
                onBlur={() => keep(rows)}
                className={`${BARE} flex-1 truncate text-[13.5px] text-[#c3d0c5]`}
              />
              <span className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <Button
                  variant="danger"
                  size="sm"
                  icon={<TrashIcon />}
                  label="Remove"
                  onClick={() => keep(rows.filter((_, j) => j !== i))}
                />
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}

export default function SettingsScreen(): React.JSX.Element {
  const [settings] = useLive(() => window.api.getSettings())
  const [status] = useLive(() => window.api.status())
  const [version] = useLive(() => window.api.version())
  const known = useKnown()?.folders ?? null
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState<Page | null>(null)
  const [way, setWay] = useState<'in' | 'out' | undefined>()
  const open = (p: Page): void => {
    setWay('in')
    setPage(p)
  }
  useLayoutEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0)
  }, [page])

  if (!settings) return <Spinner />

  const save = async (patch: (s: Settings) => Settings): Promise<void> => {
    setError(null)
    try {
      await window.api.saveSettings(patch(await window.api.getSettings()))
    } catch (e) {
      setError(errorText(e))
    }
  }
  const set = <K extends keyof Settings>(k: K, v: Settings[K]): Promise<void> =>
    save((s) => ({ ...s, [k]: v }))

  const problem = (p: string): string | undefined =>
    status?.problems.find((x) => x.folder === p)?.error
  const add = async (): Promise<void> => {
    const chosen = await window.api.pickFolder()
    if (chosen) await turn(chosen, true)
  }
  const usual = known ? [known.downloads, known.desktop, known.documents] : []
  const isUsual = (p: string): boolean => usual.some((u) => samePath(u, p))
  const rows = [
    ...usual.map(
      (path) => settings.folders.find((f) => samePath(f.path, path)) ?? { path, enabled: false }
    ),
    ...settings.folders.filter((f) => !isUsual(f.path))
  ]
  const turn = (path: string, enabled: boolean): Promise<void> =>
    save((s) => ({
      ...s,
      folders: s.folders.some((f) => samePath(f.path, path))
        ? s.folders.map((f) => (samePath(f.path, path) ? { ...f, enabled } : f))
        : [...s.folders, { path, enabled }]
    }))

  if (page) {
    const back = (): void => {
      setWay('out')
      setPage(null)
    }
    return (
      <div
        key={page}
        data-way={way}
        className="parts mx-auto flex w-full max-w-[720px] flex-col gap-5 pb-10"
      >
        {page === 'topics' && (
          <WordLists
            title="Topics"
            back={back}
            lists={settings.topics}
            onSave={(topics) => void set('topics', topics)}
            namePlaceholder="Networking"
            wordsPlaceholder="network, tcp, osi, router"
            addLabel="Add a topic"
            empty="No topics yet"
          />
        )}
        {page === 'types' && (
          <WordLists
            title="Document types"
            back={back}
            lists={settings.types}
            onSave={(types) => void set('types', types)}
            namePlaceholder="Invoices"
            wordsPlaceholder="invoice, amount due"
            addLabel="Add a type"
            empty="No types yet"
          />
        )}
        {page === 'learned' && (
          <>
            <SubHead title="Learned folders" back={back} />
            {settings.learned.length ? (
              <Panel>
                {settings.learned.map((l) => (
                  <div
                    key={l.folder}
                    className="group flex items-center gap-4 border-b border-line py-3 pr-3 pl-4 last:border-b-0"
                  >
                    <FolderGlyph size={30} name={baseName(l.folder)} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-bold" title={l.folder}>
                        {pathParts(l.folder, known).join(' › ')}
                      </div>
                      <div className="truncate text-[13px] text-muted">
                        {[...l.words, ...(l.text ?? [])].slice(0, 10).join(', ')}
                      </div>
                    </div>
                    <span className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<TrashIcon />}
                        label="Forget this"
                        onClick={() =>
                          void save((s) => ({
                            ...s,
                            learned: s.learned.filter((x) => x.folder !== l.folder)
                          }))
                        }
                      />
                    </span>
                  </div>
                ))}
              </Panel>
            ) : (
              <Scene kind="empty" size={150} title="Nothing learned yet" />
            )}
          </>
        )}
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    )
  }

  return (
    <div
      key="main"
      data-way={way}
      className="parts mx-auto flex w-full max-w-[640px] flex-col gap-7 pb-10"
    >
      <PageHead title="Settings" />
      {error && <Notice tone="bad">{error}</Notice>}

      <Group title="Folders" guide="folders-watched">
        {rows.map((f) => (
          <div key={f.path} className={ROW}>
            {isUsual(f.path) ? (
              <FolderGlyph />
            ) : (
              <button
                type="button"
                aria-label={`Remove ${baseName(f.path)} from this list`}
                data-tip="Remove from this list"
                onClick={() =>
                  void save((s) => ({
                    ...s,
                    folders: s.folders.filter((x) => !samePath(x.path, f.path))
                  }))
                }
                className="group relative flex h-8 w-[26px] shrink-0 cursor-pointer items-center justify-center text-bad"
              >
                <span className="transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">
                  <FolderGlyph name={baseName(f.path)} />
                </span>
                <span className="absolute opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <TrashIcon />
                </span>
              </button>
            )}
            <div className={`min-w-0 flex-1 ${f.enabled ? '' : 'text-muted'}`}>
              <div className="truncate" title={f.path}>
                {pathParts(f.path, known).join(' › ')}
              </div>
              {problem(f.path) && <div className="text-[12.5px] text-bad">{problem(f.path)}</div>}
            </div>
            <Toggle
              checked={f.enabled}
              label={`Use ${f.path}`}
              onChange={(v) => void turn(f.path, v)}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => void add()}
          className={`${ROW} cursor-pointer text-muted transition-colors hover:text-text`}
        >
          <span className="flex w-[26px] shrink-0 justify-center text-accent">
            <PlusIcon />
          </span>
          Add a folder
        </button>
      </Group>

      <Group title="Sorting" guide="mode">
        <Switch
          title="Sort new files automatically"
          on={settings.autoSort}
          set={(v) => void set('autoSort', v)}
        />
        {settings.autoSort && (
          <>
            <Row title="When a file arrives">
              <Options
                name="When a file arrives"
                value={settings.mode}
                onChange={(v) => void set('mode', v)}
                options={[
                  { id: 'auto', label: 'Sort it' },
                  { id: 'ask', label: 'Ask me first' }
                ]}
              />
            </Row>
            <Row title="Seconds to wait before sorting">
              <Input
                type="number"
                min={1}
                max={120}
                aria-label="Seconds to wait before sorting"
                className="!w-[72px]"
                defaultValue={settings.settleSeconds}
                onBlur={(e) => void set('settleSeconds', Number(e.target.value) || 3)}
              />
            </Row>
          </>
        )}
        <Row title="Save sorted files to">
          {status && <SortTo value={status.sortTo} onChange={(p) => void set('sortTo', p)} />}
        </Row>
        <Row title="Exact copies">
          <Options
            name="Exact copies"
            value={settings.duplicates}
            onChange={(v) => void set('duplicates', v)}
            options={[
              { id: 'trash', label: `To ${BIN}` },
              { id: 'keep-both', label: 'Keep both' }
            ]}
          />
        </Row>
      </Group>

      <Group title="Reading files" guide="content">
        <Switch
          title="Sort by what’s inside"
          on={settings.contentSort}
          set={(v) => void set('contentSort', v)}
        />
        {settings.contentSort && (
          <>
            <PageRow title="Topics" count={settings.topics.length} open={() => open('topics')} />
            <PageRow
              title="Document types"
              count={settings.types.length}
              open={() => open('types')}
            />
          </>
        )}
        <PageRow
          title="Learned folders"
          count={settings.learned.length}
          open={() => open('learned')}
        />
        {!isMac && (
          <Switch
            title="Read pictures and scans"
            on={settings.readScans}
            set={(v) => void set('readScans', v)}
          />
        )}
        <Switch
          title="Clear file names"
          hint="chapter_3 (1).pdf becomes Chapter 3 – Routing Protocols.pdf"
          on={settings.betterNames}
          set={(v) => void set('betterNames', v)}
        />
      </Group>

      <Group title="General">
        <Switch
          title={isMac ? 'Start at login' : 'Start with Windows'}
          on={settings.runAtLogin}
          set={(v) => void set('runAtLogin', v)}
        />
        <Switch title="Notifications" on={settings.notify} set={(v) => void set('notify', v)} />
        <Switch
          title="Include chat app folders"
          hint="Telegram, WhatsApp"
          on={settings.watchAppFolders}
          set={(v) => void set('watchAppFolders', v)}
        />
        <Switch
          title="Leave shortcuts alone"
          on={settings.skipShortcuts}
          set={(v) => void set('skipShortcuts', v)}
        />
        <Row title="Version">
          <span className="text-muted tabular-nums">{version?.current}</span>
        </Row>
      </Group>
    </div>
  )
}
