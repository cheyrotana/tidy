import { useState } from 'react'
import type { SizeItem, SizeReport, Suggestion } from '../../../shared/types'
import { BIN, folderOf, formatBytes, SHOW } from '../lib'
import { colorOf, effectOf, REASONS, share, type Sort, sorted } from '../sizes'
import { FileTile, FolderGlyph } from './FileTile'
import { AlertIcon, DownIcon, NextIcon, OpenIcon, TrashIcon } from './icons'
import SortHead from './SortHead'
import { Button, Checkbox, Panel, PickRow, Spinner } from './ui'

const HEAD =
  'flex h-11 items-center gap-4 border-b border-line text-[13px] font-semibold text-muted'

function More({ left, onClick }: { left: number; onClick: () => void }): React.JSX.Element | null {
  if (left <= 0) return null
  return (
    <button
      type="button"
      aria-label="Show more"
      data-tip={`${left.toLocaleString()} more`}
      onClick={onClick}
      className="flex w-full cursor-pointer justify-center py-2.5 text-muted hover:text-accent"
    >
      <DownIcon />
    </button>
  )
}

type FileColumn = 'name' | 'mtimeMs' | 'size'

export function Biggest({
  items,
  whole,
  onMenu,
  onDelete
}: {
  items: SizeItem[]
  whole: number
  onMenu: (i: SizeItem) => void
  onDelete: (i: SizeItem) => void
}): React.JSX.Element {
  const [sort, setSort] = useState<Sort<FileColumn>>({ by: 'size', down: true })
  const [show, setShow] = useState(15)
  return (
    <Panel className="mb-8 shrink-0">
      <div role="row" className={`${HEAD} pr-[96px] pl-4`}>
        <SortHead id="name" label="Name" sort={sort} onSort={setSort} className="mr-auto" />
        <SortHead id="mtimeMs" label="Modified" sort={sort} onSort={setSort} />
        <SortHead
          id="size"
          label="Size"
          sort={sort}
          onSort={setSort}
          className="w-20 justify-end"
        />
      </div>
      {sorted(items, sort)
        .slice(0, show)
        .map((i) => (
          <div
            key={i.path}
            data-file=""
            onContextMenu={() => onMenu(i)}
            className="group flex items-center gap-4 border-b border-line py-2 pr-3 pl-4 last:border-b-0 hover:bg-raise/40"
          >
            <FileTile name={i.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{i.name}</span>
              <span className="block truncate text-[12.5px] text-muted">{folderOf(i.path)}</span>
            </span>
            <span className="w-24 shrink-0 text-right text-[13px] text-muted tabular-nums">
              {new Date(i.mtimeMs).toLocaleDateString()}
            </span>
            <span className="w-20 shrink-0 text-right text-[15px] font-bold tabular-nums">
              {formatBytes(i.size)}
              <span className="block text-[12.5px] font-medium text-muted">
                {share(i.size, whole)}
              </span>
            </span>
            <span className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <Button
                size="sm"
                icon={<OpenIcon />}
                label={SHOW}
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
        ))}
      <More left={items.length - show} onClick={() => setShow(show + 30)} />
    </Panel>
  )
}

export function Types({
  types,
  whole
}: {
  types: SizeReport['types']
  whole: number
}): React.JSX.Element {
  const [sort, setSort] = useState<Sort<'ext' | 'files' | 'size'>>({ by: 'size', down: true })
  const [show, setShow] = useState(12)
  const top = Math.max(1, ...types.map((t) => t.size))
  return (
    <Panel className="mb-8 shrink-0">
      <div role="row" className={`${HEAD} px-4`}>
        <SortHead id="ext" label="Type" sort={sort} onSort={setSort} className="mr-auto" />
        <SortHead
          id="files"
          label="Files"
          sort={sort}
          onSort={setSort}
          className="w-28 justify-end"
        />
        <span className="w-12" />
        <SortHead
          id="size"
          label="Size"
          sort={sort}
          onSort={setSort}
          className="w-20 justify-end"
        />
      </div>
      {sorted(types, sort)
        .slice(0, show)
        .map((t) => (
          <div
            key={t.ext}
            className="flex items-center gap-4 border-b border-line px-4 py-2.5 text-[14px] tabular-nums last:border-b-0"
          >
            <b className="w-28 shrink-0 truncate">{t.ext ? `.${t.ext}` : 'No type'}</b>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-field">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(t.size / top) * 100}%`,
                  background: colorOf({ name: `x.${t.ext}`, folder: false })
                }}
              />
            </span>
            <span className="w-28 shrink-0 text-right text-muted">{t.files.toLocaleString()}</span>
            <span className="w-12 shrink-0 text-right text-muted">{share(t.size, whole)}</span>
            <b className="w-20 shrink-0 text-right">{formatBytes(t.size)}</b>
          </div>
        ))}
      <More left={types.length - show} onClick={() => setShow(show + 30)} />
    </Panel>
  )
}

const total = (list: SizeItem[]): number => list.reduce((n, s) => n + s.size, 0)

export function Affects({ list }: { list: string[] }): React.JSX.Element {
  return (
    <>
      {list.map((text) => (
        <span key={text} className="mt-1 flex items-center gap-1.5 text-accent">
          <AlertIcon />
          <span className="min-w-0 truncate">{text}</span>
        </span>
      ))}
    </>
  )
}

