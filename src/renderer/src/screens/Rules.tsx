import { useEffect, useMemo, useState } from 'react'
import type { Action, Category, Condition, Rule, RuleTestResult } from '../../../shared/types'
import { DownIcon, EditIcon, PlusIcon, TrashIcon, UpIcon, XIcon } from '../components/icons'
import {
  Button,
  Chip,
  DeskTitle,
  Field,
  Hand,
  Input,
  Paper,
  Select,
  Spinner,
  Sticky,
  Toggle
} from '../components/ui'
import {
  CATEGORY_OPTIONS,
  categoryLabel,
  errorText,
  folderOf,
  pathParts,
  splitList,
  useKnown
} from '../lib'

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

function summary(r: Rule, folders: Record<string, string> | null): { when: string; then: string } {
  const w = r.when
  const bits: string[] = []
  if (w.categories?.length) bits.push(w.categories.map(categoryLabel).join(', '))
  if (w.extensions?.length) bits.push(w.extensions.map((e) => '.' + e.replace(/^\./, '')).join(' '))
  if (w.nameContains?.length) bits.push(`name has “${w.nameContains.join('” or “')}”`)
  if (w.namePattern) bits.push(`name matches /${w.namePattern}/`)
  if (w.minSizeMB != null) bits.push(`over ${w.minSizeMB} MB`)
  if (w.maxSizeMB != null) bits.push(`under ${w.maxSizeMB} MB`)
  if (w.olderThanDays != null) bits.push(`older than ${w.olderThanDays} days`)
  if (w.fromFolder) bits.push(`in ${pathParts(w.fromFolder, folders).join(' › ')}`)
  const then =
    r.action.type === 'move'
      ? `${r.action.to}${r.action.rename ? `  (renamed “${r.action.rename}”)` : ''}`
      : r.action.type === 'trash'
        ? 'the Recycle Bin'
        : 'stays where it is'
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
    <div className="flex flex-wrap gap-1">
      {tokens
        .filter((t) => !only || only(t.token))
        .map((t) => (
          <Chip key={t.token} mono title={t.meaning} onClick={() => onPick(t.token)}>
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
    <div className="mt-3 flex flex-col gap-6 border-t border-dashed border-paper-dash pt-4">
      <Field label="Name on the card" htmlFor={id('name')}>
        <Input
          id={id('name')}
          value={rule.name}
          onChange={(e) => onChange({ ...rule, name: e.target.value })}
        />
      </Field>

      <div className="flex flex-col gap-4">
        <Hand className="!text-[22px]">When a file…</Hand>
        <Field label="is one of these kinds" hint="Pick none to match every kind.">
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CATEGORY_OPTIONS.map((c) => (
              <Chip
                key={c.id}
                on={cats.has(c.id)}
                title={c.example}
                onClick={() => toggleCat(c.id)}
              >
                {c.label}
              </Chip>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-x-8 gap-y-4">
          <Field label="has one of these extensions" hint="e.g. pdf, docx" htmlFor={id('ext')}>
            <Input
              id={id('ext')}
              value={ext}
              placeholder="any"
              onChange={(e) => {
                setExt(e.target.value)
                const list = splitList(e.target.value).map((x) =>
                  x.replace(/^\./, '').toLowerCase()
                )
                setWhen({ extensions: list.length ? list : undefined })
              }}
            />
          </Field>
          <Field
            label="has a name containing"
            hint="any of these, e.g. lecture, assignment"
            htmlFor={id('words')}
          >
            <Input
              id={id('words')}
              value={words}
              placeholder="anything"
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
          <Field label="is older than (days)" hint="Checked again every hour." htmlFor={id('age')}>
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
        <Field
          label="name matches a pattern (advanced)"
          hint="A regular expression, e.g. ^IMG_\d+ (case is ignored)."
          error={errors.pattern}
          htmlFor={id('re')}
        >
          <Input
            id={id('re')}
            className="font-type"
            value={w.namePattern ?? ''}
            invalid={!!errors.pattern}
            placeholder="none"
            onChange={(e) => setWhen({ namePattern: e.target.value || undefined })}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-4">
        <Hand className="!text-[22px]">…then</Hand>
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
          <option value="trash">send it to the Recycle Bin</option>
          <option value="leave">leave it where it is (and stop checking other cards)</option>
        </Select>
        {move && (
          <>
            <Field
              label="Folder"
              error={errors.to}
              htmlFor={id('to')}
              hint="Folders that don’t exist yet are made for you. Click a word in braces to add it."
            >
              <Input
                id={id('to')}
                className="font-type"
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
            <Field
              label="Rename to (optional)"
              error={errors.rename}
              htmlFor={id('rename')}
              hint="Leave empty to keep the name. The extension is always kept."
            >
              <Input
                id={id('rename')}
                className="font-type"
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

function Tester({ rules, watched }: { rules: Rule[]; watched: string[] }): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [name, setName] = useState('Lecture_05 (1).pdf')
  const [folder, setFolder] = useState('')
  const [age, setAge] = useState('0')
  const [result, setResult] = useState<RuleTestResult | null>(null)

  useEffect(() => {
    if (!name.trim()) return
    const t = setTimeout(() => {
      void window.api.testRule(name.trim(), folder, 1, Number(age) || 0, rules).then(setResult)
    }, 150)
    return () => clearTimeout(t)
  }, [name, folder, age, rules])

  const plan = name.trim() ? result?.plan : undefined
  return (
    <div
      data-guide="tester"
      className="relative rounded-[4px_14px_14px_4px] bg-gradient-to-b from-[#f5dc9c] to-[#e8c574] py-4 pr-6 pl-10 text-ink shadow-[0_10px_20px_rgba(0,0,0,.35)]"
    >
      {/* The hole of a luggage tag. */}
      <span className="absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 rounded-full bg-desk shadow-[inset_0_1px_2px_rgba(0,0,0,.6)]" />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="Try a file name" htmlFor="tester-name">
          <Input
            id="tester-name"
            className="w-[300px] !border-[#b8934a]"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {watched.length > 1 && (
          <Field label="arriving in" htmlFor="tester-folder">
            <Select
              id="tester-folder"
              className="!border-[#b8934a]"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
            >
              {watched.map((f) => (
                <option key={f} value={f}>
                  {pathParts(f, known).join(' › ')}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="days old" htmlFor="tester-age">
          <Input
            id="tester-age"
            className="w-[70px] !border-[#b8934a]"
            type="number"
            min={0}
            value={age}
            onChange={(e) => setAge(e.target.value)}
          />
        </Field>
        <div className="min-w-0 flex-1 pb-1.5 text-[14px]">
          {plan && result && (
            <>
              {plan.kind === 'move' && (
                <span className="block truncate">
                  <Hand className="mr-2">goes to</Hand>
                  <b className="font-type">
                    {[...pathParts(folderOf(plan.to), known), plan.to.split(/[\\/]/).pop()].join(
                      ' › '
                    )}
                  </b>
                </span>
              )}
              {plan.kind === 'trash' && (
                <span>
                  <Hand tone="stamp" className="mr-2">
                    goes to
                  </Hand>{' '}
                  <b className="font-type">the Recycle Bin</b>
                </span>
              )}
              {plan.kind === 'none' && (
                <span>
                  <Hand className="mr-2">stays put:</Hand> {plan.reason.toLowerCase()}
                </span>
              )}
              <span className="block text-[12px] text-ink-muted">
                {categoryLabel(result.category)}
                {plan.ruleName ? ` · card “${plan.ruleName}”` : ''}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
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
  const [open, setOpen] = useState<string | null>(null)
  // Edited but not yet saved.
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  // Saves a moment after the last change, once every card is valid.
  useEffect(() => {
    if (!rules || !pending || hasErrors) return
    const t = setTimeout(async () => {
      try {
        const latest = await window.api.getSettings()
        await window.api.saveSettings({ ...latest, rules })
        setPending(false)
        setError(null)
      } catch (e) {
        setError(errorText(e))
      }
    }, 600)
    return () => clearTimeout(t)
  }, [rules, pending, hasErrors])

  const update = (next: Rule[]): void => {
    setPending(true)
    setRules(next)
  }
  const change = (r: Rule): void => update(rules!.map((x) => (x.id === r.id ? r : x)))
  const move = (i: number, d: -1 | 1): void => {
    const next = [...rules!]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    update(next)
  }

  if (!rules) return <Spinner />

  return (
    <>
      <DeskTitle
        title="Rules"
        actions={
          <>
            <span className="text-[13px] text-desk-muted">
              {hasErrors ? (
                <span className="font-semibold text-[#f8c9c1]">Fix the marked card to save</span>
              ) : pending ? (
                error ? (
                  'Not saved'
                ) : (
                  'Saving…'
                )
              ) : (
                'Saved'
              )}
            </span>
            <Button
              variant="primary"
              icon={<PlusIcon />}
              onClick={() => {
                const r = newRule()
                update([r, ...rules])
                setOpen(r.id)
              }}
            >
              New card
            </Button>
          </>
        }
      >
        A stack of index cards. Tidy reads them top to bottom, and the first card that fits a file
        decides which folder it goes into.
      </DeskTitle>
      {error && <Sticky tone="pink">{error}</Sticky>}

      <Tester rules={rules} watched={watched} />

      <ol className="m-0 flex list-none flex-col gap-4 p-0" data-guide="cards">
        {rules.map((r, i) => {
          const errs = errors[r.id] ?? {}
          const bad = Object.keys(errs).length > 0
          const s = summary(r, info?.folders ?? null)
          return (
            <li key={r.id}>
              <Paper className={`px-6 pt-0 pb-4 ${r.enabled ? '' : 'opacity-75'}`}>
                {/* The red line across the top of an index card. */}
                <div
                  className={`flex items-center gap-4 border-b-2 pt-3.5 pb-2.5 ${bad ? 'border-stamp' : 'border-[#e0928a]'}`}
                >
                  <Hand className="w-6 shrink-0 text-center !text-[24px]">{i + 1}</Hand>
                  <h3 className="m-0 min-w-0 flex-1 truncate font-type text-[16px] font-bold">
                    {r.name}
                  </h3>
                  {bad && <Hand tone="stamp">needs a fix</Hand>}
                  <Toggle
                    checked={r.enabled}
                    label={`Use card ${r.name}`}
                    onChange={(v) => change({ ...r, enabled: v })}
                  />
                </div>
                <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-1 pt-2.5 text-[13.5px]">
                  <span className="font-type text-[12px] font-bold text-ink-muted uppercase">
                    when
                  </span>
                  <span className="truncate">{s.when}</span>
                  <span className="font-type text-[12px] font-bold text-ink-muted uppercase">
                    into
                  </span>
                  <span
                    className={`truncate font-type ${r.action.type === 'trash' ? 'text-stamp' : ''}`}
                  >
                    {s.then}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Button
                    size="sm"
                    icon={open === r.id ? <XIcon /> : <EditIcon />}
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                    label={open === r.id ? 'Close card' : 'Edit card'}
                  />
                  <Button
                    size="sm"
                    icon={<UpIcon />}
                    label={`Move ${r.name} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <Button
                    size="sm"
                    icon={<DownIcon />}
                    label={`Move ${r.name} down`}
                    disabled={i === rules.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<TrashIcon />}
                    className="ml-auto"
                    onClick={() => update(rules.filter((x) => x.id !== r.id))}
                    label="Delete card"
                  />
                </div>
                {open === r.id && (
                  <Editor
                    rule={r}
                    onChange={change}
                    tokens={tokens}
                    watched={watched}
                    errors={errs}
                  />
                )}
              </Paper>
            </li>
          )
        })}
      </ol>
      {rules.length === 0 && (
        <Paper className="px-6 py-8 text-center text-ink-muted">
          No cards, so Tidy leaves every file where it is.
        </Paper>
      )}
    </>
  )
}
