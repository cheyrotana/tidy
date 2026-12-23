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
    target: 'intray',
    title: 'Sort a folder',
    body: 'Pick one, check the list, press ✓.'
  },
  {
    screen: 'home',
    target: 'justfiled',
    title: 'Changed your mind?',
    body: 'Put any file back from here.'
  },
  {
    screen: 'home',
    target: 'search',
    title: 'Find any file',
    body: 'By its name, or by words inside it.'
  },
  {
    screen: 'settings',
    target: 'mode',
    title: 'Let it run by itself',
    body: 'New files get sorted as they arrive.'
  }
]

const SEEN = 'tidy.guide.seen'
export const guideSeen = (): boolean => localStorage.getItem(SEEN) === '1'
export const markGuideSeen = (): void => localStorage.setItem(SEEN, '1')
