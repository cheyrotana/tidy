import { useMemo, useState } from 'react'
import type { SizeItem, SizeLevel } from '../../../shared/types'
import { BIN, formatBytes } from '../lib'
import { colorOf, share, type Sort, sorted } from '../sizes'
import { FileTile, FolderGlyph } from './FileTile'
import { DownIcon, NextIcon, OpenIcon, TrashIcon } from './icons'
import SortHead from './SortHead'
import { Button } from './ui'

type Column = 'name' | 'size' | 'files' | 'mtimeMs'

const COLUMNS: { id: Column; label: string }[] = [
  { id: 'size', label: 'Size' },
  { id: 'files', label: 'Files' },
  { id: 'mtimeMs', label: 'Modified' }
]
const GRID = 'grid grid-cols-[minmax(200px,1fr)_120px_80px_72px_88px_76px] items-center gap-x-3'
const PAGE = 50

type Row =
  | { kind: 'item'; item: SizeItem; depth: number; whole: number }
  | { kind: 'more'; parent: string; depth: number; left: number }
  | { kind: 'rest'; parent: string; depth: number; whole: number; rest: SizeLevel['rest'] }

const day = (ms: number): string => (ms ? new Date(ms).toLocaleDateString() : '')

export default function SizeTree({
  root,
  levels,
  opened,
  selected,
  onToggle,
  onSelect,
  onMenu,
  onDelete
}: {
  root: string
  levels: Record<string, SizeLevel>
  opened: Set<string>
  selected: string
  onToggle: (item: SizeItem) => void
  onSelect: (item: SizeItem) => void
  onMenu: (item: SizeItem) => void
  onDelete: (item: SizeItem) => void
}): React.JSX.Element {
  const [sort, setSort] = useState<Sort<Column>>({ by: 'size', down: true })
  const [pages, setPages] = useState<Record<string, number>>({})

  const rows = useMemo(() => {
    const out: Row[] = []
    const add = (path: string, depth: number): void => {
      const level = levels[path]
      if (!level) return
      const items = sorted(level.items, sort)
      const show = (pages[path] ?? 1) * PAGE
      for (const item of items.slice(0, show)) {
        out.push({ kind: 'item', item, depth, whole: level.size })
        if (item.folder && opened.has(item.path)) add(item.path, depth + 1)
      }
      if (items.length > show)
        out.push({ kind: 'more', parent: path, depth, left: items.length - show })
      else if (level.rest.files)
        out.push({ kind: 'rest', parent: path, depth, whole: level.size, rest: level.rest })
    }
    add(root, 0)
    return out
  }, [root, levels, opened, sort, pages])

  const indent = (depth: number): React.CSSProperties => ({ paddingLeft: depth * 20 })
  const bar = (size: number, whole: number, color: string): React.JSX.Element => (
    <span className="flex items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-field">
        <span
          className="block h-full rounded-full"
          style={{ width: `${whole ? (size / whole) * 100 : 0}%`, background: color }}
        />
      </span>
      <span className="w-9 text-right text-muted">{share(size, whole)}</span>
    </span>
  )

  return (
    <div className="overflow-x-auto">
      <div role="treegrid" aria-label="Folders by size" className="min-w-[720px] px-4 pb-2">
        <div
          role="row"
          className={`${GRID} h-11 border-b border-line text-[13px] font-semibold text-muted`}
        >
          <SortHead id="name" label="Name" sort={sort} onSort={setSort} className="" />
          <span role="columnheader" className="text-right">
            %
          </span>
          {COLUMNS.map((c) => (
            <SortHead key={c.id} {...c} sort={sort} onSort={setSort} />
          ))}
          <span />
        </div>
        {rows.map((r) => {
          if (r.kind === 'more')
            return (
              <button
                key={`${r.parent}|more`}
                type="button"
                aria-label="Show more"
                data-tip={`${r.left.toLocaleString()} more`}
                onClick={() => setPages((p) => ({ ...p, [r.parent]: (p[r.parent] ?? 1) + 1 }))}
                className="flex w-full cursor-pointer justify-center py-2 text-muted hover:text-accent"
              >
                <DownIcon />
              </button>
            )
          if (r.kind === 'rest')
            return (
              <div
                key={`${r.parent}|rest`}
                role="row"
                className={`${GRID} h-10 text-[13.5px] text-muted tabular-nums`}
              >
                <span role="gridcell" style={indent(r.depth)}>
                  <span className="pl-[62px]">Smaller files</span>
                </span>
                {bar(r.rest.size, r.whole, 'var(--color-edge)')}
                <span className="text-right">{formatBytes(r.rest.size)}</span>
                <span className="text-right">{r.rest.files.toLocaleString()}</span>
              </div>
            )
          const { item: i, depth, whole } = r
          const isOpen = opened.has(i.path)
          return (
            <div
              key={i.path}
              role="row"
              aria-level={depth + 1}
              aria-expanded={i.folder ? isOpen : undefined}
              aria-selected={selected === i.path}
              onContextMenu={() => onMenu(i)}
              className={`${GRID} group h-11 rounded-lg text-[14px] tabular-nums ${
                selected === i.path ? 'bg-accent-wash' : 'hover:bg-raise'
              }`}
            >
              <span
                role="gridcell"
                className="flex min-w-0 items-center gap-1.5"
                style={indent(depth)}
              >
                {i.folder && i.files + i.folders > 0 ? (
                  <button
                    type="button"
                    aria-label={`${isOpen ? 'Close' : 'Look inside'} ${i.name}`}
                    onClick={() => onToggle(i)}
                    className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:text-accent"
                  >
                    {isOpen ? <DownIcon /> : <NextIcon />}
                  </button>
                ) : (
                  <span className="w-7 shrink-0" />
                )}
                <button
                  type="button"
                  aria-label={`Select ${i.name}`}
                  onClick={() => onSelect(i)}
                  onDoubleClick={() => i.folder && onToggle(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Delete') onDelete(i)
                    if (!i.folder) return
                    if ((e.key === 'ArrowRight' && !isOpen) || (e.key === 'ArrowLeft' && isOpen))
                      onToggle(i)
                  }}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                >
                  <span className="flex w-6 shrink-0 justify-center">
                    {i.folder ? (
                      <FolderGlyph size={22} name={i.name} />
                    ) : (
                      <FileTile name={i.name} size={20} />
                    )}
                  </span>
                  <span className={`truncate ${i.folder ? 'font-bold' : ''}`}>{i.name}</span>
                </button>
              </span>
              {bar(i.size, whole, colorOf(i))}
              <span className="text-right font-bold">{formatBytes(i.size)}</span>
              <span className="text-right text-muted">
                {i.folder ? i.files.toLocaleString() : ''}
              </span>
              <span className="text-right text-muted">{day(i.mtimeMs)}</span>
              <span
                className={`flex justify-end gap-1 transition-opacity group-hover:opacity-100 focus-within:opacity-100 ${
                  selected === i.path ? '' : 'opacity-0'
                }`}
              >
                <Button
                  size="sm"
                  icon={<OpenIcon />}
                  label="Show in folder"
                  onClick={() => void window.api.showInFolder(i.path)}
                />
                <Button
                  size="sm"
                  icon={<TrashIcon />}
                  label={`Move to the ${BIN}`}
                  onClick={() => onDelete(i)}
                />
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
