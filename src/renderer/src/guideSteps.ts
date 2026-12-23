import type { Screen } from '../../shared/ipc'
import { BIN, isMac } from './lib'

interface Step {
  screen: Screen
  target: string
  title: string
  body: string
}

export const STEPS: Step[] = [
  {
    screen: 'home',
    target: 'status',
    title: 'What Tidy is doing',
    body: 'This line says whether Tidy sorts new files by itself. That is off until you switch it on in Settings.'
  },
  {
    screen: 'home',
    target: 'intray',
    title: 'Sort a folder',
    body: 'Choose any folder. Tidy works out what each file is about and which folder it belongs in. You choose the drive, and nothing moves until you press Sort.'
  },
  {
    screen: 'home',
    target: 'justfiled',
    title: 'Recently sorted',
    body: 'Everything Tidy did. Open shows the file, Move… puts it somewhere else (and Tidy learns), Undo puts it back. Undo everything puts all of them back.'
  },
  {
    screen: 'preview',
    target: 'review',
    title: 'Check before anything moves',
    body: 'Each file and the folder it would go into. Untick what should stay, then press Sort.'
  },
  {
    screen: 'home',
    target: 'search',
    title: 'Find any file',
    body: `Type a name, or words written inside a file, like “invoice toyota”. ${isMac ? '⌘⌥F' : 'Ctrl+Alt+F'} opens it from anywhere.`
  },
  {
    screen: 'settings',
    target: 'folders-watched',
    title: 'Your usual folders',
    body: 'Searched and cleaned up, and sorted by themselves if you switch that on. Downloads to start with. Add Desktop or any other folder, or sort a whole drive.'
  },
  {
    screen: 'settings',
    target: 'content',
    title: 'Sorted by what is inside',
    body: 'Tidy reads each file, so an invoice goes to Invoices and a networking lab to Networking › Labs. Add your own topics here.'
  },
  {
    screen: 'home',
    target: 'help',
    title: 'That is it',
    body: `Press this button to see this guide again. Nothing is ever deleted for good: removed files go to the ${BIN}.`
  }
]

const SEEN = 'tidy.guide.seen'
export const guideSeen = (): boolean => localStorage.getItem(SEEN) === '1'
export const markGuideSeen = (): void => localStorage.setItem(SEEN, '1')
