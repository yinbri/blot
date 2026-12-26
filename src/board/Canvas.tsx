import { ArrowUpRight } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { enter, leave } from '@/lib/motion'
import { patchIn, update, type BoardItem } from '@/lib/store'
import { safeUrl } from '@/lib/utils'
import { placeAt, placeOf } from '@/lib/work'
import { Sketch } from '@/views/Sketch'

const SIZE = { w: 1800, h: 1200 }

function Item({ item, work, selected, onSelect }: { item: BoardItem; work: string; selected: boolean; onSelect: (add: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const save = (patch: Partial<BoardItem>) => update((s) => ({ board: patchIn(s.board, item.id, patch) }))
  const place = placeOf(item, work)
  const put = (x: number, y: number) => {
    const to = clamp(x, y)
    placeAt(item.id, work, to.x, to.y)
  }
  const clamp = (x: number, y: number) => ({ x: Math.max(0, Math.min(SIZE.w - item.w, x)), y: Math.max(0, Math.min(SIZE.h - 80, y)) })

  const down = (e: PointerEvent) => {
    if (e.button || (e.target as HTMLElement).closest('textarea:focus, a')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  // Written straight to the element so a drag never re-renders the board.
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d || !ref.current) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    ref.current.dataset.lifted = ''
    ref.current.style.translate = `${dx}px ${dy}px`
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || !ref.current) return
    delete ref.current.dataset.lifted
    ref.current.style.translate = ''
    if (d.moved && e.type !== 'pointercancel') put(place.x + e.clientX - d.x, place.y + e.clientY - d.y)
    else if (!d.moved) {
      onSelect(e.shiftKey)
      if (item.type === 'note' && !e.shiftKey) ref.current.querySelector('textarea')?.focus()
    }
  }
  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    const step = e.shiftKey ? 48 : 12
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (by) put(place.x + by[0], place.y + by[1])
    else if (e.key === 'Enter' || e.key === ' ') onSelect(e.shiftKey)
    else return
    e.preventDefault()
  }

  return (
    <motion.div
      className="item-place"
      style={{ left: place.x, top: place.y, width: item.w }}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1, transition: enter }}
      exit={{ opacity: 0, scale: 0.97, transition: leave }}
    >
      <div
        ref={ref}
        role="group"
        tabIndex={0}
        aria-label={`${item.type}: ${item.text || 'empty'}${selected ? ', selected' : ''}`}
        className="item"
        data-type={item.type}
        data-selected={selected || undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={keys}
        onDoubleClick={() => item.type !== 'note' && update({ boardOpen: item.id })}
      >
        {item.type === 'sketch' && <Sketch kind={item.sketch} />}
        {item.type === 'image' && <img src={item.src} alt={item.text || 'Pinned image'} draggable={false} />}
        {item.type === 'link' && item.src && <img src={item.src} alt="" draggable={false} />}
        {item.type === 'link' && (
          <a href={safeUrl(item.url)?.href} target="_blank" rel="noopener noreferrer" draggable={false}>
            {safeUrl(item.url)?.hostname} <ArrowUpRight />
          </a>
        )}
        <textarea
          aria-label={item.type === 'note' ? 'Note' : 'Caption'}
          rows={1}
          value={item.text}
          placeholder={item.type === 'note' ? 'Write a note' : 'Add a caption'}
          onChange={(e) => save({ text: e.target.value })}
          onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
        />
      </div>
    </motion.div>
  )
}

/** The same references, laid out by hand. */
export function Canvas({
  items,
  picked,
  onPick,
  pane,
  work = '',
}: {
  work?: string
  items: BoardItem[]
  picked: string[]
  onPick: (ids: string[]) => void
  pane: RefObject<HTMLDivElement | null>
}) {
  return (
    <div className="canvas" ref={pane} onPointerDown={(e) => !(e.target as HTMLElement).closest('.item') && onPick([])}>
      <div className="canvas-space" style={{ width: SIZE.w, height: SIZE.h }}>
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <Item
              key={item.id}
              item={item}
              work={work}
              selected={picked.includes(item.id)}
              onSelect={(more) =>
                onPick(!more ? [item.id] : picked.includes(item.id) ? picked.filter((x) => x !== item.id) : [...picked, item.id])
              }
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
