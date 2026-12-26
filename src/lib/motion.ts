import { useEffect, useState, type RefObject } from 'react'

/** One place for every timing in the app. No bounce; exits are quicker than entrances. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const
export const swap = { type: 'spring', duration: 0.3, bounce: 0 } as const
export const glide = { type: 'spring', duration: 0.4, bounce: 0 } as const
export const panel = { type: 'spring', duration: 0.45, bounce: 0 } as const
export const enter = { duration: 0.3, ease: EASE_OUT } as const
export const leave = { duration: 0.15, ease: EASE_OUT } as const

export function useMedia(query: string) {
  const [matches, set] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = () => set(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return matches
}

export const useStill = () => useMedia('(prefers-reduced-motion: reduce)')

/** Calls `step` on an interval, only while the element is on screen and the tab is visible. */
export function useTicker(ref: RefObject<Element | null>, ms: number, step: () => void, on = true) {
  useEffect(() => {
    const el = ref.current
    if (!on || !el) return
    let seen = false
    let timer = 0
    const sync = () => {
      clearInterval(timer)
      if (seen && !document.hidden) timer = window.setInterval(step, ms)
    }
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      sync()
    })
    io.observe(el)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearInterval(timer)
      io.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [ref, ms, step, on])
}
