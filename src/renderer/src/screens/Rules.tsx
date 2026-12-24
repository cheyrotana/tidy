import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Action, Category, Condition, Plan, Rule } from '../../../shared/types'
import { FileTile, FolderGlyph, KindArt, KindDot } from '../components/FileTile'
import { AlertIcon, CheckIcon, DownIcon, GripIcon, PlusIcon, TrashIcon } from '../components/icons'
import {
  Button,
  Chip,
  Field,
  Input,
  Notice,
  PageHead,
  Panel,
  Select,
  Spinner,
  Toggle
} from '../components/ui'
import {
  baseName,
  CATEGORY_OPTIONS,
  categoryLabel,
  errorText,
  files,
  folderOf,
  pathParts,
  splitList,
  useKnown,
  useLive,
  BIN
} from '../lib'
import { COLOR, folderColor } from '../fileColors'
import { useReorder } from '../useReorder'

type Tokens = { token: string; meaning: string }[]
type Move = Extract<Action, { type: 'move' }>

const FOLDER_TOKEN = /^\{(downloads|desktop|documents|pictures|videos|music|home|source)\}$/

const unknownTokens = (template: string, tokens: Tokens): string[] => {
  const known = new Set(tokens.map((t) => t.token))
  return [...template.matchAll(/\{[^{}]+\}/g)].map((m) => m[0]).filter((t) => !known.has(t))
}

const badPattern = (p?: string): string | null => {
  if (!p?.trim()) return null
  try {
    new RegExp(p, 'i')
    return null
  } catch (e) {
    return (e as Error).message.replace(/^Invalid regular expression: /, '')
  }
}

/** Problems that stop a rule from being saved. */
function ruleErrors(r: Rule, tokens: Tokens): Record<string, string> {
  const errors: Record<string, string> = {}
  const pattern = badPattern(r.when.namePattern)
  if (pattern) errors.pattern = pattern
  if (r.action.type === 'move') {
    if (!r.action.to.trim()) errors.to = 'Say where files should go.'
    const bad = unknownTokens(r.action.to, tokens)
    if (bad.length) errors.to = `Tidy doesn’t know ${bad.join(', ')}.`
    const badRename = unknownTokens(r.action.rename ?? '', tokens)
    if (badRename.length) errors.rename = `Tidy doesn’t know ${badRename.join(', ')}.`
  }
  const { minSizeMB: min, maxSizeMB: max } = r.when
  if (min != null && max != null && min > max)
    errors.size = 'The smallest size is bigger than the largest.'
  return errors
}

const friendly = (template: string): string => {
  const now = new Date()
  const words: Record<string, string> = {
    source: 'Same folder',
    category: 'its kind',
    yyyy: String(now.getFullYear()),
    mm: String(now.getMonth() + 1).padStart(2, '0')
  }
  return template
    .split('/')
    .map((part) =>
      part.replace(/\{(\w+)\}/g, (_, t: string) => words[t] ?? t[0].toUpperCase() + t.slice(1))
    )
    .join(' › ')
}

function summary(r: Rule, folders: Record<string, string> | null): { when: string; then: string } {
  const w = r.when
  const bits: string[] = []
  if (w.categories?.length)
    bits.push(
      w.categories.length > 3
        ? `${w.categories.length} kinds`
        : w.categories.map(categoryLabel).join(', ')
    )
  if (w.extensions?.length) bits.push(w.extensions.map((e) => '.' + e.replace(/^\./, '')).join(' '))
  if (w.nameContains?.length) bits.push(`name has “${w.nameContains.join('” or “')}”`)
  if (w.namePattern) bits.push(`name matches /${w.namePattern}/`)
  if (w.minSizeMB != null) bits.push(`over ${w.minSizeMB} MB`)
  if (w.maxSizeMB != null) bits.push(`under ${w.maxSizeMB} MB`)
  if (w.olderThanDays != null) bits.push(`older than ${w.olderThanDays} days`)
  if (w.fromFolder) bits.push(`in ${pathParts(w.fromFolder, folders).join(' › ')}`)
  const then =
    r.action.type === 'move'
      ? `${friendly(r.action.to)}${r.action.rename ? `  (renamed “${r.action.rename}”)` : ''}`
      : r.action.type === 'trash'
        ? BIN
        : 'Stays put'
  return { when: bits.length ? bits.join(' · ') : 'Any file', then }
}

