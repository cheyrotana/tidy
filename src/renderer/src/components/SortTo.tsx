import { useEffect, useState } from 'react'
import { pickFolder } from '../browsing'
import { baseName, driveLabel, isMac, samePath } from '../lib'
import { DriveGlyph, FolderGlyph } from './FileTile'
import { PlusIcon, RulesIcon } from './icons'
import { Button, Options } from './ui'

// On a Mac the first place is a folder: Documents.
const placeIcon = (p: string): React.JSX.Element =>
  isMac && !p.startsWith('/Volumes/') ? (
    <FolderGlyph size={20} name={baseName(p)} />
  ) : (
    <DriveGlyph />
  )

export default function SortTo({
  value,
  rules,
  disabled,
  onChange
}: {
  /** Empty for "by your rules". */
  value: string
  rules?: boolean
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
          ...(rules ? [{ id: '', label: 'By your rules', icon: <RulesIcon /> }] : []),
          ...drives.map((d) => ({ id: d, label: driveLabel(d), icon: placeIcon(d) })),
          ...(drive || !value
            ? []
            : [
                {
                  id: value,
                  label: driveLabel(value),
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
        onClick={() => void pickFolder().then((p) => p && choose(p))}
      />
    </div>
  )
}
