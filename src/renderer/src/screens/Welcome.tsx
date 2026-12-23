import { useEffect, useState } from 'react'
import type { Screen } from '../../../shared/ipc'
import type { Settings } from '../../../shared/types'
import { EyeIcon, FolderIcon, Logo } from '../components/icons'
import { Button, Checkbox, Hand, Paper, Spinner, Sticky } from '../components/ui'
import { errorText, pathParts, useKnown, BIN, isMac } from '../lib'

export default function Welcome({ onDone }: { onDone: (next: Screen) => void }): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [settings, setSettings] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.api.getSettings().then(setSettings)
  }, [])

  const finish = async (next: Screen): Promise<void> => {
    if (!settings) return
    setBusy(true)
    setError(null)
    try {
      await window.api.saveSettings({ ...settings, paused: false })
      onDone(next)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const anyFolder = settings?.folders.some((f) => f.enabled)

  return (
    <div className="flex h-full flex-col">
      <div
        className={`drag flex h-16 shrink-0 items-center gap-2.5 ${isMac ? 'pl-[92px]' : 'pl-9'} font-type text-[20px] font-bold text-manila`}
      >
        <Logo />
        Tidy
      </div>
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-8 pt-4 pb-10">
        <div className="flex w-full max-w-[600px] flex-col gap-6">
          {/* A typed letter, the first thing on the desk. */}
          <Paper className="rotate-[-0.4deg] px-10 pt-8 pb-7">
            <p className="m-0 font-type text-[13px] text-ink-muted">
              {new Date().toLocaleDateString([], { day: 'numeric', month: 'long' }).toUpperCase()}
            </p>
            <h1 className="mt-3 mb-0 font-type text-[26px] font-bold">Welcome to Tidy.</h1>
            <div className="mt-3 flex flex-col gap-2.5 font-type text-[15px] leading-relaxed">
              <p className="m-0">
                Pick any folder, and Tidy shows where each file in it would go (Invoices, PDFs,
                Images and so on). Files move when you press Sort.
              </p>
              <p className="m-0">
                Every move can be undone. Nothing is deleted for good, and nothing is ever written
                over. Exact copies go to the {BIN}, so you can still get them back.
              </p>
            </div>
            <Hand className="mt-4 block !text-[26px]">Tidy</Hand>
          </Paper>

          <Paper className="px-7 py-5">
            <h2 className="m-0 font-type text-[15px] font-bold uppercase">Your usual folders</h2>
            {!settings ? (
              <div className="py-4">
                <Spinner />
              </div>
            ) : (
              <ul className="m-0 mt-2 list-none p-0">
                {settings.folders.map((f, i) => (
                  <li key={f.path} className="border-b border-paper-line last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-3 py-3">
                      <Checkbox
                        label={f.path}
                        checked={f.enabled}
                        onChange={(v) =>
                          setSettings({
                            ...settings,
                            folders: settings.folders.map((x, j) =>
                              j === i ? { ...x, enabled: v } : x
                            )
                          })
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-type text-[15px] font-bold">
                          {pathParts(f.path, known).join(' › ')}
                        </span>
                        <span className="block truncate text-[12px] text-ink-muted">{f.path}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <label className="mt-1 flex cursor-pointer items-center gap-3 border-t border-dashed border-paper-dash pt-3.5">
              <Checkbox
                label="Sort new files automatically"
                checked={!!settings?.autoSort}
                onChange={(v) => settings && setSettings({ ...settings, autoSort: v })}
              />
              <span>
                <span className="block font-semibold">Sort new files automatically</span>
                <span className="block text-[12.5px] text-ink-muted">
                  New files in the folders ticked above are sorted as they arrive. Leave this off to
                  sort only when you press Sort.
                </span>
              </span>
            </label>
            {settings?.autoSort && (
              <label className="mt-3 flex cursor-pointer items-center gap-3">
                <Checkbox
                  label="Ask me before filing new files"
                  checked={settings?.mode === 'ask'}
                  onChange={(v) =>
                    settings && setSettings({ ...settings, mode: v ? 'ask' : 'auto' })
                  }
                />
                <span>
                  <span className="block font-semibold">Ask me first</span>
                  <span className="block text-[12.5px] text-ink-muted">
                    New files wait in the in-tray until you say yes. You can change this later.
                  </span>
                </span>
              </label>
            )}
          </Paper>

          {error && <Sticky tone="pink">{error}</Sticky>}

          <div className="flex items-center justify-end gap-2.5">
            <Button
              icon={<EyeIcon />}
              disabled={!settings || busy}
              onClick={() => void finish('preview')}
            >
              Show me what it would do first
            </Button>
            <Button
              variant="primary"
              icon={busy ? <Spinner /> : <FolderIcon />}
              disabled={!settings || busy || (settings.autoSort && !anyFolder)}
              onClick={() => void finish('home')}
            >
              Start using Tidy
            </Button>
          </div>
          <p className="m-0 text-center text-[12.5px] text-desk-muted">
            Files already in these folders are only touched when you press <b>Sort</b> yourself.
          </p>
        </div>
      </div>
    </div>
  )
}
