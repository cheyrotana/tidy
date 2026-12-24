import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const GAP = 7
const EDGE = 8
// The window's own buttons are drawn over the page here, so a tooltip would be hidden.
const TITLE_BAR = 44

export default function Tooltip(): React.JSX.Element | null {
  const [tip, setTip] = useState<{ text: string; at: DOMRect } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const show = (e: Event): void => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null
      if (!el || (e.type === 'focusin' && !el.matches(':focus-visible'))) return setTip(null)
      setTip({ text: el.dataset.tip ?? '', at: el.getBoundingClientRect() })
    }
    const hide = (): void => setTip(null)
    document.addEventListener('pointerover', show)
    document.addEventListener('focusin', show)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerdown', hide)
    document.addEventListener('click', hide)
    document.addEventListener('keydown', hide)
    document.addEventListener('scroll', hide, true)
    document.documentElement.addEventListener('pointerleave', hide)
    return () => {
      document.removeEventListener('pointerover', show)
      document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('click', hide)
      document.removeEventListener('keydown', hide)
      document.removeEventListener('scroll', hide, true)
      document.documentElement.removeEventListener('pointerleave', hide)
    }
  }, [])

  useLayoutEffect(() => {
    const el = box.current
    if (!el || !tip) return
    const { width, height } = el.getBoundingClientRect()
    const middle = tip.at.left + tip.at.width / 2 - width / 2
    const above = tip.at.top - height - GAP
    el.style.left = `${Math.max(EDGE, Math.min(middle, window.innerWidth - width - EDGE))}px`
    el.style.top = `${above < TITLE_BAR ? tip.at.bottom + GAP : above}px`
  }, [tip])

  if (!tip) return null
  return (
    <div
      ref={box}
      aria-hidden="true"
      className="pointer-events-none fixed z-[60] rounded-lg border border-edge bg-side px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-text shadow-[0_6px_18px_rgba(0,0,0,.35)]"
    >
      {tip.text}
    </div>
  )
}
