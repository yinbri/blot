import { useEffect, useRef, type PointerEvent } from 'react'

type Props = {
  label: string
  /** Which side of the panel the handle is on. */
  edge: 'left' | 'right'
  width: number
  min: number
  max: number
  /** Gets the raw width, so the owner can decide when it is small enough to close. */
  onResize: (width: number) => void
  onReset: () => void
  onHold: (held: boolean) => void
}

/** The grip appears where the pointer meets the edge, after "Resize handle" on microinteractions.dev (MIT). */
export function Resizer({ label, edge, width, min, max, onResize, onReset, onHold }: Props) {
  const bar = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; width: number } | null>(null)
  const sign = edge === 'right' ? 1 : -1
  const end = () => {
    if (!start.current) return
    start.current = null
    onHold(false)
  }
  const grip = (e: PointerEvent) => {
    const box = bar.current?.getBoundingClientRect()
    if (box) bar.current?.style.setProperty('--grip', `${Math.max(24, Math.min(box.height - 24, e.clientY - box.y))}px`)
  }
  // A panel dragged shut takes its handle with it, so let go on the way out.
  const letGo = useRef(onHold)
  useEffect(() => {
    letGo.current = onHold
  }, [onHold])
  useEffect(
    () => () => {
      if (start.current) letGo.current(false)
    },
    [],
  )
  // Escape puts the panel back where the drag began.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !start.current) return
      e.stopPropagation()
      onResize(start.current.width)
      start.current = null
      onHold(false)
    }
    addEventListener('keydown', on, true)
    return () => removeEventListener('keydown', on, true)
  }, [onHold, onResize])

  return (
    <div
      ref={bar}
      className="resizer"
      data-edge={edge}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize. Double-click to reset."
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.button) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, width }
        onHold(true)
      }}
      onPointerMove={(e) => {
        grip(e)
        if (start.current && e.clientX !== start.current.x) onResize(start.current.width + sign * (e.clientX - start.current.x))
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' ? 24 : e.key === 'ArrowLeft' ? -24 : 0
        if (!by) return
        e.preventDefault()
        onResize(Math.max(min, Math.min(max, width + sign * by)))
      }}
    />
  )
}
