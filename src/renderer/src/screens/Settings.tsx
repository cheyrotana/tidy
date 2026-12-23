import { useState } from 'react'
import type { Settings, WordList } from '../../../shared/types'
import { FolderIcon, OpenIcon, PlusIcon, RulesIcon, TrashIcon } from '../components/icons'
import SortTo from '../components/SortTo'
import type { Screen } from '../../../shared/ipc'
import {
  Button,
  DeskTitle,
  Hand,
  Input,
  Paper,
  SheetHead,
  Spinner,
  Sticky,
  Toggle
} from '../components/ui'
import { errorText, pathParts, splitList, useKnown, useLive, BIN, inside, isMac } from '../lib'

function Row({
  title,
  hint,
  children
}: {
  title: string
  hint?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-8 border-b border-paper-line py-3.5 last:border-b-0">
      <div>
        <div className="text-[14px] font-semibold">{title}</div>
        {hint && <div className="text-[12.5px] text-ink-muted">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Choice<T extends string>({
  value,
  options,
  onChange,
  name
}: {
  value: T
  options: { id: T; label: string; hint: string }[]
  onChange: (v: T) => void
  name: string
}): React.JSX.Element {
  return (
    <div role="radiogroup" className="grid grid-cols-2 gap-3 pt-3">
      {options.map((o) => (
        <label
          key={o.id}
          className={`flex cursor-pointer gap-3 border p-3.5 ${
            value === o.id
              ? 'border-[#c9a356] bg-[#fdf3d6]'
              : 'border-paper-dash hover:border-[#c9a356]'
          }`}
        >
          <input
            type="radio"
            name={name}
            className="mt-0.5 accent-[#8a6a2a]"
            checked={value === o.id}
            onChange={() => onChange(o.id)}
          />
          <span>
            <span className="block font-semibold">{o.label}</span>
            <span className="block text-[12.5px] text-ink-muted">{o.hint}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

function MiniFolder(): React.JSX.Element {
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden="true" className="shrink-0">
      <path
        d="M1 3a2 2 0 0 1 2-2h7l2.5 2.5H23a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z"
        fill="#d4ad62"
      />
      <path d="M1 8h24v9a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="#f3d892" />
    </svg>
  )
}

type Row = { name: string; words: string }
const toRows = (l: WordList[]): Row[] =>
  l.map((x) => ({ name: x.name, words: x.keywords.join(', ') }))
const toLists = (rows: Row[]): WordList[] =>
  rows
    .filter((r) => r.name.trim())
    .map((r) => ({ name: r.name.trim(), keywords: splitList(r.words) }))

/** An editable list of names, each with the words that point to it. Saves when a field is left. */
function WordLists({
  lists,
  onSave,
  namePlaceholder,
  wordsPlaceholder,
  addLabel,
  empty
}: {
  lists: WordList[]
  onSave: (next: WordList[]) => void
  namePlaceholder: string
  wordsPlaceholder: string
  addLabel: string
  empty: string
}): React.JSX.Element {
  const [rows, setRows] = useState(() => toRows(lists))
  const keep = (next: Row[]): void => {
    setRows(next)
    onSave(toLists(next))
  }
  const edit = (i: number, patch: Partial<Row>): void =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <>
      <ul className="m-0 list-none p-0">
        {rows.map((r, i) => (
          <li
            key={i}
            className="grid grid-cols-[150px_minmax(0,1fr)_32px] items-end gap-3 border-b border-paper-line py-2.5"
          >
            <Input
              aria-label="Name"
              placeholder={namePlaceholder}
              value={r.name}
              onChange={(e) => edit(i, { name: e.target.value })}
              onBlur={() => keep(rows)}
            />
            <Input
              aria-label={`Words for ${r.name || 'this one'}`}
              placeholder={wordsPlaceholder}
              value={r.words}
              onChange={(e) => edit(i, { words: e.target.value })}
              onBlur={() => keep(rows)}
            />
            <Button
              variant="danger"
              size="sm"
              icon={<TrashIcon />}
              label="Remove"
              onClick={() => keep(rows.filter((_, j) => j !== i))}
            />
          </li>
        ))}
        {rows.length === 0 && (
          <li className="py-4 text-center text-[13px] text-ink-muted">{empty}</li>
        )}
      </ul>
      <div className="mt-3">
        <Button
          size="sm"
          icon={<PlusIcon />}
          onClick={() => setRows([...rows, { name: '', words: '' }])}
        >
          {addLabel}
        </Button>
      </div>
    </>
  )
}

/** Sort by what a file is about: <folder>\<Topic>\<Type>, read from its name and first pages. */
function ContentSheet({
  settings,
  save
}: {
  settings: Settings
  save: (patch: (s: Settings) => Settings) => Promise<void>
}): React.JSX.Element {
  return (
    <Paper className="px-6 py-4" guide="content">
      <SheetHead title="Sort by what’s inside" aside="read on this computer" />
      <div className="mt-2 flex items-start gap-4">
        <p className="m-0 flex-1 text-[12.5px] text-ink-muted">
          Tidy reads each file’s name and first pages and files it as{' '}
          <b className="font-type">Documents › Topic › Type</b>, like Networking › Labs or Car ›
          Invoices. When it isn’t sure of the topic, the file waits in the in-tray. Files nothing
          here fits are sorted by your cards.
        </p>
        <Toggle
          checked={settings.contentSort}
          label="Sort by what’s inside"
          onChange={(v) => void save((s) => ({ ...s, contentSort: v }))}
        />
      </div>
      {settings.contentSort && (
        <>
          <h4 className="mt-5 mb-0 font-type text-[13px] tracking-wide uppercase">Topics</h4>
          <p className="mt-1 mb-0 text-[12.5px] text-ink-muted">
            What your files are about: subjects, projects, your car, the house, a job hunt…
          </p>
          <WordLists
            lists={settings.topics}
            onSave={(topics) => void save((s) => ({ ...s, topics }))}
            namePlaceholder="Networking"
            wordsPlaceholder="network, tcp, osi, router"
            addLabel="Add a topic"
            empty="No topics yet: files are sorted by type alone, like Documents › Invoices."
          />
          <h4 className="mt-6 mb-0 font-type text-[13px] tracking-wide uppercase">Types</h4>
          <p className="mt-1 mb-0 text-[12.5px] text-ink-muted">
            What sort of document it is. Higher in the list wins a tie.
          </p>
          <WordLists
            lists={settings.types}
            onSave={(types) => void save((s) => ({ ...s, types }))}
            namePlaceholder="Invoices"
            wordsPlaceholder="invoice, amount due"
            addLabel="Add a type"
            empty="No types: files go to their topic folder."
          />
        </>
      )}
    </Paper>
  )
}

function LearnedSheet({
  settings,
  save
}: {
  settings: Settings
  save: (patch: (s: Settings) => Settings) => Promise<void>
}): React.JSX.Element | null {
  if (!settings.learned.length) return null
  return (
    <Paper className="px-6 py-4">
      <SheetHead title="What Tidy has learned" aside="from where you put files" />
      <ul className="m-0 mt-2 list-none p-0">
        {settings.learned.map((l) => (
          <li
            key={l.folder}
            className="flex items-center gap-3 border-b border-paper-line py-2.5 last:border-b-0"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold">{l.folder}</div>
              <div className="truncate text-[12px] text-ink-muted">
                {l.words.length > 0 && <>files named with {l.words.slice(0, 8).join(', ')}</>}
                {l.words.length > 0 && !!l.text?.length && ' · '}
                {!!l.text?.length && <>about {l.text.slice(0, 6).join(', ')}</>}
              </div>
            </div>
            <Button
              variant="danger"
              size="sm"
              icon={<TrashIcon />}
              label="Forget this"
              onClick={() =>
                void save((x) => ({
                  ...x,
                  learned: x.learned.filter((y) => y.folder !== l.folder)
                }))
              }
            />
          </li>
        ))}
      </ul>
    </Paper>
  )
}

export default function SettingsScreen({ go }: { go: (s: Screen) => void }): React.JSX.Element {
  const [settings] = useLive(() => window.api.getSettings())
  const [status] = useLive(() => window.api.status())
  /** The app folders (Telegram Desktop…) watched inside this folder. */
  const apps = (folder: string): string[] =>
    (status?.apps ?? [])
      .filter((a) => inside(folder, a) !== null)
      .map((a) => a.split(/[\\/]/).pop() ?? a)
  const known = useKnown()?.folders ?? null
  const [error, setError] = useState<string | null>(null)

  if (!settings) return <Spinner />

  // Every change saves straight away, on top of the latest settings (the tray may have paused).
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
  const add = async (path?: string | null): Promise<void> => {
    const chosen = path ?? (await window.api.pickFolder())
    if (chosen)
      await save((s) => ({ ...s, folders: [...s.folders, { path: chosen, enabled: true }] }))
  }
  const has = (p: string): boolean =>
    settings.folders.some((f) => f.path.toLowerCase() === p.toLowerCase())
  const suggestions = known
    ? (['downloads', 'desktop', 'documents'] as const).filter((k) => !has(known[k]))
    : []

  return (
    <>
      <DeskTitle
        title="Settings"
        actions={
          <Button icon={<RulesIcon />} onClick={() => go('rules')}>
            Rules
          </Button>
        }
      >
        Changes are kept as soon as you make them. Rules decide where files go when nothing about
        what is inside them fits.
      </DeskTitle>
      {error && <Sticky tone="pink">{error}</Sticky>}

      <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start gap-7">
        <div className="flex flex-col gap-6">
          <Paper className="px-6 py-4" guide="folders-watched">
            <SheetHead title="Folders Tidy watches" aside="only the top level" />
            <ul className="m-0 list-none p-0">
              {settings.folders.map((f, i) => (
                <li
                  key={f.path}
                  className="flex items-center gap-3 border-b border-paper-line py-3 last:border-b-0"
                >
                  <MiniFolder />
                  <div className="min-w-0 flex-1">
                    <div className="font-type text-[15px] font-bold">
                      {pathParts(f.path, known).join(' › ')}
                    </div>
                    <div className="selectable truncate text-[12px] text-ink-muted">{f.path}</div>
                    {apps(f.path).length > 0 && (
                      <div className="truncate text-[12px] text-ink-muted">
                        and {apps(f.path).join(', ')} inside it
                      </div>
                    )}
                    {problem(f.path) && <Hand tone="stamp">{problem(f.path)}</Hand>}
                  </div>
                  <Button
                    size="sm"
                    icon={<OpenIcon />}
                    onClick={() => void window.api.showInFolder(f.path)}
                    label="Open folder"
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<TrashIcon />}
                    onClick={() =>
                      void save((s) => ({ ...s, folders: s.folders.filter((_, j) => j !== i) }))
                    }
                    label="Stop watching this folder"
                  />
                  <Toggle
                    checked={f.enabled}
                    label={`Watch ${f.path}`}
                    onChange={(v) =>
                      void save((s) => ({
                        ...s,
                        folders: s.folders.map((x, j) => (j === i ? { ...x, enabled: v } : x))
                      }))
                    }
                  />
                </li>
              ))}
              {settings.folders.length === 0 && (
                <li className="py-5 text-center text-ink-muted">No folders yet.</li>
              )}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-dashed border-paper-dash pt-3">
              <Button size="sm" icon={<PlusIcon />} onClick={() => void add()}>
                Add a folder…
              </Button>
              <Button size="sm" icon={<FolderIcon />} onClick={() => go('drive')}>
                Sort a whole drive…
              </Button>
              {suggestions.map((k) => (
                <Button key={k} size="sm" icon={<PlusIcon />} onClick={() => void add(known![k])}>
                  {pathParts(known![k], known).join(' › ')}
                </Button>
              ))}
            </div>
            <p className="mt-3 text-[12.5px] text-ink-muted">
              Subfolders are left alone, so the folders Tidy files into never get sorted again. To
              sort everything on a drive, subfolders too, use Sort a whole drive.
            </p>
          </Paper>

          <Paper className="px-6 py-4">
            <SheetHead title="Where sorted files go" />
            <p className="mt-1 mb-3 text-[12.5px] text-ink-muted">
              Sort a folder makes its folders straight on this drive, like D:\Machine Learning.
            </p>
            {status && <SortTo value={status.sortTo} onChange={(p) => void set('sortTo', p)} />}
          </Paper>

          <Paper className="px-6 py-4" guide="mode">
            <SheetHead title="When a new file arrives" />
            <Row
              title="Sort new files automatically"
              hint="Off: files move only when you press Sort. On: Tidy sorts new files in the folders above."
            >
              <Toggle
                checked={settings.autoSort}
                label="Sort new files automatically"
                onChange={(v) => void set('autoSort', v)}
              />
            </Row>
            {settings.autoSort && (
              <>
                <Choice
                  name="mode"
                  value={settings.mode}
                  onChange={(v) => void set('mode', v)}
                  options={[
                    {
                      id: 'auto',
                      label: 'File it right away',
                      hint: 'A short note pops up, and every move can be undone.'
                    },
                    {
                      id: 'ask',
                      label: 'Ask me first',
                      hint: 'New files wait in the in-tray until you say yes.'
                    }
                  ]}
                />
                <div className="mt-2">
                  <Row
                    title="Wait before filing"
                    hint="A file must sit unchanged this long, so downloads and copies can finish."
                  >
                    <span className="flex items-center gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={120}
                        aria-label="Seconds to wait"
                        className="!w-[56px] text-center"
                        defaultValue={settings.settleSeconds}
                        onBlur={(e) => void set('settleSeconds', Number(e.target.value) || 3)}
                      />
                      <span className="text-ink-muted">sec</span>
                    </span>
                  </Row>
                  <Row
                    title="Pause"
                    hint="Nothing is filed while paused. The tray icon can pause too."
                  >
                    <Toggle
                      checked={settings.paused}
                      label="Pause Tidy"
                      onChange={(v) => void set('paused', v)}
                    />
                  </Row>
                </div>
              </>
            )}
          </Paper>
        </div>

        <div className="flex flex-col gap-6">
          <ContentSheet settings={settings} save={save} />
          <LearnedSheet settings={settings} save={save} />
          <Paper className="px-6 py-4">
            <SheetHead title="Copies" aside="same bytes, already filed" />
            <Choice
              name="duplicates"
              value={settings.duplicates}
              onChange={(v) => void set('duplicates', v)}
              options={[
                {
                  id: 'trash',
                  label: 'Bin the extra copy',
                  hint: `“report (1).pdf” goes to the ${BIN}, still recoverable.`
                },
                {
                  id: 'keep-both',
                  label: 'Keep both',
                  hint: 'Filed next to it as “report (1).pdf”.'
                }
              ]}
            />
          </Paper>

          <Paper className="px-6 py-2">
            {!isMac && (
              <Row
                title="Read pictures and scanned PDFs"
                hint="Windows’ own text recognition reads photos of documents and scans, on this computer, so they are sorted by what they say."
              >
                <Toggle
                  checked={settings.readScans}
                  label="Read pictures and scanned PDFs"
                  onChange={(v) => void set('readScans', v)}
                />
              </Row>
            )}
            <Row
              title="Give unclear files a clear name"
              hint="scan0042.pdf becomes “Invoice 2291 – 2026-12.pdf”, from what is written in it. Undo puts the old name back."
            >
              <Toggle
                checked={settings.betterNames}
                label="Give unclear files a clear name"
                onChange={(v) => void set('betterNames', v)}
              />
            </Row>
            <Row
              title="Watch chat apps’ folders"
              hint="Telegram, WhatsApp and the like save into their own folder inside Downloads. Those files are filed like any download."
            >
              <Toggle
                checked={settings.watchAppFolders}
                label="Watch chat apps’ folders"
                onChange={(v) => void set('watchAppFolders', v)}
              />
            </Row>
            <Row
              title="Leave shortcuts alone"
              hint="App shortcuts (.lnk) and web links (.url) stay put."
            >
              <Toggle
                checked={settings.skipShortcuts}
                label="Leave shortcuts alone"
                onChange={(v) => void set('skipShortcuts', v)}
              />
            </Row>
            <Row title="Notes when filing" hint="Several files at once make one note.">
              <Toggle
                checked={settings.notify}
                label="Notes when filing"
                onChange={(v) => void set('notify', v)}
              />
            </Row>
            <Row
              title={isMac ? 'Start at login' : 'Start with Windows'}
              hint="Tidy waits quietly in the tray when you sign in."
            >
              <Toggle
                checked={settings.runAtLogin}
                label={isMac ? 'Start at login' : 'Start with Windows'}
                onChange={(v) => void set('runAtLogin', v)}
              />
            </Row>
          </Paper>

          <div className="rotate-[0.8deg] bg-[#fbeea0] px-5 py-4 text-ink shadow-[0_8px_16px_rgba(0,0,0,.35)]">
            <Hand className="!text-[22px]">Tidy’s promise</Hand>
            <p className="m-0 mt-1 text-[13px] leading-relaxed">
              Nothing is deleted for good: removed files go to the {BIN}. Nothing is overwritten: a
              taken name gets “(1)”. Nothing leaves this computer.
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
