import type { Category } from '../../../shared/types'
import { categoryOf, splitName } from '../../../shared/classify'
import { COLOR, folderColor } from '../fileColors'

const line = (y: number, w: number): React.JSX.Element => (
  <rect key={y} x="5" y={y} width={w} height="2.4" rx="1.2" opacity=".5" />
)
const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const

const picture = (
  <>
    <circle cx="20" cy="10" r="3.2" opacity=".7" />
    <path d="M0 27l9-11 7 8 4-4 8 8v6H0z" opacity=".85" />
  </>
)

const ART: Record<Category, React.JSX.Element> = {
  pdfs: (
    <>
      <rect x="5" y="6" width="13" height="4" rx="1.4" />
      {line(14, 18)}
      {line(19, 18)}
      {line(24, 12)}
    </>
  ),
  documents: <>{[18, 18, 14, 18, 9].map((w, i) => line(7 + i * 5, w))}</>,
  images: picture,
  screenshots: (
    <>
      <path d="M5 11V6.5h4.5M18.5 6.5H23V11M23 23v4.500h-4.500M9.5 27.500H5V23" {...stroke} />
      <circle cx="14" cy="17" r="4" opacity=".7" />
    </>
  ),
  spreadsheets: (
    <>
      {[0, 1, 2, 3].flatMap((r) =>
        [0, 1].map((c) => (
          <rect
            key={`${r}${c}`}
            x={5 + c * 9.5}
            y={6 + r * 6}
            width="8.5"
            height="5"
            rx="1"
            opacity={r ? 0.4 : 0.9}
          />
        ))
      )}
    </>
  ),
  slides: (
    <>
      {line(6, 11)}
      {[8, 15, 11].map((h, i) => (
        <rect
          key={i}
          x={5 + i * 6.5}
          y={27 - h}
          width="5"
          height={h}
          rx="1.2"
          opacity={0.5 + i * 0.2}
        />
      ))}
    </>
  ),
  audio: (
    <>
      {[6, 14, 20, 11, 5].map((h, i) => (
        <rect
          key={i}
          x={4.5 + i * 4}
          y={17 - h / 2}
          width="2.6"
          height={h}
          rx="1.3"
          opacity=".85"
        />
      ))}
    </>
  ),
  videos: <path d="M10 10.5v13l10.5-6.5z" {...stroke} fill="currentColor" strokeWidth={2} />,
  archives: (
    <>
      {[4, 9, 14].map((y, i) => (
        <rect key={y} x={i % 2 ? 14 : 11} y={y} width="3.4" height="3.6" rx=".8" opacity=".8" />
      ))}
      <rect x="10.5" y="20" width="7" height="9" rx="2" />
    </>
  ),
  installers: <path d="M14 7v12M8.5 14.500L14 20l5.5-5.500M6 26h16" {...stroke} />,
  ebooks: (
    <path
      d="M14 11v14M14 11c-2-2-5-2.5-8-2.500v14c3 0 6 .5 8 2.5 2-2 5-2.5 8-2.500v-14c-3 0-6 .5-8 2.500z"
      {...stroke}
      strokeWidth={2.2}
    />
  ),
  code: <path d="M10 11l-5 6 5 6M18 11l5 6-5 6" {...stroke} />,
  fonts: <path d="M7 25l7-17 7 17M9.5 19.500h9" {...stroke} />,
  design: (
    <>
      <circle cx="11" cy="13" r="6" opacity=".5" />
      <rect x="12" y="15" width="11" height="11" rx="2" opacity=".85" />
    </>
  ),
  other: (
    <>
      {[7.5, 14, 20.5].map((x) => (
        <circle key={x} cx={x} cy="17" r="2.2" opacity=".7" />
      ))}
    </>
  )
}

export function FileTile({
  name,
  off,
  size = 28
}: {
  name: string
  off?: boolean
  size?: number
}): React.JSX.Element {
  const kind = categoryOf(name, splitName(name).ext)
  const color = COLOR[kind]
  return (
    <svg
      width={size}
      height={(size * 34) / 28}
      viewBox="0 0 28 34"
      aria-hidden="true"
      className="file-tile"
    >
      <rect width="28" height="34" fill={off ? '#3a4d44' : color} />
      <rect width="6.5" height="34" fill={color} />
      <g
        style={{
          color: off ? color : '#1c241f',
          transform: off ? 'translate(6.6px, 4px) scale(0.76)' : 'none'
        }}
      >
        {ART[kind]}
      </g>
    </svg>
  )
}

export function KindArt({
  kind,
  width,
  className = 'text-ink'
}: {
  kind: Category
  width: number
  className?: string
}): React.JSX.Element {
  return (
    <svg
      width={width}
      height={(width * 34) / 28}
      viewBox="0 0 28 34"
      fill="currentColor"
      className={`block shrink-0 ${className}`}
    >
      {ART[kind]}
    </svg>
  )
}

export function KindDot({ kind, size = 20 }: { kind: Category; size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" className="shrink-0">
      <circle cx="17" cy="17" r="17" fill={COLOR[kind]} />
      <svg
        x="6"
        y="3.6"
        width="22"
        height="26.7"
        viewBox="0 0 28 34"
        color="#1c241f"
        fill="currentColor"
      >
        {ART[kind]}
      </svg>
    </svg>
  )
}

export function FolderGlyph({
  size = 26,
  name,
  color = folderColor(name)
}: {
  size?: number
  name?: string
  color?: string
}): React.JSX.Element {
  const back = 'M0 3a3 3 0 0 1 3-3h6.5L12 2.5h11a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z'
  return (
    <svg
      width={size}
      height={(size * 20) / 26}
      viewBox="0 0 26 20"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={back} fill={color} />
      <path d={back} fill="#1c241f" opacity=".28" />
      <path d="M0 7h26v10a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill={color} />
    </svg>
  )
}

export function DriveGlyph(): React.JSX.Element {
  return (
    <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true" className="shrink-0">
      <path d="M5.5 0h11a3 3 0 0 1 2.9 2.200L22 11H0l2.6-8.800A3 3 0 0 1 5.5 0z" fill="#d5dccf" />
      <rect y="9" width="22" height="9" rx="3" fill="#8fa399" />
      <circle cx="17.5" cy="13.5" r="1.6" fill="#2f7d4a" />
      <rect x="4" y="12.7" width="8" height="1.6" rx=".8" fill="#1c241f" opacity=".5" />
    </svg>
  )
}
