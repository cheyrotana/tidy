import { useEffect, useMemo, useRef, useState } from 'react'
import { categoryOf, splitName } from '../../../shared/classify'
import { COLOR, folderColor } from '../fileColors'
import { KindArt } from './FileTile'

/** 'back' is the pile the other way round: out of the folders again. */
export type Look = 'pile' | 'belt' | 'back'

export interface Item {
  name: string
  folder: string
}

const FOLDERS = 5
const SAMPLE = { pile: 30, belt: 20, back: 30 }
const FLY_MS = 580
const DROP_MS = 340
const TILE = 48
const HEIGHT = 330
const FOLDER_TOP = 206

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const spot = (i: number, salt: number): number => {
  const v = Math.sin((i + 1) * salt) * 9999
  return v - Math.floor(v)
}
const at = (x: number, y: number, turn = 0, size = 1): string =>
  `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${size})`

export default function Sorting({
  look,
  items,
  done,
  ended,
  onEnd
}: {
  look: Look
  items: Item[]
  done: number
  ended: boolean
  onEnd: () => void
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const real = useRef(0)
  const over = useRef({ ended, onEnd })
  useEffect(() => {
    real.current = ended ? 1 : done / items.length
    over.current = { ended, onEnd }
  }, [done, ended, onEnd, items.length])

  const { folders, tiles } = useMemo(() => {
    const sizes = new Map<string, number>()
    for (const f of items) sizes.set(f.folder, (sizes.get(f.folder) ?? 0) + 1)
    const names = [...sizes].sort((a, b) => b[1] - a[1]).map(([name]) => name)
    const shown = names.length > FOLDERS ? names.slice(0, FOLDERS - 1) : names
    const place = (f: Item): number => {
      const n = shown.indexOf(f.folder)
      return n < 0 ? shown.length : n
    }
    const labels = names.length > shown.length ? [...shown, 'Others'] : shown
    const count = Math.min(SAMPLE[look], items.length)
    return {
      folders: labels.map((name, i) => ({
        name,
        color: folderColor(name),
        total: items.filter((f) => place(f) === i).length
      })),
      tiles: Array.from({ length: count }, (_, i) => {
        const f = items[Math.floor((i * items.length) / count)]
        return {
          into: place(f),
          kind: categoryOf(f.name, splitName(f.name).ext),
          turn: spot(i, 53.1)
        }
      }).sort((a, b) => a.turn - b.turn)
    }
  }, [items, look])
  const [landed, setLanded] = useState<number[]>([])

  useEffect(() => {
    const root = box.current
    if (!root) return
    let live = true
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const els = [...root.querySelectorAll<HTMLElement>('[data-tile]')]
    const bins = [...root.querySelectorAll<HTMLElement>('[data-bin]')]
    const width = root.clientWidth
    const middle = (i: number): number => bins[i].offsetLeft + bins[i].offsetWidth / 2 - TILE / 2
    const rest = tiles.map((_, i) => ({
      x: width / 2 - TILE / 2 + (spot(i, 12.9) - 0.5) * Math.min(340, 90 + tiles.length * 16),
      y: 74 + spot(i, 78.2) * 56,
      turn: spot(i, 37.7) * 80 - 40
    }))
    const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
      if (!calm) el.animate(frames, { fill: 'both', ...options })
    }
    els.forEach((el, i) => {
      const { x, y, turn } = rest[i]
      el.style.opacity = look === 'pile' && !calm ? '1' : '0'
      if (look === 'pile')
        play(el, [{ transform: at(x, -90) }, { transform: at(x, y, turn) }], {
          duration: 300,
          delay: i * 8,
          easing: 'cubic-bezier(0.3, 1.3, 0.5, 1)'
        })
    })
    const gap = Math.max(look === 'belt' ? 90 : 45, Math.min(170, 1200 / tiles.length))
    const flights: Promise<void>[] = []
    let leaves = -Infinity
    const send = async (i: number): Promise<void> => {
      const el = els[i]
      const bin = tiles[i].into
      const x = middle(bin)
      const bounce = (): void => {
        if (calm) return
        bins[bin].lastElementChild?.animate(
          [
            { transform: 'none' },
            { transform: 'scale(1.08, 0.93) translateY(4px)' },
            { transform: 'none' }
          ],
          { duration: 240, easing: 'ease-out' }
        )
      }
      if (look === 'back') {
        const to = rest[i]
        el.style.transform = at(to.x, to.y, to.turn)
        el.style.opacity = '1'
        bounce()
        setLanded((l) => [...l, i])
        play(
          el,
          [
            { transform: at(x, FOLDER_TOP + 34) },
            { transform: at(x, FOLDER_TOP - 38), offset: 0.22 },
            { transform: at((to.x + x) / 2, 22, to.turn / 2, 1.12), offset: 0.55 },
            { transform: at(to.x, to.y, to.turn) }
          ],
          { duration: FLY_MS, easing: 'cubic-bezier(0.4, 0.05, 0.3, 1)' }
        )
        return pause(FLY_MS)
      }
      if (look === 'pile') {
        const from = rest[i]
        el.style.zIndex = '15'
        play(
          el,
          [
            { transform: at(from.x, from.y, from.turn) },
            { transform: at((from.x + x) / 2, 22, from.turn / 2, 1.12), offset: 0.45 },
            { transform: at(x, FOLDER_TOP - 38), offset: 0.78 },
            { transform: at(x, FOLDER_TOP + 34) }
          ],
          { duration: FLY_MS, easing: 'cubic-bezier(0.4, 0.05, 0.3, 1)' }
        )
        await pause(FLY_MS)
      } else {
        const ride = (x + 70) * 1.1
        el.style.opacity = calm ? '0' : '1'
        if (calm) await pause(ride)
        else {
          const trip = el.animate([{ transform: at(-70, 68) }, { transform: at(x, 68) }], {
            fill: 'both',
            duration: ride
          })
          // Two files sent during one slow frame would otherwise start together and overlap.
          leaves = Math.max(Number(document.timeline.currentTime), leaves + gap)
          trip.startTime = leaves
          await trip.finished.catch(() => {})
        }
        if (!live) return
        play(
          el,
          [
            { transform: at(x, 68) },
            { transform: at(x + 6, 150, 9), offset: 0.45 },
            { transform: at(x, FOLDER_TOP + 34) }
          ],
          { duration: DROP_MS, easing: 'ease-in' }
        )
        await pause(DROP_MS)
      }
      if (!live) return
      el.style.opacity = '0'
      bounce()
      setLanded((l) => [...l, i])
    }
    void (async () => {
      await pause(look === 'pile' ? 340 : 60)
      for (let i = 0; i < tiles.length && live; i++) {
        while (live && real.current + 1e-6 < (i + 1) / tiles.length) await pause(40)
        flights.push(send(i))
        await pause(gap)
      }
      await Promise.all(flights)
      while (live && !over.current.ended) await pause(40)
      await pause(380)
      if (live) over.current.onEnd()
    })()
    return () => {
      live = false
      setLanded([])
      root.getAnimations({ subtree: true }).forEach((a) => a.cancel())
    }
  }, [look, tiles])

  const inBin = folders.map((f, i) => {
    const mine = tiles.filter((t) => t.into === i).length
    const here = landed.filter((n) => tiles[n]?.into === i).length
    const sorted = mine ? here / mine : landed.length === tiles.length ? 1 : 0
    return Math.round((look === 'back' ? 1 - sorted : sorted) * f.total)
  })
  return (
    <section
      ref={box}
      data-sorting={look}
      className="relative shrink-0 overflow-hidden rounded-3xl bg-panel"
      style={{ height: HEIGHT }}
    >
      <h2
        role="status"
        className={`absolute top-5 z-30 m-0 font-title text-[29px] leading-none font-extrabold tracking-[-0.03em] tabular-nums ${
          look === 'belt' ? 'left-7' : 'inset-x-0 text-center'
        }`}
      >
        {look === 'back' ? 'Putting back' : 'Sorting'}
        <span className="ml-2.5 text-[19px] tracking-normal text-muted">
          {Math.round((landed.length / tiles.length) * items.length).toLocaleString()} of{' '}
          {items.length.toLocaleString()}
        </span>
      </h2>
      {look === 'belt' && <div aria-hidden="true" className="belt" />}
      {tiles.map((t, i) => (
        <span
          key={i}
          data-tile=""
          aria-hidden="true"
          className="absolute top-0 left-0 z-10 overflow-hidden rounded-[7px] opacity-0"
          style={{ background: COLOR[t.kind] }}
        >
          <KindArt kind={t.kind} width={TILE} />
        </span>
      ))}
      <div
        aria-hidden="true"
        className="absolute inset-x-6 flex justify-around gap-4"
        style={{ top: FOLDER_TOP }}
      >
        {folders.map((f, i) => (
          <div key={f.name} data-bin="" className="relative h-[104px] max-w-[190px] flex-1">
            <div
              className="absolute top-0 left-0 h-8 w-[42%] rounded-t-xl brightness-[.7]"
              style={{ background: f.color }}
            />
            <div
              className="absolute inset-x-0 top-3 bottom-0 rounded-[14px] brightness-[.7]"
              style={{ background: f.color }}
            />
            <div
              className="absolute inset-x-0 top-[30px] bottom-0 z-20 flex flex-col items-center justify-center rounded-[14px] px-2 text-ink"
              style={{ background: f.color }}
            >
              <b className="text-[27px] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
                {inBin[i].toLocaleString()}
              </b>
              <span className="mt-1 max-w-full truncate text-[13px] font-bold opacity-75">
                {f.name}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
