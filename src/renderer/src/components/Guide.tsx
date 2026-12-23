import { useEffect, useLayoutEffect, useState } from 'react'
import type { Screen } from '../../../shared/ipc'
import { BackIcon, CheckIcon, NextIcon, XIcon } from './icons'
import { Button } from './ui'
import { markGuideSeen, STEPS } from '../guideSteps'

type Box = { top: number; left: number; width: number; height: number }

const NOTE_W = 300
const PAD = 8

export default function Guide({
  onClose,
  go
}: {
  onClose: () => void
  go: (s: Screen) => void
}): React.JSX.Element {
  const [i, setI] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const step = STEPS[i]
  const last = i === STEPS.length - 1

  const close = (): void => {
    markGuideSeen()
    onClose()
  }

  // Go to the step's screen, then find the part to light up once it has drawn.
  useEffect(() => go(step.screen), [step.screen, go])
  useLayoutEffect(() => {
    let frame = 0
    let tries = 0
    const measure = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`)
      // Not there yet, or still empty while its screen loads: look again.
      if (!el || el.getBoundingClientRect().height < 24) {
        // Screens load their data first; look again for up to about a second.
        if (tries++ < 60) frame = requestAnimationFrame(measure)
        else setBox(null)
        return
      }
      el.scrollIntoView({ block: 'nearest' })
      const r = el.getBoundingClientRect()
      setBox({
        top: r.top - PAD,
        left: r.left - PAD,
        width: r.width + PAD * 2,
        height: r.height + PAD * 2
      })
    }
    frame = requestAnimationFrame(measure)
    // Once more after the screen has settled (lists fill in, fonts load).
    const settle = setTimeout(() => {
      tries = 0
      measure()
    }, 500)
    const again = (): void => {
      tries = 0
      measure()
    }
    window.addEventListener('resize', again)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(settle)
      window.removeEventListener('resize', again)
    }
  }, [i, step.target])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight' && !last) setI((n) => n + 1)
      if (e.key === 'ArrowLeft' && i > 0) setI((n) => n - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  // The note sits beside the lit-up part where there is room, else below or above it.
  const vw = window.innerWidth
  const vh = window.innerHeight
  let note: React.CSSProperties = { left: (vw - NOTE_W) / 2, top: vh / 2 - 110 }
  if (box) {
    const right = box.left + box.width + 16
    const left = box.left - NOTE_W - 16
    const top = Math.min(Math.max(box.top, 16), vh - 260)
    if (right + NOTE_W < vw - 16) note = { left: right, top }
    else if (left > 16) note = { left, top }
    else if (box.top + box.height + 240 < vh)
      note = {
        left: Math.max(16, Math.min(box.left, vw - NOTE_W - 16)),
        top: box.top + box.height + 14
      }
    else
      note = {
        left: Math.max(16, Math.min(box.left, vw - NOTE_W - 16)),
        top: Math.max(16, box.top - 250)
      }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      className="fixed inset-0 z-50"
    >
      {box ? (
        <div
          className="pointer-events-none absolute rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,.55)] outline-2 outline-accent transition-all duration-200"
          style={box}
        />
      ) : (
        <div className="absolute inset-0 bg-[rgba(0,0,0,.55)]" />
      )}
      <div
        className="absolute rounded-2xl border border-edge bg-raise px-5 pt-4 pb-4 shadow-[0_20px_48px_rgba(0,0,0,.5)] transition-all duration-200"
        style={{ ...note, width: NOTE_W }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="guide-title" className="m-0 font-title text-[20px] leading-tight font-bold">
            {step.title}
          </h2>
          <Button size="sm" icon={<XIcon />} label="Close the guide" onClick={close} />
        </div>
        <p className="mt-2 mb-0 text-[14px] leading-relaxed">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-[13px] text-muted tabular-nums">
            {i + 1} of {STEPS.length}
          </span>
          {i > 0 && (
            <Button size="sm" icon={<BackIcon />} label="Back" onClick={() => setI(i - 1)} />
          )}
          <Button
            label={last ? 'Done' : 'Next'}
            size="sm"
            variant="primary"
            icon={last ? <CheckIcon /> : <NextIcon />}
            onClick={() => (last ? close() : setI(i + 1))}
          />
        </div>
      </div>
    </div>
  )
}