export function Suggestions({
  list,
  on,
  freed,
  binned,
  onTick,
  onDelete
}: {
  list: Suggestion[] | null
  freed: { bytes: number; stayed: number } | null
  /** What the Recycle Bin of this drive still holds. */
  binned: number
  on: Set<string>
  onTick: (paths: string[], v: boolean) => void
  onDelete: (list: Suggestion[]) => void
}): React.JSX.Element | null {
  const [sort, setSort] = useState<Sort<FileColumn>>({ by: 'size', down: true })
  const [open, setOpen] = useState<Suggestion['why'] | null>(null)
  const [show, setShow] = useState(10)
  if (list && !list.length && !freed && !binned) return null
  const chosen = list?.filter((s) => on.has(s.path)) ?? []
  return (
    <Panel className="shrink-0">
      <div className="flex min-h-14 items-center gap-4 py-2 pr-3 pl-4">
        <h2 className="m-0 mr-auto text-[16px] font-bold">Can be deleted</h2>
        <span className="text-[13px] text-muted tabular-nums">
          {freed && `${formatBytes(freed.bytes)} moved to the ${BIN}`}
          {!!freed?.stayed && ` · ${freed.stayed.toLocaleString()} in use or changed`}
        </span>
        {!list && <Spinner />}
        {!!list?.length && (
          <>
            <b className="text-[16px] tabular-nums">{formatBytes(total(chosen))}</b>
            <Button
              label={`Move ${chosen.length.toLocaleString()} ticked to the ${BIN}`}
              size="sm"
              variant="primary"
              icon={<TrashIcon />}
              disabled={!chosen.length}
              onClick={() => onDelete(chosen)}
            />
          </>
        )}
      </div>
      {REASONS.map(({ why, title }) => ({
        why,
        title,
        items: list?.filter((s) => s.why === why) ?? []
      }))
        .filter((g) => g.items.length)
        .sort((a, b) => total(b.items) - total(a.items))
        .map(({ why, title, items }) => {
          const ticked = items.filter((s) => on.has(s.path)).length
          const isOpen = open === why
          return (
            <div key={why} className="border-t border-line">
              <div className="flex items-center gap-3 px-4">
                <Checkbox
                  checked={ticked === items.length}
                  indeterminate={ticked > 0 && ticked < items.length}
                  label={`Tick all in ${title}`}
                  onChange={(v) =>
                    onTick(
                      items.map((s) => s.path),
                      v
                    )
                  }
                />
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpen(isOpen ? null : why)
                    setShow(10)
                  }}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 py-2.5 text-left"
                >
                  <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">
                    {title}
                  </span>
                  <span className="text-[13px] text-muted tabular-nums">
                    {items.length.toLocaleString()}
                  </span>
                  <b className="w-20 text-right text-[14.5px] tabular-nums">
                    {formatBytes(total(items))}
                  </b>
                  {isOpen ? <DownIcon /> : <NextIcon />}
                </button>
              </div>
              {isOpen && (
                <>
                  <div role="row" className={`${HEAD} border-t px-4`}>
                    <SortHead
                      id="name"
                      label="Name"
                      sort={sort}
                      onSort={setSort}
                      className="mr-auto"
                    />
                    <SortHead id="mtimeMs" label="Modified" sort={sort} onSort={setSort} />
                    <SortHead id="size" label="Size" sort={sort} onSort={setSort} />
                  </div>
                  <ul className="m-0 list-none p-0">
                    {sorted(items, sort)
                      .slice(0, show)
                      .map((s) => (
                        <PickRow
                          key={s.path}
                          checked={on.has(s.path)}
                          onChange={(v) => onTick([s.path], v)}
                          tile={
                            s.folder ? (
                              <span className="flex w-7 justify-center">
                                <FolderGlyph />
                              </span>
                            ) : (
                              <FileTile name={s.name} off={!on.has(s.path)} />
                            )
                          }
                          name={s.name}
                          sub={
                            <>
                              {formatBytes(s.size)} · {new Date(s.mtimeMs).toLocaleDateString()} ·{' '}
                              {s.keep ? `kept in ${folderOf(s.keep.path)}` : folderOf(s.path)}
                              {effectOf(s) && <Affects list={[effectOf(s)!]} />}
                            </>
                          }
                          action={
                            <Button
                              size="sm"
                              icon={<OpenIcon />}
                              label={SHOW}
                              onClick={() => void window.api.showInFolder(s.path)}
                            />
                          }
                        />
                      ))}
                  </ul>
                  <More left={items.length - show} onClick={() => setShow(show + 30)} />
                </>
              )}
            </div>
          )
        })}
      {!!binned && (
        <div className="flex items-center gap-4 border-t border-line py-2 pr-3 pl-4">
          <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">
            Still in the {BIN}
          </span>
          <b className="text-right text-[14.5px] tabular-nums">{formatBytes(binned)}</b>
          <Button
            size="sm"
            icon={<OpenIcon />}
            label={`Open the ${BIN}`}
            onClick={() => void window.api.openBin()}
          />
        </div>
      )}
    </Panel>
  )
}
