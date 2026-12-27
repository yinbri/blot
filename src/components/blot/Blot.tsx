import { useCallback, useEffect, useRef, useState } from 'react'
import { useStill, useTicker } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { drawBlot, sideOf, tonePath, type Kind, type Mood } from './sprite'

type Props = { mood?: Mood; size?: number; watch?: boolean; className?: string; kind?: Kind; ink?: string }
type Look = { x: -1 | 0 | 1; y: -1 | 0 | 1 }

const sign = (n: number, dead: number) => (n > dead ? 1 : n < -dead ? -1 : 0)

/** The mascot, or with `kind` one of the bots. `watch` makes Blot's eyes follow the pointer. */
export function Blot({ mood = 'idle', size = 66, watch = false, className, kind = 'blot', ink }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const still = useStill()
  // Tick 8 is a calm standing frame, so it is also what reduced motion shows.
  const [tick, setTick] = useState(8)
  const [look, setLook] = useState<Look>({ x: 0, y: 0 })
  useTicker(
    ref,
    140,
    useCallback(() => setTick((t) => t + 1), []),
    !still,
  )

  useEffect(() => {
    if (!watch || still) return
    const move = (e: PointerEvent) => {
      const box = ref.current?.getBoundingClientRect()
      if (!box) return
      const x = sign(e.clientX - (box.x + box.width / 2), 12)
      const y = sign(e.clientY - (box.y + box.height / 2), 30)
      setLook((l) => (l.x === x && l.y === y ? l : { x, y }))
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [watch, still])

  const grid = drawBlot(mood, tick, look, kind)
  const side = sideOf(kind)
  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${side} ${side}`}
      width={size}
      height={size}
      data-ink={ink}
      shapeRendering="crispEdges"
      aria-hidden
      className={cn('blot', className)}
    >
      <path className="blot-ink" d={tonePath(grid, ['#'])} />
      <path className="blot-soft" d={tonePath(grid, ['+'])} />
      <path className="blot-sheen" d={tonePath(grid, ['o'])} />
      <path className="blot-eye" d={tonePath(grid, ['e'])} />
    </svg>
  )
}
