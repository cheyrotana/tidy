import { useEffect, useLayoutEffect, useState } from 'react'
import type { Screen } from '../../../shared/ipc'
import { BackIcon, XIcon } from './icons'
import { Button, Hand } from './ui'
import { markGuideSeen, STEPS } from '../guideSteps'

type Box = { top: number; left: number; width: number; height: number }

const NOTE_W = 340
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
      {/* The dimmed desk, with a window cut around the part being explained. */}
      {box ? (
        <div
          className="pointer-events-none absolute rounded-xl shadow-[0_0_0_9999px_rgba(18,24,27,.62)] outline-2 outline-manila transition-all duration-200"
          style={box}
        />
      ) : (
        <div className="absolute inset-0 bg-[rgba(18,24,27,.62)]" />
      )}
      <div
        className="absolute rotate-[-0.6deg] bg-[#fbeea0] px-5 pt-4 pb-4 text-ink shadow-[0_14px_28px_rgba(0,0,0,.45)] transition-all duration-200"
        style={{ ...note, width: NOTE_W }}
      >
        <div className="flex items-start justify-between gap-3">
          <Hand className="!text-[26px]">
            <span id="guide-title">{step.title}</span>
          </Hand>
          <Button size="sm" icon={<XIcon />} label="Close the guide" onClick={close} />
        </div>
        <p className="mt-2 mb-0 text-[14px] leading-relaxed">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto font-type text-[12px] text-ink-muted">
            {i + 1} of {STEPS.length}
          </span>
          {i > 0 && (
            <Button size="sm" icon={<BackIcon />} label="Back" onClick={() => setI(i - 1)} />
          )}
          <Button size="sm" variant="primary" onClick={() => (last ? close() : setI(i + 1))}>
            {last ? 'Done' : 'Next'}
          </Button>
        </div>
      </div>
    </div>
  )
}