const numberOrUndefined = (s: string): number | undefined => {
  if (!s.trim()) return undefined
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

function TokenChips({
  tokens,
  onPick,
  only
}: {
  tokens: Tokens
  onPick: (t: string) => void
  only?: (t: string) => boolean
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-1.5">
      {tokens
        .filter((t) => !only || only(t.token))
        .map((t) => (
          <Chip key={t.token} title={t.meaning} onClick={() => onPick(t.token)}>
            {t.token}
          </Chip>
        ))}
    </div>
  )
}

function Editor({
  rule,
  onChange,
  tokens,
  watched,
  errors
}: {
  rule: Rule
  onChange: (r: Rule) => void
  tokens: Tokens
  watched: string[]
  errors: Record<string, string>
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const w = rule.when
  const setWhen = (patch: Partial<Condition>): void =>
    onChange({ ...rule, when: { ...w, ...patch } })
  const setAction = (a: Action): void => onChange({ ...rule, action: a })
  const id = (k: string): string => `${rule.id}-${k}`

  // Text fields keep what is typed ("pdf, ") and parse it on the way out.
  const [ext, setExt] = useState((w.extensions ?? []).join(', '))
  const [words, setWords] = useState((w.nameContains ?? []).join(', '))

  const cats = new Set(w.categories ?? [])
  const toggleCat = (c: Category): void => {
    const next = new Set(cats)
    if (next.has(c)) next.delete(c)
    else next.add(c)
    setWhen({ categories: next.size ? [...next] : undefined })
  }
  const move = rule.action.type === 'move' ? (rule.action as Move) : null

  return (
    <div className="flex flex-col gap-6 border-t border-line bg-bg/50 px-5 py-5">
      <Field label="Name" htmlFor={id('name')}>
        <Input
          id={id('name')}
          value={rule.name}
          onChange={(e) => onChange({ ...rule, name: e.target.value })}
        />
      </Field>

      <div className="flex flex-col gap-4">
        <h3 className="m-0 font-title text-[17px] font-bold">When a file…</h3>
        <Field label="is one of these kinds">
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CATEGORY_OPTIONS.map((c) => (
              <Chip
                key={c.id}
                on={cats.has(c.id)}
                title={c.example}
                onClick={() => toggleCat(c.id)}
              >
                <KindDot kind={c.id} size={18} />
                {c.label}
              </Chip>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <Field label="has one of these extensions" htmlFor={id('ext')}>
            <Input
              id={id('ext')}
              value={ext}
              placeholder="pdf, docx"
              onChange={(e) => {
                setExt(e.target.value)
                const list = splitList(e.target.value).map((x) =>
                  x.replace(/^\./, '').toLowerCase()
                )
                setWhen({ extensions: list.length ? list : undefined })
              }}
            />
          </Field>
          <Field label="has a name containing" htmlFor={id('words')}>
            <Input
              id={id('words')}
              value={words}
              placeholder="lecture, assignment"
              onChange={(e) => {
                setWords(e.target.value)
                const list = splitList(e.target.value)
                setWhen({ nameContains: list.length ? list : undefined })
              }}
            />
          </Field>
          <Field label="is bigger than (MB)" htmlFor={id('min')} error={errors.size}>
            <Input
              id={id('min')}
              type="number"
              min={0}
              value={w.minSizeMB ?? ''}
              placeholder="any size"
              onChange={(e) => setWhen({ minSizeMB: numberOrUndefined(e.target.value) })}
            />
          </Field>
          <Field label="is smaller than (MB)" htmlFor={id('max')}>
            <Input
              id={id('max')}
              type="number"
              min={0}
              value={w.maxSizeMB ?? ''}
              placeholder="any size"
              onChange={(e) => setWhen({ maxSizeMB: numberOrUndefined(e.target.value) })}
            />
          </Field>
          <Field label="is older than (days)" htmlFor={id('age')}>
            <Input
              id={id('age')}
              type="number"
              min={0}
              value={w.olderThanDays ?? ''}
              placeholder="any age"
              onChange={(e) => setWhen({ olderThanDays: numberOrUndefined(e.target.value) })}
            />
          </Field>
          <Field label="is in" htmlFor={id('from')}>
            <Select
              id={id('from')}
              value={w.fromFolder ?? ''}
              onChange={(e) => setWhen({ fromFolder: e.target.value || undefined })}
            >
              <option value="">any watched folder</option>
              {watched.map((f) => (
                <option key={f} value={f}>
                  {pathParts(f, known).join(' › ')}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="name matches a pattern (advanced)" error={errors.pattern} htmlFor={id('re')}>
          <Input
            id={id('re')}
            value={w.namePattern ?? ''}
            invalid={!!errors.pattern}
            placeholder={String.raw`^IMG_\d+`}
            onChange={(e) => setWhen({ namePattern: e.target.value || undefined })}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-4">
        <h3 className="m-0 font-title text-[17px] font-bold">…then</h3>
        <Select
          aria-label="What to do"
          value={rule.action.type}
          onChange={(e) => {
            const t = e.target.value as Action['type']
            setAction(
              t === 'move' ? { type: 'move', to: move?.to ?? '{source}/{category}' } : { type: t }
            )
          }}
        >
          <option value="move">put it in a folder</option>
          <option value="trash">send it to the {BIN}</option>
          <option value="leave">leave it where it is (and stop checking other rules)</option>
        </Select>
        {move && (
          <>
            <Field label="Folder" error={errors.to} htmlFor={id('to')}>
              <Input
                id={id('to')}
                value={move.to}
                invalid={!!errors.to}
                onChange={(e) => setAction({ ...move, to: e.target.value })}
              />
            </Field>
            <TokenChips
              tokens={tokens}
              onPick={(t) => {
                const base = move.to.trim().replace(/[\\/]+$/, '')
                setAction({ ...move, to: base ? `${base}/${t}` : t })
              }}
            />
            <Field label="Rename to (optional)" error={errors.rename} htmlFor={id('rename')}>
              <Input
                id={id('rename')}
                placeholder="{name}"
                value={move.rename ?? ''}
                invalid={!!errors.rename}
                onChange={(e) => setAction({ ...move, rename: e.target.value || undefined })}
              />
            </Field>
            <TokenChips
              tokens={tokens}
              only={(t) => !FOLDER_TOKEN.test(t)}
              onPick={(t) =>
                setAction({
                  ...move,
                  rename: ((move.rename ?? '') + (move.rename ? ' ' : '') + t).trimStart()
                })
              }
            />
          </>
        )}
      </div>
    </div>
  )
}

const ruleColor = (r: Rule): string => {
  const kinds = r.when.categories ?? []
  if (kinds.length > 3) return COLOR.spreadsheets
  return kinds.length ? COLOR[kinds[0]] : folderColor(r.name)
}
const ruleKind = (r: Rule): Category => {
  const kinds = r.when.categories ?? []
  return kinds.length > 3 || !kinds.length ? 'documents' : kinds[0]
}

function Tester({
  rules,
  watched,
  name,
  setName,
  plan,
  onPlan
}: {
  rules: Rule[]
  watched: string[]
  name: string
  setName: (name: string) => void
  plan: Plan | null
  onPlan: (plan: Plan | null) => void
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [folder, setFolder] = useState('')
  const [age, setAge] = useState('0')

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (!name.trim()) return onPlan(null)
      void window.api
        .testRule(name.trim(), folder, 1, Number(age) || 0, rules)
        .then((r) => live && onPlan(r.plan))
    }, 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [name, folder, age, rules, onPlan])

  return (
    <div
      data-guide="tester"
      className="flex min-h-[66px] flex-wrap items-center gap-x-4 rounded-[20px] bg-panel py-2 pr-5 pl-3.5"
    >
      <FileTile name={name.trim() || 'file'} off={!plan || plan.kind === 'none'} />
      <div className="min-w-[200px] flex-1">
        <input
          id="tester-name"
          aria-label="Try a file name"
          placeholder="Try a file name"
          spellCheck={false}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-9 w-full bg-transparent text-[21px] font-bold tracking-[-0.01em] outline-none placeholder:text-muted/60"
        />
        {plan?.kind === 'none' && (
          <p className="m-0 pb-1 text-[13px] text-muted">Stays put · {plan.reason}</p>
        )}
      </div>
      {watched.length > 1 && (
        <select
          aria-label="Arriving in"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          className="h-9 max-w-[180px] cursor-pointer rounded-lg bg-field px-2.5 text-[14px]"
        >
          {watched.map((f) => (
            <option key={f} value={f}>
              {pathParts(f, known).join(' › ')}
            </option>
          ))}
        </select>
      )}
      <label className="flex items-center gap-2 text-[14px] text-muted">
        <input
          id="tester-age"
          type="number"
          min={0}
          value={age}
          onChange={(e) => setAge(e.target.value)}
          className="no-spin h-9 w-12 rounded-lg bg-field text-center text-[15px] font-bold text-text outline-none"
        />
        days old
      </label>
    </div>
  )
}

function SaveMark({ state }: { state: 'idle' | 'saving' | 'saved' | 'bad' }): React.JSX.Element {
  const words = { idle: '', saving: 'Saving', saved: 'Saved', bad: 'Not saved' }[state]
  return (
    <span role="status" aria-label={words} className="flex size-11 items-center justify-center">
      {state === 'saving' && <Spinner />}
      {state === 'saved' && (
        <span className="saved flex size-8 items-center justify-center rounded-full bg-[#8fcf8b] text-ink">
          <CheckIcon />
        </span>
      )}
      {state === 'bad' && (
        <span
          data-tip={words}
          className="flex size-8 items-center justify-center rounded-full bg-[#f08f78] text-ink"
        >
          <AlertIcon />
        </span>
      )}
    </span>
  )
}

const newRule = (): Rule => ({
  id: crypto.randomUUID(),
  name: 'Uni work into Documents',
  enabled: true,
  when: { nameContains: ['lecture', 'assignment', 'slide'] },
  action: { type: 'move', to: '{documents}/Uni/{yyyy}' }
})

export default function Rules(): React.JSX.Element {
  const info = useKnown()
  const tokens = useMemo(() => info?.tokens ?? [], [info])
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [watched, setWatched] = useState<string[]>([])
  const [waiting] = useLive(() => window.api.preview())
  const [open, setOpen] = useState<string | null>(null)
  // Edited but not yet saved.
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [name, setName] = useState('Lecture_05 (1).pdf')
  const [plan, setPlan] = useState<Plan | null>(null)
  const runner = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)

  useEffect(() => {
    void window.api.getSettings().then((s) => {
      setRules(s.rules)
      setWatched(s.folders.filter((f) => f.enabled).map((f) => f.path))
    })
  }, [])

  const errors = useMemo(
    () => Object.fromEntries((rules ?? []).map((r) => [r.id, ruleErrors(r, tokens)])),
    [rules, tokens]
  )
  const hasErrors = Object.values(errors).some((e) => Object.keys(e).length)

  // Saves a moment after the last change, once every rule is valid.
  useEffect(() => {
    if (!rules || !pending || hasErrors) return
    const t = setTimeout(async () => {
      try {
        const latest = await window.api.getSettings()
        await window.api.saveSettings({ ...latest, rules })
        setPending(false)
        setSaved(true)
        setError(null)
      } catch (e) {
        setError(errorText(e))
      }
    }, 600)
    return () => clearTimeout(t)
  }, [rules, pending, hasErrors])

  const update = (next: Rule[]): void => {
    setPending(true)
    setSaved(false)
    setRules(next)
  }
  const change = (r: Rule): void => update(rules!.map((x) => (x.id === r.id ? r : x)))
  const { drag, grab, nudge, wasDragged, numberOf, shiftOf } = useReorder(
    rules ?? [],
    list,
    update,
    () => setOpen(null)
  )

  useLayoutEffect(() => {
    const at = rules?.findIndex((r) => r.id === plan?.ruleId) ?? -1
    const row = list.current?.children[at] as HTMLElement | undefined
    if (!runner.current) return
    runner.current.style.opacity = row && !drag ? '1' : '0'
    runner.current.style.transform = `translateY(${row ? row.offsetTop + 22 : -30}px)`
  })

  if (!rules) return <Spinner />

  const add = (): void => {
    const r = newRule()
    update([r, ...rules])
    setOpen(r.id)
  }

  return (
    <>
      <PageHead
        title="Rules"
        actions={
          <SaveMark
            state={hasErrors || error ? 'bad' : pending ? 'saving' : saved ? 'saved' : 'idle'}
          />
        }
      />
      {error && <Notice tone="bad">{error}</Notice>}

      <Tester
        rules={rules}
        watched={watched}
        name={name}
        setName={setName}
        plan={plan}
        onPlan={setPlan}
      />

      <div data-guide="cards" className="relative -mt-5 pt-5 pb-8">
        <div className="absolute top-0 bottom-[71px] left-[25px] w-1.5 bg-raise" />
        <button
          type="button"
          aria-label="New rule"
          data-tip="New rule"
          onClick={add}
          className="group relative mb-3 flex w-full cursor-pointer items-center gap-3"
        >
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent text-ink transition-transform group-hover:scale-110 [&_svg]:size-7">
            <PlusIcon />
          </span>
          <span className="flex h-[62px] w-[46%] flex-col justify-center gap-2.5 rounded-[18px] border-[3px] border-dashed border-raise px-5 transition-colors group-hover:border-accent">
            <span className="h-2.5 w-[55%] rounded-full bg-raise" />
            <span className="h-2 w-[35%] rounded-full bg-raise" />
          </span>
        </button>
        <div ref={runner} aria-hidden="true" className="runner opacity-0">
          <div className="scale-[1.35]">
            <FileTile name={name.trim() || 'file'} />
          </div>
        </div>
        <ol ref={list} className="m-0 flex list-none flex-col gap-1 p-0">
          {rules.map((r, i) => {
            const errs = errors[r.id] ?? {}
            const caught = (waiting ?? []).filter((p) => p.ruleId === r.id).map((p) => p.file.name)
            const bad = Object.keys(errs).length > 0
            const s = summary(r, info?.folders ?? null)
            const isOpen = open === r.id
            const hit = plan?.ruleId === r.id ? plan : null
            const color = r.enabled ? ruleColor(r) : '#4f665c'
            const target =
              hit?.kind === 'move'
                ? pathParts(folderOf(hit.to), info?.folders ?? null).join(' › ')
                : s.then
            const newName = hit?.kind === 'move' ? baseName(hit.to) : ''
            return (
              <li
                key={r.id}
                style={drag?.id === r.id ? undefined : { transform: shiftOf(i) }}
                className={
                  !drag
                    ? ''
                    : drag.id === r.id
                      ? 'relative z-10'
                      : 'transition-transform duration-200'
                }
              >
                <div className="flex min-h-[78px] items-center gap-4 pl-2">
                  <button
                    type="button"
                    aria-label={`Move ${r.name}`}
                    data-tip="Drag to reorder"
                    onPointerDown={(e) => {
                      e.preventDefault()
                      e.currentTarget.focus()
                      grab(e, r.id, true)
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                      e.preventDefault()
                      nudge(r.id, e.key === 'ArrowUp' ? -1 : 1)
                    }}
                    style={{ borderColor: color }}
                    className={`group relative flex size-10 shrink-0 touch-none items-center justify-center rounded-full border-[5px] bg-bg text-[15px] font-extrabold tabular-nums ${
                      drag?.id === r.id ? 'cursor-grabbing' : 'cursor-grab'
                    }`}
                  >
                    <span className="group-hover:hidden group-focus-visible:hidden">
                      {numberOf(i)}
                    </span>
                    <span className="hidden group-hover:block group-focus-visible:block">
                      <GripIcon />
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit ${r.name}`}
                    aria-expanded={isOpen}
                    onPointerDown={(e) => grab(e, r.id, false)}
                    onClick={() => !wasDragged() && setOpen(isOpen ? null : r.id)}
                    style={{ background: r.enabled ? color : undefined }}
                    className={`flex min-h-[66px] w-[46%] shrink-0 cursor-pointer items-center gap-3.5 rounded-[18px] py-2 pr-4 pl-3.5 text-left transition-[filter,scale,box-shadow] duration-200 select-none hover:brightness-108 ${
                      r.enabled ? 'text-ink' : 'bg-panel text-muted'
                    } ${drag?.id === r.id ? 'cursor-grabbing scale-[1.03] shadow-[0_14px_30px_rgba(0,0,0,.45)]' : ''}`}
                  >
                    <KindArt kind={ruleKind(r)} width={32} className="" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[17px] leading-[1.15] font-extrabold tracking-[-0.02em]">
                        {r.name}
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] font-semibold opacity-70">
                        {bad ? 'needs a fix' : s.when}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    >
                      <DownIcon />
                    </span>
                  </button>
                  <span
                    className={`hidden w-9 shrink-0 @2xl:block ${hit ? 'trail' : 'trail-off'}`}
                  />
                  <span
                    className={`flex min-w-0 flex-1 items-center gap-3 transition-colors ${hit ? 'text-text' : 'text-muted'}`}
                  >
                    {r.action.type === 'move' && (
                      <span className={r.enabled ? '' : 'opacity-40'}>
                        <FolderGlyph size={34} color={color} />
                      </span>
                    )}
                    {r.action.type === 'trash' && <TrashIcon />}
                    <span className="min-w-0">
                      <span className="block text-[15.5px] leading-tight font-bold">{target}</span>
                      {newName && newName !== name.trim() && (
                        <span className="mt-0.5 block truncate text-[13px] text-muted">
                          {newName}
                        </span>
                      )}
                    </span>
                  </span>
                  {caught.length > 0 && (
                    <span
                      aria-label={`${files(caught.length)} waiting`}
                      data-tip={
                        caught.slice(0, 5).join(', ') +
                        (caught.length > 5 ? ` and ${caught.length - 5} more` : '')
                      }
                      className="flex shrink-0 items-center gap-1.5 text-[13px] font-bold text-muted tabular-nums"
                    >
                      <FileTile name={caught[0]} size={20} />
                      {caught.length.toLocaleString()}
                    </span>
                  )}
                  {isOpen && (
                    <Button
                      variant="danger"
                      size="sm"
                      icon={<TrashIcon />}
                      onClick={() => update(rules.filter((x) => x.id !== r.id))}
                      label="Delete rule"
                    />
                  )}
                  <Toggle
                    checked={r.enabled}
                    label={`Use rule ${r.name}`}
                    onChange={(v) => change({ ...r, enabled: v })}
                  />
                </div>
                {isOpen && (
                  <Panel className="mt-1 mb-4 ml-16 overflow-clip">
                    <Editor
                      rule={r}
                      onChange={change}
                      tokens={tokens}
                      watched={watched}
                      errors={errs}
                    />
                  </Panel>
                )}
              </li>
            )
          })}
        </ol>
      </div>
    </>
  )
}
