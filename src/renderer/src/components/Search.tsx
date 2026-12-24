import { useEffect, useRef, useState } from 'react'
import type { SearchHit } from '../../../shared/types'
import { errorText, formatBytes, isMac, SHOW, timeAgo } from '../lib'
import { FileTile } from './FileTile'
import Scene from './Scene'
import { OpenIcon, SearchIcon } from './icons'
import { Button } from './ui'

export default function Search({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [asked, setAsked] = useState('')
  const [info, setInfo] = useState<{
    indexed: number
    building: boolean
    full: boolean
  } | null>(null)
  const [at, setAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const r = await window.api.search(query)
      setAsked(query)
      if (!live) return
      setHits(r.hits)
      setInfo({ indexed: r.indexed, building: r.building, full: r.full })
      setAt(0)
    }, 120)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [query])

  const open = async (h: SearchHit): Promise<void> => {
    try {
      await window.api.openFile(h.path)
      onClose()
    } catch (e) {
      setError(errorText(e))
    }
  }

  const keys = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') onClose()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAt((n) => Math.min(n + 1, hits.length - 1))
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAt((n) => Math.max(n - 1, 0))
    }
    if (e.key === 'Enter' && hits[at]) void open(hits[at])
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Find a file"
      className="fixed inset-0 z-50 flex justify-center bg-black/55 pt-[10vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[70vh] w-[min(700px,92vw)] flex-col self-start overflow-hidden rounded-2xl border border-edge bg-panel shadow-[0_24px_60px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <SearchIcon />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={keys}
            placeholder="Name, or words inside the file"
            aria-label="Find a file"
            className="h-10 flex-1 bg-transparent text-[16px] text-text outline-none placeholder:text-muted"
          />
          <kbd className="font-sans text-[12px] text-muted">Esc</kbd>
        </div>
        {error && <p className="m-0 px-5 py-2 text-[13px] text-bad">{error}</p>}
        {query && query === asked && !hits.length && (
          <Scene
            bare
            kind={info?.building ? 'search' : 'empty'}
            title={info?.building ? 'Still reading your files' : 'Nothing found'}
            progress={info?.building ? null : undefined}
          />
        )}
        <ul className="m-0 list-none overflow-x-hidden overflow-y-auto p-0">
          {hits.map((h, i) => (
            <li
              key={h.path}
              onMouseEnter={() => setAt(i)}
              className={`flex cursor-pointer items-center gap-3 px-5 py-2.5 ${i === at ? 'bg-raise' : ''}`}
              onClick={() => void open(h)}
            >
              <FileTile name={h.name} />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[14px] font-semibold">{h.name}</p>
                <p className="m-0 truncate text-[12px] text-muted">
                  {h.folder} · {formatBytes(h.size)} · {timeAgo(h.mtimeMs)}
                </p>
                {h.snippet && (
                  <p className="m-0 mt-0.5 line-clamp-2 text-[12.5px] text-text">{h.snippet}</p>
                )}
              </div>
              <span onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  icon={<OpenIcon />}
                  label={SHOW}
                  onClick={() => void window.api.showInFolder(h.path)}
                />
              </span>
            </li>
          ))}
        </ul>
        <p className="m-0 border-t border-line px-5 py-2 text-[12.5px] text-muted">
          {info
            ? `${info.full ? 'First ' : ''}${info.indexed.toLocaleString()} files${info.building ? ', still reading…' : ''} ·`
            : ''}{' '}
          {isMac ? '⌘⌥F' : 'Ctrl+Alt+F'}
        </p>
      </div>
    </div>
  )
}
