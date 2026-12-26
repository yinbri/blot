import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom'
import type { Editor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { KINDS, type Kind } from './blocks'

type Slash = { from: number; to: number; query: string }

/** The "/words" just before the cursor, if that is what is being typed. */
function slashAt(editor: Editor): Slash | null {
  const { selection } = editor.state
  const { $from, empty } = selection
  if (!empty || !['paragraph', 'heading'].includes($from.parent.type.name)) return null
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
  const m = /(?:^|\s)\/([^/]{0,24})$/.exec(before)
  return m ? { from: $from.pos - m[1].length - 1, to: $from.pos, query: m[1].toLowerCase() } : null
}

function matches(editor: Editor, query: string): Kind[] {
  const q = query.trim()
  return KINDS.filter((k) => !(k.id === 'table' && editor.isActive('table'))).filter(
    (k) =>
      !q ||
      `${k.label} ${k.words ?? ''}`
        .toLowerCase()
        .split(' ')
        .some((w) => w.startsWith(q)) ||
      k.label.toLowerCase().startsWith(q),
  )
}

export function SlashMenu({ editor, keys }: { editor: Editor; keys: RefObject<(e: KeyboardEvent) => boolean> }) {
  const [slash, setSlash] = useState<Slash | null>(null)
  const [index, setIndex] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = slash ? matches(editor, slash.query) : []
  const open = !!slash && list.length > 0
  const at = Math.min(index, list.length - 1)

  useEffect(() => {
    let live = false
    const change = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      const next = slashAt(editor)
      // Opens only when a slash is typed, not when the cursor lands beside an old one.
      if (next && transaction.docChanged && !next.query) live = true
      if (!next) live = false
      setSlash(live ? next : null)
      if (transaction.docChanged) setIndex(0)
    }
    const close = () => {
      live = false
      setSlash(null)
    }
    const dom = editor.view.dom
    const escape = (e: Event) => void ((e as KeyboardEvent).key === 'Escape' && close())
    editor.on('transaction', change)
    editor.on('blur', close)
    dom.addEventListener('keydown', escape, true)
    return () => {
      editor.off('transaction', change)
      editor.off('blur', close)
      dom.removeEventListener('keydown', escape, true)
    }
  }, [editor])

  const choose = (kind: Kind) => {
    if (!slash) return
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run()
    kind.apply(editor)
  }

  useEffect(() => {
    keys.current = (e) => {
      if (!open || e.isComposing) return false
      if (e.key === 'ArrowDown') setIndex((at + 1) % list.length)
      else if (e.key === 'ArrowUp') setIndex((at - 1 + list.length) % list.length)
      else if (e.key === 'Enter' || e.key === 'Tab') choose(list[at])
      else return false
      return true
    }
    return () => void (keys.current = () => false)
  })

  const from = slash?.from
  useLayoutEffect(() => {
    const el = box.current
    if (!open || from === undefined || !el) return
    const anchor = {
      contextElement: editor.view.dom,
      getBoundingClientRect: () => {
        const c = editor.view.coordsAtPos(Math.min(from, editor.state.doc.content.size))
        return new DOMRect(c.left, c.top, 0, c.bottom - c.top)
      },
    }
    return autoUpdate(anchor, el, () => {
      void computePosition(anchor, el, {
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({ padding: 8, apply: ({ availableHeight }) => void el.style.setProperty('--room', `${Math.max(160, availableHeight)}px`) }),
        ],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px` }))
    })
  }, [open, from, editor])

  useEffect(() => {
    box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [at, open])

  if (!open) return null
  return createPortal(
    <div ref={box} className="menu slash" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
      <div role="listbox" aria-label="Blocks">
        {list.map((k, i) => (
          <div key={k.id}>
            {list[i - 1]?.group !== k.group && <p className="menu-label">{k.group}</p>}
            <button
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              className="menu-item"
              data-highlighted={i === at ? '' : undefined}
              onPointerMove={() => i !== at && setIndex(i)}
              onClick={() => choose(k)}
            >
              <k.Icon /> {k.label} {k.hint && <kbd>{k.hint}</kbd>}
            </button>
          </div>
        ))}
      </div>
      <p className="menu-foot">
        Close menu <kbd>esc</kbd>
      </p>
    </div>,
    document.body,
  )
}
