import type { Screen } from '../../shared/ipc'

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
    body: 'This line says which folders Tidy watches. New files there are sorted by themselves a few seconds after they arrive. Pause stops everything.'
  },
  {
    screen: 'home',
    target: 'intray',
    title: 'Sort what is waiting',
    body: 'Files that were already in your folders wait here. Tidy shows where each would go, and nothing moves until you say so.'
  },
  {
    screen: 'home',
    target: 'justfiled',
    title: 'Recently sorted',
    body: 'Everything Tidy did. Open shows the file, Move… puts it somewhere else (and Tidy learns), Undo puts it back.'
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
    body: 'Type a name, or words written inside a file, like “invoice toyota”. Ctrl+Alt+F opens it from anywhere in Windows.'
  },
  {
    screen: 'settings',
    target: 'folders-watched',
    title: 'Which folders to watch',
    body: 'Downloads to start with. Add Desktop or any other folder, or sort a whole drive.'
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
    body: 'Press this button to see this guide again. Nothing is ever deleted for good: removed files go to the Recycle Bin.'
  }
]

const SEEN = 'tidy.guide.seen'
export const guideSeen = (): boolean => localStorage.getItem(SEEN) === '1'
export const markGuideSeen = (): void => localStorage.setItem(SEEN, '1')
