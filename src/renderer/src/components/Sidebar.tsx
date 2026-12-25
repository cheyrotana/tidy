import { browse } from '../browsing'
import type { Screen } from '../../../shared/ipc'
import type { Status } from '../../../shared/types'
import { baseName, CTRL, isMac, useLive } from '../lib'
import { FolderGlyph } from './FileTile'
import { DownloadIcon, HelpIcon, PauseIcon, PlayIcon, RefreshIcon, SearchIcon } from './icons'
import { driveStage, spaceBusy } from '../scans'
import { useSizeScan } from '../sizeScan'
import { Button, Spinner } from './ui'

const PAGES: { screen: Screen; label: string; also?: Screen[] }[] = [
  { screen: 'home', label: 'Home', also: ['drive', 'folder', 'preview'] },
  { screen: 'space', label: 'Free up space' },
  { screen: 'rules', label: 'Rules' },
  { screen: 'settings', label: 'Settings' }
]

function describe(s: Status): { title: string; line?: string; bad?: boolean } {
  const watched = [...new Set([...s.watching, ...s.apps].map(baseName))]
  if (!s.autoSort) return { title: 'Automatic sorting off' }
  if (s.paused) return { title: 'Paused' }
  if (s.problems.length)
    return {
      title: `Can’t watch ${baseName(s.problems[0].folder)}`,
      line: `${s.problems[0].error}`,
      bad: true
    }
  if (!watched.length) return { title: 'No folders chosen' }
  return {
    title: s.today.files ? `${s.today.files} sorted today` : 'Watching for new files',
    line: watched.join(', ')
  }
}

export default function Sidebar({
  screen,
  status,
  go,
  search,
  help
}: {
  screen: Screen
  status: Status | null
  go: (s: Screen) => void
  search: () => void
  help: () => void
}): React.JSX.Element {
  const sizing = useSizeScan().queue.length > 0
  const clearing = !!spaceBusy.use()
  const looking = driveStage.use().at === 'looking'
  const scanning = (page: Screen): boolean =>
    page === 'space' ? sizing || clearing : page === 'home' && looking
  const [shelves] = useLive(() => window.api.shelves())
  const [version] = useLive(() => window.api.version())
  const update = version?.next
  const state = status && describe(status)
  const at = PAGES.findIndex((p) => screen === p.screen || p.also?.includes(screen))
  const togglePause = async (): Promise<void> => {
    const s = await window.api.getSettings()
    await window.api.saveSettings({ ...s, paused: !s.paused })
  }
  return (
    <aside className="flex w-[236px] shrink-0 flex-col">
      <div
        className={`drag flex shrink-0 items-center gap-2 pr-4 pl-6 ${isMac ? 'pt-11 pb-2' : 'pt-4 pb-2'}`}
      >
        <FolderGlyph size={30} />
        <span className="mr-auto pl-0.5 font-title text-[23px] leading-none font-bold tracking-tight">
          Tidy
        </span>
        <Button
          size="sm"
          icon={<HelpIcon />}
          label="How to use Tidy"

          data-guide="help"
          onClick={help}
        />
        <Button
          size="sm"
          icon={<SearchIcon />}
          label={`Find a file (${CTRL}K)`}

          data-guide="search"
          onClick={search}
        />
      </div>

      <nav className="relative mt-4 mb-4 flex shrink-0 flex-col">
        {at >= 0 && <span aria-hidden="true" className="nav-block" style={{ top: at * 38 }} />}
        {PAGES.map((p, i) => {
          const current = i === at
          return (
            <button
              key={p.screen}
              type="button"
              aria-current={current ? 'page' : undefined}
              onClick={() => go(p.screen)}
              className="nav-item"
            >
              {p.label}
              {scanning(p.screen) && (
                <span role="status" aria-label="Scanning drives" className="ml-auto flex">
                  <Spinner />
                </span>
              )}
              {p.screen === 'home' && !!status?.inbox && (
                <span
                  className={`ml-auto rounded-md px-1.5 font-sans text-[13px] leading-5 font-bold tabular-nums ${current ? 'bg-ink text-accent' : 'bg-accent text-ink'}`}
                >
                  {status.inbox}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="min-h-0 quiet-scroll flex-1 overflow-y-auto px-3">
        {!!shelves?.length && (
          <>
            <h2 className="m-0 px-4 pb-1.5 text-[13px] font-semibold text-muted">Sorted into</h2>
            <ul className="m-0 list-none p-0">
              {shelves.map((s) => (
                <li key={s.path}>
                  <button
                    type="button"
                    title={s.path}
                    onClick={() => browse(s.path)}
                    className="flex h-9 w-full cursor-pointer items-center gap-[18px] rounded-lg px-4 text-left text-[13.5px] transition-colors hover:bg-panel"
                  >
                    <FolderGlyph size={20} name={s.name} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="text-[12.5px] text-muted tabular-nums">
                      {s.files.toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {state && (
        <div data-guide="status" className="flex shrink-0 items-center gap-3 px-6 py-4">
          <div className="min-w-0 flex-1">
            <p className={`m-0 text-[13.5px] font-bold ${state.bad ? 'text-bad' : ''}`}>
              {state.title}
            </p>
            {state.line && (
              <p
                title={state.line}
                className={`m-0 text-[12.5px] text-muted ${state.bad ? '' : 'truncate'}`}
              >
                {state.line}
              </p>
            )}
          </div>
          {update && (
            <Button
              size="sm"
              variant="primary"
              icon={update.how === 'restart' ? <RefreshIcon /> : <DownloadIcon />}
              label={
                update.how === 'restart'
                  ? `Restart to update to ${update.version}`
                  : `Download Tidy ${update.version}`
              }
              onClick={() => void window.api.applyUpdate()}
            />
          )}
          {status.autoSort && (
            <Button
              size="sm"
              icon={status.paused ? <PlayIcon /> : <PauseIcon />}
              label={status.paused ? 'Resume' : 'Pause'}
              onClick={() => void togglePause()}
            />
          )}
        </div>
      )}
    </aside>
  )
}
