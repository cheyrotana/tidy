import { useMemo, useState, type ReactNode } from 'react'
import type { ActivityEntry } from '../../../shared/types'
import { files, inside, pathParts, useKnown } from '../lib'
import { sortedTree, type SortedFolder } from '../sortedTree'
import { FileTile, FolderGlyph } from './FileTile'
import { DownIcon, NextIcon, OpenIcon, TrashIcon } from './icons'
import { Picture } from './Scene'
import { Button, Panel } from './ui'

const OPEN_UP_TO = 80
const PAGE = 50

const indent = (depth: number): React.CSSProperties => ({ paddingLeft: depth * 22 })
const ROW = 'group flex min-h-10 items-center gap-2.5 rounded-lg px-2 hover:bg-raise'

function Show({ path }: { path: string }): React.JSX.Element {
  return (
    <span className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
      <Button
        size="sm"
        icon={<OpenIcon />}
        label="Show in folder"
        onClick={() => void window.api.showInFolder(path)}
      />
    </span>
  )
}

function Branch({
  folder,
  depth,
  startOpen
}: {
  folder: SortedFolder
  depth: number
  startOpen: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(startOpen)
  const [show, setShow] = useState(PAGE)
  const left = folder.files.length - show
  return (
    <li role="treeitem" aria-expanded={open} aria-label={folder.name}>
      <div className={ROW} style={{ marginLeft: depth * 22 }}>
        <button
          type="button"
          aria-label={`${open ? 'Close' : 'Look inside'} ${folder.name}`}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
        >
          <span className="text-muted">{open ? <DownIcon /> : <NextIcon />}</span>
          {folder.path ? (
            <FolderGlyph size={22} name={folder.name.split(' › ').pop()} />
          ) : (
            <span className="text-bad">
              <TrashIcon />
            </span>
          )}
          <span className="truncate text-[14px] font-bold">{folder.name}</span>
        </button>
        {folder.path && <Show path={folder.path} />}
        <span className="shrink-0 text-[13px] text-muted tabular-nums">{files(folder.count)}</span>
      </div>
      {open && (
        <ul role="group" className="m-0 list-none p-0">
          {folder.folders.map((f) => (
            <Branch key={f.path} folder={f} depth={depth + 1} startOpen={startOpen} />
          ))}
          {folder.files.slice(0, show).map((f, i) => (
            <li key={`${f.path}|${i}`} role="treeitem" aria-label={f.name}>
              <div className={ROW} style={{ marginLeft: (depth + 1) * 22 }}>
                <span className="w-4 shrink-0" />
                <span className="flex w-[22px] shrink-0 justify-center">
                  <FileTile name={f.name} size={20} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px]">
                  {f.name}
                  {f.was && <span className="ml-2 text-[12.5px] text-muted">was “{f.was}”</span>}
                </span>
                {f.path && <Show path={f.path} />}
              </div>
            </li>
          ))}
          {left > 0 && (
            <li style={indent(depth + 1)}>
              <button
                type="button"
                aria-label="Show more"
                data-tip={`${left.toLocaleString()} more`}
                onClick={() => setShow(show + PAGE)}
                className="flex w-full cursor-pointer justify-center py-2 text-muted hover:text-accent"
              >
                <DownIcon />
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

export default function SortedTree({
  kind,
  title,
  sub,
  corner,
  entries,
  root
}: {
  kind: 'done' | 'back' | 'error'
  title: string
  sub?: ReactNode
  corner: ReactNode
  entries: ActivityEntry[]
  root?: string
}): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const tree = useMemo(
    () =>
      sortedTree(entries, (folder) => {
        const rel = root ? inside(root, folder) : null
        return rel ? rel.split(/[\\/]/).filter(Boolean) : pathParts(folder, known)
      }),
    [entries, root, known]
  )
  const startOpen = entries.length <= OPEN_UP_TO
  return (
    <Panel>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <Picture kind={kind} height={32} />
        <div role={kind === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1">
          <h2 className="m-0 text-[16px] font-bold tabular-nums">{title}</h2>
          {sub && <p className="m-0 text-[13px] text-muted">{sub}</p>}
        </div>
        <div className="flex shrink-0 gap-2">{corner}</div>
      </div>
      {tree.length > 0 && (
        <ul
          role="tree"
          aria-label={kind === 'done' ? 'Folders after sorting' : 'Where the files are'}
          className="m-0 list-none border-t border-line p-2"
        >
          {tree.map((f) => (
            <Branch key={f.path || f.name} folder={f} depth={0} startOpen={startOpen} />
          ))}
        </ul>
      )}
    </Panel>
  )
}
