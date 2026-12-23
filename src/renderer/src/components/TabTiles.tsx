import type { ReactNode } from 'react'

export default function TabTiles<T extends string>({
  name,
  value,
  tabs,
  onChange
}: {
  name: string
  value: T
  tabs: { id: T; label: string; icon: ReactNode }[]
  onChange: (id: T) => void
}): React.JSX.Element {
  const at = tabs.findIndex((t) => t.id === value)
  return (
    <div role="tablist" aria-label={name} className="relative grid grid-cols-2 gap-3">
      {tabs.map((t, i) => (
        <span
          key={t.id}
          aria-hidden="true"
          className="row-start-1 rounded-[20px] bg-panel"
          style={{ gridColumn: i + 1 }}
        />
      ))}
      <span aria-hidden="true" className="tab-block" style={{ left: at ? 'calc(50% + 6px)' : 0 }} />
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          style={{ gridColumn: i + 1 }}
          aria-selected={i === at}
          onClick={() => onChange(t.id)}
          className={`relative row-start-1 flex h-[72px] cursor-pointer items-center justify-center gap-3.5 rounded-[20px] font-title text-[23px] font-extrabold tracking-[-0.03em] transition-colors [&_svg]:size-7 ${
            i === at ? 'text-ink' : 'text-muted hover:text-text'
          }`}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  )
}
