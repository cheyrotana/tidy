import { useSyncExternalStore } from 'react'

export interface Shared<T> {
  get: () => T
  set: (next: T | ((now: T) => T)) => void
  use: () => T
}

/** State that outlives the screen showing it. */
export function shared<T>(first: T): Shared<T> {
  let value = first
  const listeners = new Set<() => void>()
  const get = (): T => value
  const subscribe = (l: () => void): (() => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }
  return {
    get,
    set: (next) => {
      value = next instanceof Function ? next(value) : next
      listeners.forEach((l) => l())
    },
    use: () => useSyncExternalStore(subscribe, get)
  }
}
