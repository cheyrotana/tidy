import { useState } from 'react'
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes
} from 'react'
import { BIN } from '../lib'
import { FolderGlyph } from './FileTile'
import Scene from './Scene'
import { DownIcon, TrashIcon, UpIcon } from './icons'

type Variant = 'ink' | 'tint' | 'primary' | 'secondary' | 'danger'
type Size = 'round' | 'lg' | 'md' | 'sm'

const BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border transition-colors active:translate-y-px disabled:cursor-default disabled:opacity-45 disabled:active:translate-y-0'

const VARIANT: Record<Variant, string> = {
  ink: 'border-ink bg-ink text-accent enabled:hover:bg-[#33403a]',
  tint: 'border-ink/20 bg-ink/10 text-ink enabled:hover:bg-ink/20',
  primary: 'border-accent-edge bg-accent text-ink enabled:hover:bg-accent-hi',
  secondary: 'border-edge bg-raise text-text enabled:hover:bg-raise-hi',
  danger: 'border-bad-edge bg-bad-bg text-bad enabled:hover:bg-bad-hi'
}

const SIZE: Record<Size, string> = {
  round: 'size-16 rounded-full [&_svg]:size-7',
  lg: 'size-14 rounded-2xl [&_svg]:size-6',
  md: 'size-11 rounded-xl [&_svg]:size-5',
  sm: 'size-8 rounded-[9px]'
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  label,
  className = '',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'title'> & {
  variant?: Variant
  size?: Size
  icon: ReactNode
  label: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      className={`${BASE} ${VARIANT[variant]} ${SIZE[size]} ${className}`}
      {...props}
    >
      {icon}
    </button>
  )
}

export function Chip({
  on,
  onClick,
  children,
  title
}: {
  on?: boolean
  onClick: () => void
  children: ReactNode
  title?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`${BASE} h-8 rounded-[9px] px-3 text-[13px] font-semibold whitespace-nowrap ${on ? VARIANT.primary : VARIANT.secondary}`}
    >
      {children}
    </button>
  )
}

export function Options<T extends string>({
  name,
  value,
  options,
  onChange
}: {
  name: string
  value: T
  options: { id: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
}): React.JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="flex flex-wrap gap-1 rounded-xl bg-field p-1"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          onClick={() => onChange(o.id)}
          className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors ${
            o.id === value ? 'bg-accent text-ink' : 'text-muted hover:bg-raise hover:text-text'
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Panel({
  children,
  className = '',
  guide
}: {
  children: ReactNode
  className?: string
  guide?: string
}): React.JSX.Element {
  return (
    <section className={`rounded-2xl bg-panel ${className}`} data-guide={guide}>
      {children}
    </section>
  )
}

export function PageHead({
  title,
  children,
  actions
}: {
  title: string
  children?: ReactNode
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="min-w-[280px] flex-1">
        <h1 className="m-0 font-title text-[34px] leading-tight font-extrabold tracking-[-0.02em] break-words">
          {title}
        </h1>
        {children && (
          <div className="mt-1.5 max-w-[64ch] text-[14px] text-pretty text-muted">{children}</div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>}
    </header>
  )
}

export function Toggle({
  checked,
  onChange,
  label
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`inline-flex h-6 w-[42px] shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked ? 'border-accent-edge bg-accent' : 'border-edge bg-field'
      }`}
    >
      <span
        className={`size-4 rounded-full transition-transform ${checked ? 'translate-x-[21px] bg-ink' : 'translate-x-[3px] bg-muted'}`}
      />
    </button>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  indeterminate
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  indeterminate?: boolean
}): React.JSX.Element {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate
      }}
      onChange={(e) => onChange(e.target.checked)}
      className="check"
    />
  )
}

const FIELD =
  'h-9 w-full rounded-lg border bg-field px-3 text-[14px] text-text outline-none placeholder:text-[#7f9287] focus:border-accent'

export function Input({
  className = '',
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }): React.JSX.Element {
  return (
    <input
      className={`${FIELD} ${invalid ? 'border-bad' : 'border-edge'} ${className}`}
      aria-invalid={invalid}
      spellCheck={false}
      {...props}
    />
  )
}

export function Select({
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
  return <select className={`${FIELD} cursor-pointer border-edge ${className}`} {...props} />
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: ReactNode
  htmlFor?: string
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <span className="text-[12.5px] font-medium text-bad">{error}</span>
      ) : (
        hint && <span className="text-[12.5px] text-muted">{hint}</span>
      )}
    </div>
  )
}

