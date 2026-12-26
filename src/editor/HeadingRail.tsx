import { useEditorState, type Editor } from '@tiptap/react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'

const ROW = 16
const REST: Record<number, number> = { 1: 0.7, 2: 0.5, 3: 0.32 }
const headings = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll<HTMLElement>(':scope > :is(h1, h2, h3), :scope > [data-step] > h2')].filter((h) =>
    h.textContent?.trim(),
  )

/**
 * A tick for each heading, like Notion's page outline. The ticks swell around the
 * pointer, after "Tick rail" on microinteractions.dev (MIT).
 */
export function HeadingRail({ editor }: { editor: Editor }) {
  const list = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const found: { text: string; level: number }[] = []
      e.state.doc.forEach((n) => {
        const title = n.type.name === 'step' ? n.child(0) : n.type.name === 'heading' ? n : null
        if (title?.textContent.trim()) found.push({ text: title.textContent, level: (title.attrs.level as number) ?? 2 })
      })
      return found
    },
  })
  const rail = useRef<HTMLElement>(null)
  const [near, setNear] = useState<number | null>(null)
  const [here, setHere] = useState(0)

  useEffect(() => {
    const scroller = rail.current?.closest('.scroll')
    if (!scroller) return
    const on = () => {
      const line = scroller.getBoundingClientRect().top + 120
      const tops = headings(editor).map((h) => h.getBoundingClientRect().top)
      const end = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
      setHere(end ? tops.length - 1 : Math.max(0, tops.filter((t) => t <= line).length - 1))
    }
    on()
    scroller.addEventListener('scroll', on, { passive: true })
    return () => scroller.removeEventListener('scroll', on)
  }, [editor, list.length])

  if (list.length < 2) return null
  const lit = near === null ? null : Math.max(0, Math.min(list.length - 1, Math.floor(near)))
  const jump = (i: number) => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    headings(editor)[i]?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }
  return (
    <nav
      className="rail"
      ref={rail}
      aria-label="On this page"
      style={{ '--rows': list.length } as CSSProperties}
      onPointerMove={(e: PointerEvent<HTMLElement>) =>
        setNear((e.clientY - e.currentTarget.firstElementChild!.getBoundingClientRect().y) / ROW)
      }
      onPointerLeave={() => setNear(null)}
    >
      <ul>
        {list.map((h, i) => {
          const far = near === null ? 9 : Math.abs(near - 0.5 - i)
          const swell = (1 + Math.cos(Math.PI * Math.min(far / 3, 1))) / 2
          const rest = REST[h.level] ?? 0.32
          return (
            <li key={i}>
              <button
                aria-label={h.text}
                aria-current={i === here ? 'location' : undefined}
                style={{ '--long': rest + (1 - rest) * swell } as CSSProperties}
                onClick={() => jump(i)}
                onFocus={(e) => e.currentTarget.matches(':focus-visible') && setNear(i + 0.5)}
                onBlur={() => setNear(null)}
              />
            </li>
          )
        })}
      </ul>
      {lit !== null && list[lit] && (
        <span className="rail-card" aria-hidden style={{ translate: `0 ${lit * ROW + ROW / 2}px` }}>
          {list[lit].text}
        </span>
      )}
    </nav>
  )
}
