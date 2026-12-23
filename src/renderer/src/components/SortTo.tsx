import { useEffect, useState } from 'react'
import { baseName, samePath } from '../lib'
import { DriveGlyph, FolderGlyph } from './FileTile'
import { PlusIcon } from './icons'
import { Button, Options } from './ui'

const driveName = (p: string): string => {
  const letter = /^([a-z]):\\?$/i.exec(p)?.[1]
  return letter ? `Drive ${letter.toUpperCase()}` : baseName(p)
}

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
  const drive = drives.find((d) => samePath(d, value))
  const choose = (path: string): void => {
    if (!disabled && !samePath(path, value)) onChange(path)
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Options
        name="Save sorted files to"
        value={drive ?? value}
        onChange={choose}
        options={[
          ...drives.map((d) => ({ id: d, label: driveName(d), icon: <DriveGlyph /> })),
          ...(drive
            ? []
            : [
                {
                  id: value,
                  label: driveName(value),
                  icon: <FolderGlyph size={20} name={baseName(value)} />
                }
              ])
        ]}
      />
      <Button
        size="sm"
        icon={<PlusIcon />}
        label="Choose another folder"
        disabled={disabled}
        onClick={() => void window.api.pickFolder().then((p) => p && choose(p))}
      />
    </div>
  )
}