export function Notice({
  children,
  tone = 'plain',
  action
}: {
  children: ReactNode
  tone?: 'plain' | 'bad'
  action?: ReactNode
}): React.JSX.Element {
  if (tone === 'bad') return <Scene kind="error" size={150} title={children} />
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-panel px-4 py-3 text-[14px]"
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}

export function Spinner(): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  )
}

export function Hero({
  title,
  line,
  art,
  guide,
  children
}: {
  title: string
  line?: string
  art: ReactNode
  guide?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <section
      data-guide={guide}
      className="flex h-[264px] items-center overflow-hidden rounded-3xl bg-hero"
    >
      <div className="shrink-0 px-10 @max-2xl:shrink">
        <h1 className="m-0 font-title text-[46px] leading-none font-extrabold tracking-[-0.03em]">
          {title}
        </h1>
        {line && <p className="mt-3 mb-0 text-[15px] text-[#c3d0c5]">{line}</p>}
        <div className="mt-7 flex flex-wrap gap-2.5">{children}</div>
      </div>
      <div className="hidden h-full min-w-0 flex-1 @2xl:block">{art}</div>
    </section>
  )
}

export function ActionBar({
  info,
  children
}: {
  info: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="sticky bottom-5 z-10 mt-auto mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-edge bg-raise py-2.5 pr-2.5 pl-5 shadow-[0_12px_32px_rgba(0,0,0,.4)]">
      <div className="min-w-0 text-[13.5px] text-muted">{info}</div>
      <div className="ml-auto flex gap-2.5">{children}</div>
    </div>
  )
}

export function Group<T>({
  title,
  note,
  aside,
  trash,
  plain,
  folder,
  items,
  idOf,
  selected,
  onSelect,
  row,
  limit = Infinity
}: {
  title: string
  note?: string
  aside?: string
  trash?: boolean
  plain?: boolean
  folder?: string
  items: T[]
  idOf: (item: T) => string
  selected: (id: string) => boolean
  onSelect: (ids: string[], on: boolean) => void
  row: (item: T) => ReactNode
  limit?: number
}): React.JSX.Element | null {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  const ids = items.map(idOf)
  const on = ids.filter(selected).length
  return (
    <Panel>
      <div className="flex items-center gap-3 px-4 py-3">
        <Checkbox
          checked={on === ids.length}
          indeterminate={on > 0 && on < ids.length}
          label={`Tick all in ${title}`}
          onChange={(v) => onSelect(ids, v)}
        />
        {trash ? (
          <span className="flex w-[26px] justify-center text-bad">
            <TrashIcon />
          </span>
        ) : (
          !plain && <FolderGlyph name={folder} />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[15px] font-bold break-words">{trash ? BIN : title}</h2>
          {note && <p className="m-0 text-[12.5px] text-muted">{note}</p>}
        </div>
        <span className="shrink-0 text-[13px] text-muted tabular-nums">
          {aside ?? `${ids.length.toLocaleString()} ${ids.length === 1 ? 'file' : 'files'}`}
        </span>
      </div>
      <ul className="m-0 list-none border-t border-line p-0">
        {(all ? items : items.slice(0, limit)).map(row)}
      </ul>
      {items.length > limit && (
        <div className="border-t border-line px-4 py-3">
          <Button
            size="sm"
            icon={all ? <UpIcon /> : <DownIcon />}
            label={all ? 'Show fewer' : `Show all ${items.length.toLocaleString()}`}
            onClick={() => setAll(!all)}
          />
        </div>
      )}
    </Panel>
  )
}

export function PickRow({
  checked,
  onChange,
  tile,
  name,
  sub,
  action
}: {
  checked: boolean
  onChange: (v: boolean) => void
  tile: ReactNode
  name: string
  sub: ReactNode
  action?: ReactNode
}): React.JSX.Element {
  return (
    <li className="flex items-center gap-3 border-b border-line px-4 last:border-b-0 hover:bg-raise/40">
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
        <Checkbox checked={checked} label={name} onChange={onChange} />
        {tile}
        <span className={`min-w-0 flex-1 ${checked ? '' : 'opacity-60'}`}>
          <span className="block truncate text-[14px] font-medium">{name}</span>
          <span className="block truncate text-[12.5px] text-muted">{sub}</span>
        </span>
      </label>
      {action}
    </li>
  )
}
