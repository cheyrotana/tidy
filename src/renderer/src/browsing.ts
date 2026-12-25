import { shared } from './store'

export interface Browsing {
  path: string
  places?: string[]
  onPick?: (folder: string | null) => void
}

export const browsing = shared<Browsing | null>(null)

export const closeBrowser = (picked: string | null = null): void => {
  const now = browsing.get()
  browsing.set(null)
  now?.onPick?.(picked)
}

export const browse = (path: string): void => {
  closeBrowser()
  browsing.set({ path })
}

let last: string | null = null

export async function pickFolder(): Promise<string | null> {
  const { places, system } = await window.api.pickPlaces()
  if (system || !places.length) return window.api.pickFolder()
  closeBrowser()
  const picked = await new Promise<string | null>((onPick) =>
    browsing.set({ path: last ?? places[0], places, onPick })
  )
  if (picked) last = picked
  return picked
}
