import { useEffect, useState } from 'react'
import type { Category, KindCounts, Settings } from '../../../shared/types'
import FolderStack from '../components/FolderStack'
import { FolderGlyph } from '../components/FileTile'
import { ArrowIcon } from '../components/icons'
import { Notice, Panel, Spinner, Toggle } from '../components/ui'
import { errorText, pathParts, samePath, useKnown } from '../lib'

const ROW =
  'flex min-h-[54px] items-center gap-3.5 border-b border-line text-[15px] font-medium last:border-b-0'

const total = (all: KindCounts[]): KindCounts => {
  const sum: KindCounts = {}
  for (const counts of all)
    for (const [kind, n] of Object.entries(counts) as [Category, number][])
      sum[kind] = (sum[kind] ?? 0) + n
  return sum
}

export default function Welcome({ onDone }: { onDone: () => void }): React.JSX.Element {
  const known = useKnown()?.folders ?? null
  const [settings, setSettings] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void Promise.all([window.api.getSettings(), window.api.usualFolders()]).then(([s, usual]) =>
      setSettings({
        ...s,
        folders: usual.map(
          (path) => s.folders.find((f) => samePath(f.path, path)) ?? { path, enabled: false }
        )
      })
    )
  }, [])

  // Only folders that are switched on: macOS asks the user before each folder is opened.
  const chosen = JSON.stringify(settings?.folders.filter((f) => f.enabled).map((f) => f.path) ?? [])
  const [counts, setCounts] = useState<KindCounts>({})
  useEffect(() => {
    let alive = true
    void Promise.all((JSON.parse(chosen) as string[]).map((p) => window.api.countKinds(p))).then(
      (all) => alive && setCounts(total(all))
    )
    return () => {
      alive = false
    }
  }, [chosen])

  const finish = async (): Promise<void> => {
    if (!settings) return
    setBusy(true)
    setError(null)
    try {
      const folders = settings.folders.filter((f) => f.enabled)
      await window.api.saveSettings({ ...settings, folders, paused: false })
      onDone()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const anyFolder = settings?.folders.some((f) => f.enabled)

  const setup = (patch: Partial<Settings>): void => setSettings((s) => (s ? { ...s, ...patch } : s))

  return (
    <div className="flex h-full">
      <div className="drag relative w-[44%] max-w-[540px] shrink-0 bg-side">
        <FolderStack counts={counts} />
        <div className="relative flex items-center gap-3 px-9 pt-9 font-title text-[26px] font-bold tracking-tight">
          <FolderGlyph size={36} />
          Tidy
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="drag h-11 shrink-0" />
        <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-11">
          <div className="mx-auto flex min-h-full max-w-[440px] flex-col justify-center gap-5">
            <h1 className="m-0 mb-2 font-title text-[42px] leading-none font-extrabold tracking-[-0.03em]">
              Which folders get messy?
            </h1>
            {settings ? (
              <>
                <Panel className="px-5">
                  {settings.folders.map((f, i) => (
                    <div key={f.path} className={ROW}>
                      <FolderGlyph />
                      <span className="flex-1">{pathParts(f.path, known).join(' › ')}</span>
                      <Toggle
                        checked={f.enabled}
                        label={`Use ${f.path}`}
                        onChange={(v) =>
                          setup({
                            folders: settings.folders.map((x, j) =>
                              j === i ? { ...x, enabled: v } : x
                            )
                          })
                        }
                      />
                    </div>
                  ))}
                </Panel>
                <Panel className="px-5">
                  <div className={ROW}>
                    <span className="flex-1">Sort new files automatically</span>
                    <Toggle
                      checked={settings.autoSort}
                      label="Sort new files automatically"
                      onChange={(v) => setup({ autoSort: v })}
                    />
                  </div>
                  {settings.autoSort && (
                    <div className={ROW}>
                      <span className="flex-1">Ask me first</span>
                      <Toggle
                        checked={settings.mode === 'ask'}
                        label="Ask me first"
                        onChange={(v) => setup({ mode: v ? 'ask' : 'auto' })}
                      />
                    </div>
                  )}
                </Panel>
              </>
            ) : (
              <Spinner />
            )}
            {error && <Notice tone="bad">{error}</Notice>}
            <button
              type="button"
              aria-label="Start using Tidy"
              disabled={!settings || busy || (settings.autoSort && !anyFolder)}
              onClick={() => void finish()}
              className="group flex h-[58px] shrink-0 cursor-pointer items-center justify-between rounded-2xl bg-accent px-5 font-title text-[19px] font-bold text-ink transition-colors enabled:hover:bg-accent-hi disabled:cursor-default disabled:opacity-45"
            >
              Start
              <span className="transition-transform group-enabled:group-hover:translate-x-1 [&_svg]:size-6">
                {busy ? <Spinner /> : <ArrowIcon />}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
