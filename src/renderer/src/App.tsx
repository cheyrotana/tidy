import { useEffect, useState } from 'react'
import type { Screen } from '../../shared/ipc'
import Guide from './components/Guide'
import { CTRL, errorText, isMac, undoLast } from './lib'
import Search from './components/Search'
import { guideSeen } from './guideSteps'
import { BackIcon, HelpIcon, Logo, SearchIcon, SettingsIcon, UndoIcon } from './components/icons'
import { Button } from './components/ui'
import { useLive } from './lib'
import Home from './screens/Home'
import DriveSort from './screens/DriveSort'
import Space from './screens/Space'
import Review from './screens/Review'
import Rules from './screens/Rules'
import SettingsScreen from './screens/Settings'
import Welcome from './screens/Welcome'

export default function App(): React.JSX.Element | null {
  const [setupDone, setSetupDone] = useState<boolean | null>(null)
  const [screen, setScreen] = useState<Screen>('home')
  const [folder, setFolder] = useState<string | null>(null)
  const sortFolder = async (): Promise<void> => {
    const picked = await window.api.pickFolder()
    if (!picked) return
    setFolder(picked)
    setScreen('folder')
  }
  const [guide, setGuide] = useState(false)
  const [searching, setSearching] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearching(true)
      }
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        void undoLast()
          .then(setToast)
          .catch((err) => setToast(errorText(err)))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [status] = useLive(() => window.api.status())

  useEffect(() => {
    void window.api.setupDone().then(setSetupDone)
    return window.api.onNavigate((s) =>
      s === 'search' ? setSearching(true) : setScreen(s as Screen)
    )
  }, [])

  if (setupDone === null) return null
  if (!setupDone) {
    return (
      <Welcome
        onDone={(next) => {
          setSetupDone(true)
          setScreen(next)
          if (!guideSeen()) setGuide(true)
        }}
      />
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* Right padding leaves room for the window's own minimise / close buttons. */}
      <header
        className={`drag flex h-16 shrink-0 items-center gap-4 ${isMac ? 'pr-9 pl-[92px]' : 'pr-[150px] pl-9'}`}
      >
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="flex cursor-pointer items-center gap-2.5 border-0 bg-transparent font-type text-[20px] font-bold text-manila"
        >
          <Logo />
          Tidy
        </button>
        {screen !== 'home' && (
          <Button size="sm" icon={<BackIcon />} onClick={() => setScreen('home')}>
            Home
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-label={`Find a file (${CTRL}K)`}
            data-guide="search"
            onClick={() => setSearching(true)}
            className="flex h-8 w-[240px] cursor-pointer items-center gap-2 rounded-lg border border-[#bfb194] bg-[#ece3cf] px-3 text-[13px] text-ink-muted shadow-[0_1px_0_rgba(0,0,0,.25)] hover:bg-[#f2eadb]"
          >
            <SearchIcon />
            Find a file…
            <kbd className="ml-auto font-type text-[11px]">{CTRL}K</kbd>
          </button>
          <Button
            size="sm"
            icon={<SettingsIcon />}
            onClick={() => setScreen('settings')}
            aria-current={screen === 'settings' ? 'page' : undefined}
          >
            Settings
          </Button>
          <Button
            size="sm"
            icon={<HelpIcon />}
            label="How to use Tidy"
            data-guide="help"
            onClick={() => setGuide(true)}
          />
        </div>
      </header>
      {guide && <Guide go={setScreen} onClose={() => setGuide(false)} />}
      {searching && <Search onClose={() => setSearching(false)} />}
      {toast && (
        <div
          role="status"
          className="paper on-paper fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-lg px-5 py-3 text-[14px] shadow-[0_12px_28px_rgba(0,0,0,.45)]"
        >
          <UndoIcon />
          {toast}
          <span className="text-[12px] text-ink-muted">{CTRL}Z again for the one before</span>
        </div>
      )}

      <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6 overflow-x-hidden px-9 pt-3 pb-10">
          {screen === 'home' && (
            <Home
              go={setScreen}
              status={status ?? null}
              search={() => setSearching(true)}
              sortFolder={() => void sortFolder()}
            />
          )}
          {screen === 'preview' && <Review key="preview" kind="preview" go={setScreen} />}
          {screen === 'folder' && folder && (
            <Review
              key={folder}
              kind="folder"
              folder={folder}
              pickAnother={() => void sortFolder()}
              go={setScreen}
            />
          )}
          {screen === 'inbox' && <Review key="inbox" kind="inbox" go={setScreen} />}
          {screen === 'rules' && <Rules />}
          {screen === 'settings' && <SettingsScreen go={setScreen} />}
          {screen === 'drive' && <DriveSort go={setScreen} />}
          {screen === 'space' && <Space />}
        </div>
      </main>
    </div>
  )
}
