import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { CATEGORY_LABELS } from '../../../shared/classify'
import type { Category } from '../../../shared/types'
import { COLOR } from '../fileColors'
import { useMoving } from '../useMoving'
import { KindArt } from './FileTile'

const KINDS: Category[] = [
  'pdfs',
  'images',
  'documents',
  'spreadsheets',
  'slides',
  'audio',
  'videos',
  'archives',
  'installers'
]
const TILT = [-16, 12, -8, 18, -12]

export function FolderBanner({
  title,
  guide,
  children
}: {
  title: string
  guide?: string
  children: ReactNode
}): React.JSX.Element {
  const moving = useMoving()
  return (
    <section data-guide={guide} className="relative h-[264px] overflow-hidden rounded-3xl bg-hero">
      <div className="absolute top-11 left-0 h-20 w-[250px] rounded-tr-3xl bg-[#b5975a]" />
      <div className="absolute inset-x-0 top-[72px] bottom-0 bg-[#b5975a]" />
      <div aria-hidden="true" className={moving ? '' : 'resting'}>
        {Array.from({ length: 13 }, (_, i) => {
          const kind = KINDS[(i * 4) % KINDS.length]
          return (
            <span
              key={i}
              className="falling"
              style={
                {
                  left: i * 77 - 12,
                  background: COLOR[kind],
                  '--tilt': `${TILT[i % TILT.length]}deg`,
                  animationDuration: `${5 + ((i * 7) % 5) * 0.55}s`,
                  animationDelay: `${-((i * 1.7) % 5.5)}s`
                } as React.CSSProperties
              }
            >
              <KindArt kind={kind} width={88} />
            </span>
          )
        })}
      </div>
      <div className="absolute inset-x-0 top-[104px] bottom-0 flex items-center justify-between gap-6 rounded-t-[26px] bg-accent px-10 text-ink">
        <h1 className="m-0 font-title text-[50px] leading-none font-extrabold tracking-[-0.03em]">
          {title}
        </h1>
        <div className="flex gap-2.5">{children}</div>
      </div>
    </section>
  )
}

const BLOCKS = KINDS.slice(0, 5)

export function Blocks(): React.JSX.Element {
  const [open, setOpen] = useState(1)
  const moving = useMoving()
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => setOpen((n) => (n + 1) % BLOCKS.length), 2100)
    return () => clearInterval(t)
  }, [moving])
  return (
    <div aria-hidden="true" className="flex h-full pl-[22px]">
      {BLOCKS.map((kind, i) => (
        <div
          key={kind}
          className="block-pane"
          style={{ background: COLOR[kind], flexGrow: i === open ? 3.6 : 1 }}
        >
          <b
            className={`absolute top-[18px] left-6 text-[26px] font-extrabold tracking-[-0.03em] whitespace-nowrap transition-opacity duration-300 ${
              i === open ? 'opacity-100 delay-300' : 'opacity-0'
            }`}
          >
            {CATEGORY_LABELS[kind]}
          </b>
          <span
            className="block-art"
            style={{
              transform:
                i === open
                  ? 'translateX(-50%) translateY(-26px) scale(2.5)'
                  : `translateX(${i === BLOCKS.length - 1 ? -50 : -72}%)`
            }}
          >
            <KindArt kind={kind} width={44} />
          </span>
        </div>
      ))}
    </div>
  )
}

const ROWS = 3
const COLUMNS = 8

export function Tiles(): React.JSX.Element {
  const [tiles, setTiles] = useState(() =>
    Array.from(
      { length: COLUMNS * ROWS },
      (_, i) => (Math.floor(i / ROWS) * 2 + (i % ROWS) * 3) % KINDS.length
    )
  )
  const [turning, setTurning] = useState(-1)
  const moving = useMoving()
  useEffect(() => {
    if (!moving) return
    let at = 0
    let swap: ReturnType<typeof setTimeout>
    const t = setInterval(() => {
      const i = (at += 7) % (COLUMNS * ROWS)
      setTurning(i)
      swap = setTimeout(() => {
        setTurning(-1)
        setTiles((now) => {
          const near = [i - ROWS, i + ROWS, i % ROWS ? i - 1 : -1, (i + 1) % ROWS ? i + 1 : -1]
          const taken = new Set([now[i], ...near.map((n) => now[n])])
          let next = (now[i] + 1) % KINDS.length
          while (taken.has(next)) next = (next + 1) % KINDS.length
          return now.map((k, n) => (n === i ? next : k))
        })
      }, 280)
    }, 420)
    return () => {
      clearInterval(t)
      clearTimeout(swap)
      setTurning(-1)
    }
  }, [moving])
  return (
    <div aria-hidden="true" className="flex h-full flex-row-reverse flex-wrap overflow-hidden">
      {Array.from({ length: COLUMNS }, (_, c) => (
        <div key={c} className="h-[264px] w-[88px]">
          {tiles.slice(c * ROWS, (c + 1) * ROWS).map((k, r) => (
            <div
              key={r}
              className="flex size-[88px] items-center justify-center transition-transform duration-[280ms] ease-in"
              style={{
                background: COLOR[KINDS[k]],
                transform: turning === c * ROWS + r ? 'rotateY(90deg)' : 'none'
              }}
            >
              <KindArt kind={KINDS[k]} width={50} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
