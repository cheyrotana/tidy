import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { flushSync } from 'react-dom'

const SETTLE_MS = 200
const EDGE = 70
const GRAB_PX = 5

interface Drag {
  id: string
  from: number
  to: number
  step: number
}

const place = <T>(items: T[], from: number, to: number): T[] => {
  const next = [...items]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

export function useReorder<T extends { id: string }>(
  items: T[],
  list: RefObject<HTMLElement | null>,
  onOrder: (next: T[]) => void,
  onStart: () => void
): {
  drag: Drag | null
  grab: (e: ReactPointerEvent, id: string, atOnce: boolean) => void
  wasDragged: () => boolean
  nudge: (id: string, by: -1 | 1) => void
  numberOf: (index: number) => number
  shiftOf: (index: number) => string | undefined
} {
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragged = useRef(false)
  const stop = useRef<AbortController | null>(null)
  const before = useRef<Map<string, number> | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  const rowsNow = (): HTMLElement[] => [...(list.current?.children ?? [])] as HTMLElement[]

  useLayoutEffect(() => {
    const was = before.current
    before.current = null
    if (!was || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    items.forEach((item, i) => {
      const row = rowsNow()[i]
      const gone = (was.get(item.id) ?? row.offsetTop) - row.offsetTop
      if (gone)
        row.animate([{ transform: `translateY(${gone}px)` }, { transform: 'none' }], {
          duration: 240,
          easing: 'cubic-bezier(0.3, 1.2, 0.5, 1)'
        })
    })
  })

  const nudge = (id: string, by: -1 | 1): void => {
    const from = items.findIndex((x) => x.id === id)
    if (!items[from + by]) return
    before.current = new Map(rowsNow().map((row, i) => [items[i].id, row.offsetTop]))
    onOrder(place(items, from, from + by))
  }

  const grab = (e: ReactPointerEvent, id: string, atOnce: boolean): void => {
    dragged.current = false
    if (e.button !== 0 || drag) return
    const from = items.findIndex((x) => x.id === id)
    const startY = e.clientY
    const held = startY - rowsNow()[from].getBoundingClientRect().top
    const scroller = list.current!.closest('main')
    const control = new AbortController()
    stop.current?.abort()
    stop.current = control
    const { signal } = control

    let boxes: { top: number; height: number }[] = []
    let step = 0
    let to = from
    let y = startY
    let frame = 0

    const follow = (): void => {
      const row = rowsNow()[from]
      const origin = list.current!.getBoundingClientRect().top
      const last = boxes[boxes.length - 1]
      const top = Math.max(
        boxes[0].top - 12,
        Math.min(last.top + last.height - boxes[from].height + 12, y - held - origin)
      )
      row.style.transform = `translateY(${top - boxes[from].top}px)`
      const bottom = top + boxes[from].height
      let next = from
      boxes.forEach((b, i) => {
        const middle = b.top + b.height / 2
        if (i > from && bottom > middle) next = i
        if (i < from && top < middle) next = Math.min(next, i)
      })
      if (next !== to) {
        to = next
        setDrag({ id, from, to, step })
      }
    }
    const crawl = (): void => {
      if (scroller) {
        const view = scroller.getBoundingClientRect()
        const push = y < view.top + EDGE ? -9 : y > view.bottom - EDGE ? 9 : 0
        if (push) {
          scroller.scrollTop += push
          follow()
        }
      }
      frame = requestAnimationFrame(crawl)
    }
    const lift = (): void => {
      dragged.current = true
      flushSync(onStart)
      const rows = rowsNow()
      const first = rows[0].offsetTop
      boxes = rows.map((r) => ({ top: r.offsetTop - first, height: r.offsetHeight }))
      step =
        rows.length > 1 ? boxes[from].height + boxes[1].top - boxes[0].height : boxes[from].height
      setDrag({ id, from, to, step })
      frame = requestAnimationFrame(crawl)
    }
    const drop = (keep: boolean): void => {
      control.abort()
      if (!boxes.length) return
      if (!keep) to = from
      setDrag({ id, from, to, step })
      const row = rowsNow()[from]
      const gap = step - boxes[from].height
      const passed =
        to > from
          ? boxes.slice(from + 1, to + 1).reduce((n, b) => n + b.height + gap, 0)
          : -boxes.slice(to, from).reduce((n, b) => n + b.height + gap, 0)
      row.style.transition = `transform ${SETTLE_MS}ms cubic-bezier(0.2, 0.9, 0.3, 1)`
      row.style.transform = `translateY(${passed}px)`
      setTimeout(() => {
        row.style.transition = ''
        row.style.transform = ''
        flushSync(() => {
          setDrag(null)
          if (to !== from) onOrder(place(items, from, to))
        })
      }, SETTLE_MS)
    }

    signal.addEventListener('abort', () => cancelAnimationFrame(frame))
    window.addEventListener(
      'pointermove',
      (m) => {
        y = m.clientY
        if (!boxes.length && Math.abs(y - startY) > GRAB_PX) lift()
        if (boxes.length) follow()
      },
      { signal }
    )
    window.addEventListener('pointerup', () => drop(true), { signal })
    window.addEventListener('pointercancel', () => drop(false), { signal })
    window.addEventListener('keydown', (k) => k.key === 'Escape' && drop(false), { signal })
    if (atOnce) lift()
  }

  return {
    drag,
    grab,
    nudge,
    wasDragged: () => dragged.current,
    numberOf: (i) => {
      if (!drag) return i + 1
      if (i === drag.from) return drag.to + 1
      if (i > drag.from && i <= drag.to) return i
      if (i < drag.from && i >= drag.to) return i + 2
      return i + 1
    },
    shiftOf: (i) => {
      if (!drag || i === drag.from) return undefined
      if (i > drag.from && i <= drag.to) return `translateY(${-drag.step}px)`
      if (i < drag.from && i >= drag.to) return `translateY(${drag.step}px)`
      return 'translateY(0)'
    }
  }
}
