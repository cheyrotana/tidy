import type { ReactNode } from 'react'
import type { DriveProgress } from '../../../shared/types'
import { COLOR } from '../fileColors'
import { XIcon } from './icons'
import { Button } from './ui'

export type SceneKind = 'search' | 'done' | 'error' | 'ask' | 'back' | 'empty' | 'add'

const INK = '#1c241f'
const FOLDER = '#f1cd75'

function Page({
  x,
  y,
  tilt,
  color
}: {
  x: number
  y: number
  tilt: number
  color: string
}): React.JSX.Element {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt} 16 20)`}>
      <rect width="32" height="40" rx="5" fill={color} />
      <g fill={INK}>
        <rect x="6" y="8" width="15" height="4" rx="2" opacity=".8" />
        <rect x="6" y="17" width="20" height="3" rx="1.5" opacity=".5" />
        <rect x="6" y="24" width="20" height="3" rx="1.5" opacity=".5" />
      </g>
    </g>
  )
}

function Front({ color = FOLDER }: { color?: string }): React.JSX.Element {
  return (
    <path
      d="M22 44a7 7 0 0 1 7-7h82a7 7 0 0 1 7 7v40a9 9 0 0 1-9 9H31a9 9 0 0 1-9-9z"
      fill={color}
    />
  )
}

function Back({ color = '#b89a55' }: { color?: string }): React.JSX.Element {
  return <path d="M24 32a7 7 0 0 1 7-7h22a7 7 0 0 1 5 2l6 6h45a7 7 0 0 1 7 7v40H24z" fill={color} />
}

const MARK = {
  fill: 'none',
  stroke: INK,
  strokeWidth: 8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const

const PICTURE: Record<SceneKind, ReactNode> = {
  search: (
    <>
      <Page x={6} y={44} tilt={-6} color={COLOR.pdfs} />
      <Page x={38} y={42} tilt={3} color={COLOR.images} />
      <Page x={70} y={44} tilt={-3} color={COLOR.spreadsheets} />
      <Page x={102} y={43} tilt={6} color={COLOR.slides} />
      <g className="scene-sweep">
        <path d="M32 46l13 14" {...MARK} stroke={FOLDER} />
        <circle cx="18" cy="32" r="19" fill="#e7eadd" fillOpacity=".16" />
        <circle cx="18" cy="32" r="19" fill="none" stroke={FOLDER} strokeWidth="6" />
      </g>
    </>
  ),
  done: (
    <>
      <Back />
      <g className="scene-drop">
        <Page x={34} y={14} tilt={-9} color={COLOR.pdfs} />
        <Page x={74} y={14} tilt={9} color={COLOR.images} />
      </g>
      <Front />
      <path className="scene-tick" pathLength="1" d="M54 65l12 12 22-24" {...MARK} />
    </>
  ),
  error: (
    <g className="scene-shake">
      <Back color="#8d4f43" />
      <Page x={54} y={6} tilt={14} color={COLOR.pdfs} />
      <Front color="#d97a66" />
      <path d="M59 55l22 20M81 55L59 75" {...MARK} />
    </g>
  ),
  ask: (
    <>
      <Back />
      <g className="scene-lift">
        <Page x={30} y={12} tilt={-12} color={COLOR.documents} />
        <Page x={78} y={12} tilt={12} color={COLOR.slides} />
        <Page x={54} y={7} tilt={0} color={COLOR.spreadsheets} />
      </g>
      <Front />
    </>
  ),
  back: (
    <>
      <Back />
      <g className="scene-rise">
        <Page x={30} y={8} tilt={-12} color={COLOR.documents} />
        <Page x={78} y={8} tilt={12} color={COLOR.slides} />
        <Page x={54} y={2} tilt={0} color={COLOR.spreadsheets} />
      </g>
      <Front />
      <path className="scene-tick" pathLength="1" d="M54 65l12 12 22-24" {...MARK} />
    </>
  ),
  add: (
    <>
      <Back />
      <g className="scene-lift">
        <rect x="50" y="2" width="40" height="50" rx="7" fill={COLOR.spreadsheets} />
        <path d="M70 13v16M62 21h16" {...MARK} strokeWidth="6" />
      </g>
      <Front />
    </>
  ),
  empty: (
    <>
      <Back />
      <Front />
    </>
  )
}

export function Picture({ kind, height }: { kind: SceneKind; height: number }): React.JSX.Element {
  return (
    <svg
      width={height * 1.43}
      height={height}
      viewBox="0 0 140 98"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      {PICTURE[kind]}
    </svg>
  )
}

export default function Scene({
  kind,
  size = 98,
  title,
  sub,
  progress,
  corner,
  left,
  right,
  bare,
  guide
}: {
  kind: SceneKind
  size?: number
  title: ReactNode
  sub?: ReactNode
  /** 0 to 1, or null when nobody knows how long it takes. */
  progress?: number | null
  corner?: ReactNode
  left?: ReactNode
  right?: ReactNode
  bare?: boolean
  guide?: string
}): React.JSX.Element {
  return (
    <section
      data-guide={guide}
      className={`relative flex min-h-[232px] items-center justify-center gap-8 px-6 py-7 @xl:gap-14 ${
        bare ? '' : 'rounded-2xl bg-panel'
      }`}
    >
      {left}
      <div
        role={kind === 'error' ? 'alert' : 'status'}
        className="flex min-w-0 flex-col items-center text-center"
      >
        <Picture kind={kind} height={size} />
        <h2 className="mt-4 mb-0 max-w-[520px] text-balance [overflow-wrap:anywhere] font-title text-[23px] leading-tight font-extrabold tracking-[-0.02em] tabular-nums">
          {title}
        </h2>
        {progress !== undefined && (
          <div
            role="progressbar"
            aria-label="Progress"
            aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
            className="mt-4 h-2 w-64 overflow-hidden rounded-full bg-field"
          >
            <div
              className={`h-full rounded-full bg-accent ${
                progress === null ? 'bar-search w-1/3' : 'transition-[width]'
              }`}
              style={progress === null ? undefined : { width: `${Math.min(100, progress * 100)}%` }}
            />
          </div>
        )}
        {sub && <div className="mt-1.5 max-w-full text-[14px] text-muted">{sub}</div>}
      </div>
      {right}
      {corner && <div className="absolute top-3.5 right-3.5 flex gap-2">{corner}</div>}
    </section>
  )
}

export function Working({
  busy,
  onStop
}: {
  busy: DriveProgress
  onStop?: () => void
}): React.JSX.Element {
  const total = busy.total ?? 0
  const verb = { looking: 'Looking through', reading: 'Reading', comparing: 'Comparing' }[
    busy.stage
  ]
  return (
    <Scene
      kind="search"
      title={`${verb} ${(total || busy.count).toLocaleString()} files`}
      progress={total ? busy.count / total : null}
      corner={onStop && <Button size="sm" icon={<XIcon />} label="Stop" onClick={onStop} />}
      sub={<p className="mx-auto mt-1 mb-0 h-5 max-w-[480px] truncate">{busy.folder}</p>}
    />
  )
}
