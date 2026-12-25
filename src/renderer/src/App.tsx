import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import type { Screen } from '../../shared/ipc'
import { closeBrowser, pickFolder } from './browsing'
import Guide from './components/Guide'
import { errorText, lastSorted, useLive, type GoingBack } from './lib'
import { isMoving } from './useSorting'
import { Picture } from './components/Scene'
import Search from './components/Search'
import { guideSeen } from './guideSteps'
import Sidebar from './components/Sidebar'
import Home from './screens/Home'
import Space from './screens/Space'
import Review from './screens/Review'
import Rules from './screens/Rules'
import SettingsScreen from './screens/Settings'
import Welcome from './screens/Welcome'

type Way = 'up' | 'down' | 'in' | 'out'

const ORDER: Screen[] = ['home', 'space', 'rules', 'settings']
const wayTo = (from: Screen, to: Screen): Way => {
  if (!ORDER.includes(to)) return 'in'
  if (!ORDER.includes(from) && to === 'home') return 'out'
  return ORDER.indexOf(to) >= ORDER.indexOf(from) ? 'down' : 'up'
}

export default function App(): React.JSX.Element | null {
  const [setupDone] = useLive(() => window.api.setupDone())
  const [screen, setScreen] = useState<Screen>('home')
  const [shown, setShown] = useState<{ screen: Screen; way: Way }>({ screen, way: 'down' })
  if (shown.screen !== screen) setShown({ screen, way: wayTo(shown.screen, screen) })
  const [goingBack, setGoingBack] = useState<GoingBack | null>(null)
  const go = useCallback((to: Screen): void => {
    setGoingBack(null)
    setScreen(to)
  }, [])
  const [folder, setFolder] = useState<string | null>(null)
  useLayoutEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0)
  }, [screen, folder])
  const sortFolder = async (): Promise<void> => {
    const picked = await pickFolder()
    if (!picked) return
    setFolder(picked)
    go('folder')
  }
  const [guide, setGuide] = useState(false)
  const [searching, setSearching] = useState(false)
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        closeBrowser()
        setSearching(true)
      }
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select')
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        if (isMoving()) return
        void lastSorted()
          .then((last) => {
            if (!last) return setToast({ text: 'Nothing to put back' })
            closeBrowser()
            setGoingBack(last)
            setScreen('home')
          })
          .catch((err) => setToast({ text: errorText(err), bad: true }))
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [status] = useLive(() => window.api.status())

  useEffect(() => {
    return window.api.onNavigate((s) => {
      closeBrowser()
      if (s === 'search') setSearching(true)
      else go(s as Screen)
    })
  }, [go])

  if (setupDone === null) return null
  if (!setupDone) {
    return (
      <Welcome
        onDone={() => {
          if (!guideSeen()) setGuide(true)
        }}
      />
    )
  }

  return (
    <div className="flex h-full">
      <Sidebar
        screen={screen}
        status={status}
        go={go}
        search={() => setSearching(true)}
        help={() => setGuide(true)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="drag h-11 shrink-0" />
        <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div
            key={screen === 'folder' ? `folder ${folder}` : screen === 'drive' ? 'home' : screen}
            data-way={shown.way}
            className="page @container mx-auto flex min-h-full max-w-[1000px] flex-col gap-5 px-8 pt-1"
          >
            {(screen === 'home' || screen === 'drive') && (
              <Home
                drive={screen === 'drive'}
                go={go}
                status={status}
                sortFolder={() => void sortFolder()}
                goingBack={goingBack}
                onBack={(f) => !isMoving() && setGoingBack(f)}
              />
            )}
            {screen === 'preview' && <Review key="preview" kind="preview" go={go} />}
            {screen === 'folder' && folder && (
              <Review
                key={folder}
                kind="folder"
                folder={folder}
                pickAnother={() => void sortFolder()}
                go={go}
              />
            )}
            {screen === 'rules' && <Rules />}
            {screen === 'settings' && <SettingsScreen />}
            {screen === 'space' && <Space />}
          </div>
        </main>
      </div>
      {guide && <Guide go={go} onClose={() => setGuide(false)} />}
      {searching && <Search onClose={() => setSearching(false)} />}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-edge bg-raise py-3 pr-6 pl-4 text-[15px] font-bold shadow-[0_12px_32px_rgba(0,0,0,.4)]"
        >
          <Picture kind={toast.bad ? 'error' : 'back'} height={34} />
          {toast.text}
        </div>
      )}
    </div>
  )
}
