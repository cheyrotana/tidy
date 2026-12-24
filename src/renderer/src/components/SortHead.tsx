import type { Sort } from '../sizes'
import { DownIcon, UpIcon } from './icons'

export default function SortHead<C extends string>({
  id,
  label,
  sort,
  onSort,
  className = 'justify-end'
}: {
  id: C
  label: string
  sort: Sort<C>
  onSort: (next: Sort<C>) => void
  className?: string
}): React.JSX.Element {
  const on = sort.by === id
  return (
    <button
      type="button"
      role="columnheader"
      aria-sort={!on ? 'none' : sort.down ? 'descending' : 'ascending'}
      onClick={() => onSort({ by: id, down: on ? !sort.down : id !== 'name' && id !== 'ext' })}
      className={`flex cursor-pointer items-center gap-1 transition-colors hover:text-text ${className} ${
        on ? 'text-accent' : ''
      }`}
    >
      {label}
      {on && (sort.down ? <DownIcon /> : <UpIcon />)}
    </button>
  )
}
