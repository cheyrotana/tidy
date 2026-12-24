import { useEffect, useState } from 'react'

export function useMoving(ms = 10_000): boolean {
  const [moving, setMoving] = useState(false)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = (): void => {
      clearTimeout(timer)
      setMoving(false)
    }
    const start = (): void => {
      clearTimeout(timer)
      setMoving(true)
      timer = setTimeout(stop, ms)
    }
    if (document.hasFocus()) start()
    window.addEventListener('focus', start)
    window.addEventListener('blur', stop)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', start)
      window.removeEventListener('blur', stop)
    }
  }, [ms])
  return moving
}
