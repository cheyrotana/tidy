import { useEffect, useState } from 'react'
import { baseName, samePath } from '../lib'
import { FolderIcon } from './icons'
import { Button, Chip } from './ui'

const driveName = (p: string): string => (/^[a-z]:\\?$/i.test(p) ? p.slice(0, 2) : baseName(p))

export default function SortTo({
  value,
  disabled,
  onChange
}: {
  value: string
  disabled?: boolean
  onChange: (path: string) => void
}): React.JSX.Element {
  const [drives, setDrives] = useState<string[]>([])
  useEffect(() => {
    void window.api.drives().then(setDrives)
  }, [])
  const onDrive = drives.some((d) => samePath(d, value))
  const choose = (path: string): void => {
    if (!disabled && !samePath(path, value)) onChange(path)
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {drives.map((d) => (
        <Chip key={d} on={samePath(d, value)} title={d} onClick={() => choose(d)}>
          {driveName(d)}
        </Chip>
      ))}
      {!onDrive && (
        <span className="max-w-[360px] truncate font-type text-[13px]" title={value}>
          {value}
        </span>
      )}
      <Button
        size="sm"
        icon={<FolderIcon />}
        disabled={disabled}
        onClick={() => void window.api.pickFolder().then((p) => p && choose(p))}
      >
        Other folder…
      </Button>
    </div>
  )
}
