import type {
  ButtonHTMLAttributes,
  CSSProperties,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes
} from 'react'

/*
 * One button design for the whole app. Every button is a real button: the same rounded
 * shape, a border and a slight raised edge, an icon beside its label. It looks the same on
 * the dark desk and on paper. Never plain coloured text.
 *
 * primary:   the main action of an area (manila). At most one per area.
 * secondary: everything else (cream).
 * danger:    removes something (red tint).
 */
type Variant = 'primary' | 'secondary' | 'danger'
type Size = 'md' | 'sm'

const BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border font-semibold whitespace-nowrap transition-colors shadow-[0_1px_0_rgba(0,0,0,.22)] active:translate-y-px active:shadow-none disabled:cursor-default disabled:opacity-45 disabled:active:translate-y-0'

const VARIANT: Record<Variant, string> = {
  primary: 'border-[#c9a356] bg-manila text-ink hover:bg-[#f8e3aa] disabled:hover:bg-manila',
  secondary:
    'border-[#bfb194] bg-[#ece3cf] text-ink hover:bg-[#f2eadb] disabled:hover:bg-[#ece3cf]',
  danger: 'border-[#e3b1a9] bg-[#fbeeeb] text-stamp hover:bg-[#f8dcd6] disabled:hover:bg-[#fbeeeb]'
}

const SIZE: Record<Size, string> = {
  md: 'h-10 px-4 text-[14px]',
  sm: 'h-8 px-3 text-[13px]'
}
const ICON_ONLY: Record<Size, string> = { md: 'h-10 w-10 px-0', sm: 'h-8 w-8 px-0' }

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  label,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  /** For an icon-only button: what it does, read out and shown on hover. */
  label?: string
}): React.JSX.Element {
  const iconOnly = !children && !!icon
  return (
    <button
      type="button"
      aria-label={label}
      className={`${BASE} ${VARIANT[variant]} ${iconOnly ? `group relative ${ICON_ONLY[size]}` : SIZE[size]} ${className}`}
      {...props}
    >
      {icon}
      {children}
      {/* Icon-only buttons say what they do on hover and on keyboard focus. */}
      {iconOnly && label && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 translate-y-1 rounded-md bg-ink px-2 py-1 text-[12px] font-medium whitespace-nowrap text-paper opacity-0 shadow-[0_4px_10px_rgba(0,0,0,.3)] transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100"
        >
          {label}
        </span>
      )}
    </button>
  )
}

/** An on/off choice in the same shape as a button: filled manila while on. */
export function Chip({
  on,
  onClick,
  children,
  title,
  mono
}: {
  on?: boolean
  onClick: () => void
  children: ReactNode
  title?: string
  mono?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`${BASE} h-8 px-3 text-[12.5px] ${mono ? 'font-type font-bold' : ''} ${
        on ? VARIANT.primary : VARIANT.secondary
      }`}
    >
      {children}
    </button>
  )
}

/** A sheet of paper. `ruled` adds faint lines like a notepad. */
export function Paper({
  children,
  className = '',
  style,
  ruled,
  guide
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  ruled?: boolean
  /** A name the in-app guide uses to point at this sheet. */
  guide?: string
}): React.JSX.Element {
  return (
    <section
      className={`paper on-paper ${ruled ? 'ruled' : ''} ${className}`}
      style={style}
      data-guide={guide}
    >
      {children}
    </section>
  )
}

/** "JUST FILED ............ 22 DEC" at the top of a sheet. */
export function SheetHead({
  title,
  aside,
  as: Tag = 'h2'
}: {
  title: ReactNode
  aside?: ReactNode
  as?: 'h1' | 'h2' | 'h3'
}): React.JSX.Element {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-paper-dash pb-2">
      <Tag className="m-0 font-type text-[15px] font-bold tracking-wide uppercase">{title}</Tag>
      {aside && <span className="font-type text-[12px] text-ink-muted">{aside}</span>}
    </div>
  )
}

/** Handwriting, for counts and little notes. */
export function Hand({
  children,
  className = '',
  tone = 'pen'
}: {
  children: ReactNode
  className?: string
  tone?: 'pen' | 'stamp' | 'desk'
}): React.JSX.Element {
  const color = { pen: 'text-pen', stamp: 'text-stamp', desk: 'text-manila' }[tone]
  return (
    <span className={`font-hand text-[19px] leading-none ${color} ${className}`}>{children}</span>
  )
}

