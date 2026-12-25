import { useEffect, useState } from 'react'
import type { FileLook } from '../../../shared/types'
import { baseName, formatBytes, timeAgo } from '../lib'
import { FileTile } from './FileTile'
import { XIcon } from './icons'
import { Button, Spinner } from './ui'

export interface LookAt {
  path: string
  note?: string
}

export function One({ path, note }: LookAt): React.JSX.Element {
  const [look, setLook] = useState<FileLook | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    window.api.look(path).then(
      (l) => alive && setLook(l),
      () => alive && setFailed(true)
    )
    return () => {
      alive = false
    }
  }, [path])
  return (
    <figure className="m-0 flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex h-[46vh] items-center justify-center overflow-hidden rounded-2xl bg-field p-3">
        {!look && !failed && <Spinner />}
        {look?.image && (
          <img
            src={look.image}
            alt=""
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        )}
        {look && !look.image && look.text && (
          <p className="selectable m-0 h-full w-full overflow-y-auto text-[13px] leading-relaxed whitespace-pre-wrap text-muted">
            {look.text}
          </p>
        )}
        {(failed || (look && !look.image && !look.text)) && (
          <FileTile name={baseName(path)} size={84} />
        )}
      </div>
      <figcaption className="min-w-0 text-center">
        <span className="block truncate text-[15px] font-bold">{baseName(path)}</span>
        <span className="block text-[13px] text-muted tabular-nums">
          {[note, look && formatBytes(look.size), look && timeAgo(look.mtimeMs)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </figcaption>
    </figure>
  )
}

export default function Look({
  files,
  onClose
}: {
  files: LookAt[]
  onClose: () => void
}): React.JSX.Element {
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={baseName(files[0].path)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`relative flex gap-5 rounded-2xl border border-edge bg-panel p-6 pt-14 shadow-[0_24px_60px_rgba(0,0,0,.5)] ${
          files.length > 1 ? 'w-[min(960px,94vw)]' : 'w-[min(600px,94vw)]'
        }`}
      >
        <div className="absolute top-3.5 right-3.5">
          <Button size="sm" icon={<XIcon />} label="Close" autoFocus onClick={onClose} />
        </div>
        {files.map((f) => (
          <One key={f.path} {...f} />
        ))}
      </div>
    </div>
  )
}
