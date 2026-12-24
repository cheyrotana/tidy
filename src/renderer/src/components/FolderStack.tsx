import { useEffect, useState } from 'react'
import { CATEGORY_LABELS } from '../../../shared/classify'
import type { Category, KindCounts } from '../../../shared/types'
import { COLOR } from '../fileColors'
import { useMoving } from '../useMoving'
import { KindArt } from './FileTile'

const line = (y: number, w: number, x = 14): React.JSX.Element => (
  <rect key={`${x}-${y}`} x={x} y={y} width={w} height="5" rx="2.5" opacity=".45" />
)

const report = (
  <>
    <rect x="14" y="16" width="52" height="10" rx="3" />
    {[38, 49, 60, 71, 82].map((y, i) => line(y, [80, 74, 80, 62, 78][i]))}
  </>
)
const photo = (
  <>
    <circle cx="78" cy="32" r="9" opacity=".6" />
    <path d="M0 84l32-38 24 26 14-13 38 36v45H0z" opacity=".75" />
  </>
)
const letter = (
  <>
    <circle cx="25" cy="25" r="11" opacity=".8" />
    {line(18, 44, 44)}
    {line(28, 30, 44)}
    {[50, 61, 72, 83].map((y, i) => line(y, [80, 70, 80, 48][i]))}
  </>
)
const grid = (
  <>
    <rect x="12" y="14" width="84" height="15" rx="3" opacity=".8" />
    {[0, 1, 2, 3].flatMap((r) =>
      [0, 1, 2].map((c) => (
        <rect
          key={`${r}${c}`}
          x={12 + c * 29}
          y={34 + r * 17}
          width="26"
          height="13"
          rx="2"
          opacity={(r + c) % 3 ? 0.25 : 0.5}
        />
      ))
    )}
  </>
)
const chart = (
  <>
    <rect x="14" y="14" width="46" height="9" rx="3" />
    {[24, 40, 32, 54].map((h, i) => (
      <rect key={i} x={16 + i * 20} y={92 - h} width="14" height={h} rx="3" opacity=".65" />
    ))}
  </>
)

const PAGES_OF: Partial<Record<Category, React.JSX.Element[]>> = {
  pdfs: [report, letter, report],
  images: [photo, photo, photo],
  screenshots: [photo, photo, photo],
  documents: [letter, report, letter],
  spreadsheets: [grid, chart, grid],
  slides: [chart, photo, chart]
}
const USUAL: Category[] = ['pdfs', 'images', 'documents', 'spreadsheets', 'slides']

const pagesOf = (kind: Category): React.JSX.Element[] => {
  const page = (
    <g transform="translate(10 14)">
      <KindArt kind={kind} width={88} className="" />
    </g>
  )
  return PAGES_OF[kind] ?? [page, page, page]
}

function mostCommon(counts: KindCounts): Category[] {
  const found = (Object.keys(counts) as Category[])
    .filter((k) => k !== 'other')
    .sort((a, b) => counts[b]! - counts[a]!)
  return [...new Set([...found, ...USUAL])].slice(0, USUAL.length)
}

const TURN_MS = 2000
const STACK_TOP = 38
const GAP = 82
const FRONT_OFFSET = 18
const PAGES = [
  { left: '34%', y: -58, tilt: -5 },
  { left: '51%', y: -68, tilt: 2 },
  { left: '68%', y: -56, tilt: 7 }
]

export default function FolderStack({ counts }: { counts: KindCounts }): React.JSX.Element {
  const [turn, setTurn] = useState(0)
  const moving = useMoving()
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => setTurn((n) => n + 1), TURN_MS)
    return () => clearInterval(t)
  }, [moving])
  const kinds = mostCommon(counts)
  const active = turn % kinds.length

  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
      {kinds.map((kind, i) => {
        const color = COLOR[kind]
        const back = `color-mix(in srgb, ${color} 70%, #000)`
        const pages = pagesOf(kind)
        const open = i === active
        return (
          <div
            key={kind}
            className="stack-folder"
            style={{
              top: `${STACK_TOP + ((100 - STACK_TOP) * i) / kinds.length}%`,
              transform: i < active ? `translateY(-${GAP}px)` : undefined
            }}
          >
            <div
              className="absolute -top-4 h-12 w-[32%] rounded-t-[14px]"
              style={{ background: back, left: `${(i % 3) * 34}%` }}
            />
            <div className="absolute inset-0 rounded-t-[18px]" style={{ background: back }} />
            {PAGES.map((p, n) => (
              <div
                key={n}
                className="stack-page"
                style={{
                  left: p.left,
                  background: `color-mix(in oklab, ${color} 38%, #efe5cf)`,
                  color: `color-mix(in oklab, ${color} 62%, #1c241f)`,
                  transitionDelay: open ? `${120 + n * 70}ms` : '0ms',
                  transform: open
                    ? `translateY(${p.y}px) rotate(${p.tilt}deg)`
                    : `translateY(${FRONT_OFFSET + 10}px)`
                }}
              >
                <svg viewBox="0 0 108 140" fill="currentColor" className="block size-full">
                  {pages[n]}
                </svg>
              </div>
            ))}
            <div
              className="absolute inset-x-0 bottom-0 flex justify-between rounded-t-[18px] px-9 pt-1 font-title text-[clamp(20px,3.7vh,29px)] font-extrabold tracking-[-0.03em] text-ink"
              style={{ background: color, top: FRONT_OFFSET }}
            >
              {CATEGORY_LABELS[kind]}
              <span className="tabular-nums">{counts[kind]?.toLocaleString()}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