/** Title and line under it, on the desk. */
export function DeskTitle({
  title,
  children,
  actions
}: {
  title: string
  children?: ReactNode
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <header className="flex items-end justify-between gap-6">
      <div>
        <h1 className="m-0 text-[22px] font-semibold tracking-tight text-desk-ink">{title}</h1>
        {children && <p className="mt-1 max-w-[620px] text-[13.5px] text-desk-muted">{children}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}

/** A manila folder with a typed label. `look="bin"` is the grey one for copies. */
export function Folder({
  name,
  count,
  tab = 0,
  current,
  look,
  onClick,
  empty
}: {
  name: string
  count: ReactNode
  tab?: 0 | 1 | 2
  current?: boolean
  look?: 'bin'
  onClick?: () => void
  empty?: boolean
}): React.JSX.Element {
  const style =
    look === 'bin'
      ? ({ '--front': 'linear-gradient(#d3d9de,#b9c1c8)', '--back': '#a3acb4' } as CSSProperties)
      : undefined
  return (
    <button
      type="button"
      className={`folder ${empty ? 'empty' : ''}`}
      style={style}
      aria-current={current ? 'true' : undefined}
      aria-label={empty ? name : `Open ${name}, ${typeof count === 'string' ? count : ''}`}
      onClick={onClick}
      disabled={empty}
    >
      <span className="tab" style={{ left: `${tab * 30.5}%` }} />
      <span className="back" />
      {!empty && (
        <>
          <span
            className="sheet"
            style={{ transform: 'rotate(-3deg)', left: '11%', right: '6%' }}
          />
          <span className="sheet" style={{ transform: 'rotate(2deg)', top: '19%' }} />
        </>
      )}
      <span className="front" />
      {!empty ? (
        <span className="label">
          <span className="block truncate font-type text-[15px] font-bold text-ink">{name}</span>
          <span className="block font-hand text-[19px] leading-none text-pen">{count}</span>
        </span>
      ) : (
        <span className="absolute inset-x-0 top-[52%] text-center font-hand text-[18px] text-desk-muted">
          {name}
        </span>
      )}
    </button>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[24px] w-[42px] shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-default disabled:opacity-50 ${
        checked ? 'border-[#3f6a2c] bg-[#5a8f3e]' : 'border-paper-dash bg-[#e9e2d0]'
      }`}
    >
      <span
        className={`inline-block size-[18px] rounded-full bg-paper shadow-[0_1px_2px_rgba(0,0,0,.35)] transition-transform ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`}
      />
    </button>
  )
}

/** A box ticked in pen. */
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
      className="size-[17px] shrink-0 cursor-pointer accent-[#8a6a2a]"
    />
  )
}

// Fields on paper are written on a line, like a form.
const lineInput =
  'w-full border-0 border-b border-paper-dash bg-transparent px-0.5 py-1.5 text-[14px] text-ink outline-none placeholder:text-[#a2977f] focus:border-pen focus:shadow-[0_1px_0_var(--color-pen)] disabled:text-ink-muted'

export function Input({
  className = '',
  invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }): React.JSX.Element {
  return (
    <input
      className={`${lineInput} ${invalid ? '!border-stamp !shadow-[0_1px_0_var(--color-stamp)]' : ''} ${className}`}
      spellCheck={false}
      {...props}
    />
  )
}

export function Select({
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>): React.JSX.Element {
  return <select className={`${lineInput} cursor-pointer ${className}`} {...props} />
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
    <div className="flex min-w-0 flex-col gap-0.5">
      <label
        htmlFor={htmlFor}
        className="font-type text-[12.5px] font-bold text-ink-muted uppercase"
      >
        {label}
      </label>
      {children}
      {error ? (
        <span className="mt-0.5 text-[12.5px] font-medium text-stamp">{error}</span>
      ) : (
        hint && <span className="mt-0.5 text-[12.5px] text-ink-muted">{hint}</span>
      )}
    </div>
  )
}

/** A sticky note on the desk: for problems and things waiting. */
export function Sticky({
  children,
  tone = 'yellow',
  action
}: {
  children: ReactNode
  tone?: 'yellow' | 'pink' | 'green'
  action?: ReactNode
}): React.JSX.Element {
  const bg = { yellow: 'bg-[#fbeea0]', pink: 'bg-[#f8c9c1]', green: 'bg-[#cdebc1]' }[tone]
  return (
    <div
      role={tone === 'pink' ? 'alert' : 'status'}
      className={`flex items-center justify-between gap-4 px-4 py-3 text-[13.5px] text-ink shadow-[0_6px_12px_rgba(0,0,0,.3)] ${bg}`}
    >
      <div>{children}</div>
      {action}
    </div>
  )
}

export function Spinner(): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent align-[-3px]"
    />
  )
}

/** A path as "Downloads › PDFs". */
export function Crumbs({ parts }: { parts: string[] }): React.JSX.Element {
  return <span className="truncate">{parts.join(' › ')}</span>
}
