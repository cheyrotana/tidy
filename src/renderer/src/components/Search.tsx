import { useEffect, useRef, useState } from 'react'
import type { SearchHit } from '../../../shared/types'
import { errorText, formatBytes, timeAgo } from '../lib'
import { OpenIcon, SearchIcon } from './icons'
import { Button } from './ui'

export default function Search({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [info, setInfo] = useState<{ indexed: number; building: boolean } | null>(null)
  const [at, setAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    let live = true
    const t = setTimeout(async () => {
      const r = await window.api.search(query)
      if (!live) return
      setHits(r.hits)
      setInfo({ indexed: r.indexed, building: r.building })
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
      className="fixed inset-0 z-50 flex justify-center bg-[rgba(18,24,27,.62)] pt-[10vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="paper on-paper flex max-h-[70vh] w-[min(720px,92vw)] flex-col overflow-hidden rounded-xl">
        <div className="flex items-center gap-3 border-b border-paper-line px-5 py-3">
          <SearchIcon />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={keys}
            placeholder="Find a file by its name or what is inside it…"
            aria-label="Find a file"
            className="h-10 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-muted"
          />
          <kbd className="font-type text-[11px] text-ink-muted">Esc</kbd>
        </div>
        {error && <p className="m-0 px-5 py-2 text-[13px] text-stamp">{error}</p>}
        <ul className="m-0 list-none overflow-x-hidden overflow-y-auto p-0">
          {hits.map((h, i) => (
            <li
              key={h.path}
              onMouseEnter={() => setAt(i)}
              className={`flex cursor-pointer items-center gap-3 px-5 py-2.5 ${i === at ? 'bg-manila/40' : ''}`}
              onClick={() => void open(h)}
            >
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[14px] font-semibold">{h.name}</p>
                <p className="m-0 truncate text-[12px] text-ink-muted">
                  {h.folder} · {formatBytes(h.size)} · {timeAgo(h.mtimeMs)}
                </p>
                {h.snippet && (
                  <p className="m-0 mt-0.5 line-clamp-2 text-[12.5px] text-ink">{h.snippet}</p>
                )}
              </div>
              <span onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  icon={<OpenIcon />}
                  label="Show in folder"
                  onClick={() => void window.api.showInFolder(h.path)}
                />
              </span>
            </li>
          ))}
        </ul>
        <p className="m-0 border-t border-paper-line px-5 py-2 text-[11.5px] text-ink-muted">
          {query && !hits.length ? 'Nothing found. ' : ''}
          {info
            ? `${info.indexed.toLocaleString()} files read${info.building ? ', still reading more…' : ''}.`
            : ''}{' '}
          Ctrl+Alt+F opens this from anywhere.
        </p>
      </div>
    </div>
  )
}
