import type { Editor } from '@tiptap/react'
import { NodeSelection } from '@tiptap/pm/state'
import { asInk, inkName, INKS, type Ink } from './colors'
import { ArrowDown, ArrowUp, Copy, GripVertical, MessageCircle, Palette, Plus, Repeat, Trash2 } from 'lucide-react'
import { TasksIcon } from '@/components/icons'
import { useEffect, useRef, useState, type DragEvent, type RefObject } from 'react'
import { Menu, MenuCheck, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { Tip } from '@/components/ui/tooltip'
import { addBelow, blockAt, deleteBlock, duplicateBlock, KINDS, kindAt, moveBlock, selectBlock, turnInto } from './blocks'

type Spot = { pos: number; top: number; left: number }

/** The block under the pointer, and where its first line sits. */
function find(editor: Editor, doc: HTMLElement, x: number, y: number): Spot | null {
  const { view } = editor
  const box = view.dom.getBoundingClientRect()
  const pad = parseFloat(getComputedStyle(view.dom).paddingLeft)
  if (y < box.top || y > box.bottom) return null
  const hit = view.posAtCoords({ left: Math.max(box.left + pad + 2, Math.min(box.right - pad - 2, x)), top: y })
  if (!hit) return null
  const outer = hit.inside >= 0 ? view.state.doc.resolve(hit.inside) : null
  const pos = outer?.depth === 0 ? hit.inside : blockAt(view.state.doc.resolve(hit.pos))
  if (pos === null) return null
  const el = view.nodeDOM(pos)
  if (!(el instanceof HTMLElement)) return null
  const line = el.matches('p, h1, h2, h3') ? el : (el.querySelector<HTMLElement>('p, h1, h2, h3, summary, pre, button.page-link') ?? el)
  const rect = line.getBoundingClientRect()
  const css = getComputedStyle(line)
  const height = Math.min(rect.height, parseFloat(css.paddingTop) * 2 + (parseFloat(css.lineHeight) || 24))
  const home = doc.getBoundingClientRect()
  const isItem = el.tagName === 'LI'
  return { pos, top: rect.top - home.top + height / 2 - 14, left: el.getBoundingClientRect().left - home.left - (isItem ? 76 : 52) }
}

/** A callout has a colour of its own. Anything else takes the colour of its words. */
const colorAt = (editor: Editor, pos: number) => {
  const node = editor.state.doc.nodeAt(pos)
  if (node?.type.name === 'callout') return asInk(node.attrs.color)
  let found: Ink | null = null
  node?.descendants((n) => void (n.isText && (found ??= asInk(n.marks.find((m) => m.type.name === 'ink')?.attrs.color))))
  return found
}
function colorBlock(editor: Editor, pos: number, color: Ink | null) {
  const { tr, doc, schema } = editor.state
  const node = doc.nodeAt(pos)
  if (!node) return
  if (node.type.name === 'callout') tr.setNodeAttribute(pos, 'color', color)
  else {
    // A list item colours its own line, not the ones nested under it.
    const end = pos + (['listItem', 'taskItem'].includes(node.type.name) ? 1 + node.child(0).nodeSize : node.nodeSize)
    tr.removeMark(pos, end, schema.marks.ink)
    if (color) tr.addMark(pos, end, schema.marks.ink.create({ color }))
  }
  editor.view.dispatch(tr)
}

export function BlockHandle({
  editor,
  doc,
  onAsk,
  onTask,
}: {
  editor: Editor
  doc: RefObject<HTMLElement | null>
  onAsk: (pos: number) => void
  onTask: (pos: number) => void
}) {
  const [spot, setSpot] = useState<Spot | null>(null)
  const [open, setOpen] = useState(false)
  const held = useRef(false)

  useEffect(() => {
    const home = doc.current
    if (!home) return
    const move = (e: PointerEvent) => {
      if (held.current || e.pointerType === 'touch' || e.buttons || (e.target as Element).closest('.block-handle')) return
      const next = find(editor, home, e.clientX, e.clientY)
      setSpot((s) => (s && next && s.pos === next.pos && s.top === next.top && s.left === next.left ? s : next))
    }
    const hide = () => void (held.current || setSpot(null))
    const changed = ({ transaction }: { transaction: { docChanged: boolean } }) => void (transaction.docChanged && hide())
    home.addEventListener('pointermove', move)
    home.addEventListener('pointerleave', hide)
    editor.on('transaction', changed)
    return () => {
      home.removeEventListener('pointermove', move)
      home.removeEventListener('pointerleave', hide)
      editor.off('transaction', changed)
    }
  }, [editor, doc])

  if (!spot || !editor.state.doc.nodeAt(spot.pos)) return null
  const { pos } = spot
  const kind = kindAt(editor, pos)
  const canTurn = KINDS.some((k) => k.turn && k.id === kind)

  const toggle = (next: boolean) => {
    held.current = next
    setOpen(next)
    if (next) selectBlock(editor, pos)
    else setSpot(null)
  }
  const drag = (e: DragEvent) => {
    const { view } = editor
    selectBlock(editor, pos)
    if (!(view.state.selection instanceof NodeSelection)) return e.preventDefault()
    const slice = view.state.selection.content()
    const { dom, text } = view.serializeForClipboard(slice)
    e.dataTransfer.clearData()
    e.dataTransfer.setData('text/html', dom.innerHTML)
    e.dataTransfer.setData('text/plain', text)
    e.dataTransfer.effectAllowed = 'move'
    const ghost = view.nodeDOM(pos)
    if (ghost instanceof HTMLElement) e.dataTransfer.setDragImage(ghost, 0, 12)
    view.dragging = { slice, move: true }
    held.current = true
  }
  const drop = () => {
    held.current = false
    setSpot(null)
    // The moved block lands selected; leave just the cursor in it.
    editor.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(editor.state.selection.to).run()
    setTimeout(() => void (editor.isDestroyed || (editor.view.dragging = null)), 60)
  }

  return (
    <div className="block-handle" style={{ top: spot.top, left: spot.left }}>
      <Tip label="Add a block below" side="top">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => addBelow(editor, pos)}>
          <Plus />
        </button>
      </Tip>
      <Menu open={open} onOpenChange={(o) => void (o || toggle(false))}>
        {/* The menu hangs off an empty span: its own trigger opens on press, which would stop the grip being dragged. */}
        <span className="grip-spot">
          <MenuTrigger asChild>
            <span aria-hidden tabIndex={-1} />
          </MenuTrigger>
          <button
            type="button"
            className="grip"
            draggable
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Drag to move, click for options"
            title="Drag to move. Click for options."
            onClick={() => toggle(true)}
            onDragStart={drag}
            onDragEnd={drop}
          >
            <GripVertical />
          </button>
        </span>
        <MenuContent side="left" align="start" className="block-menu" onCloseAutoFocus={(e) => e.preventDefault()}>
          {canTurn && (
            <MenuSub label="Turn into" Icon={Repeat}>
              {KINDS.filter((k) => k.turn).map((k) => (
                <MenuCheck key={k.id} checked={k.id === kind} onSelect={() => turnInto(editor, pos, k)}>
                  <k.Icon /> {k.label}
                </MenuCheck>
              ))}
            </MenuSub>
          )}
          {(canTurn || kind === 'callout') && kind !== 'code' && (
            <MenuSub label="Colour" Icon={Palette}>
              <MenuCheck checked={!colorAt(editor, pos)} onSelect={() => colorBlock(editor, pos, null)}>
                <span className="hue hue-small" data-look="text">
                  A
                </span>{' '}
                Usual
              </MenuCheck>
              {INKS.map((c) => (
                <MenuCheck key={c} checked={colorAt(editor, pos) === c} onSelect={() => colorBlock(editor, pos, c)}>
                  <span className="hue hue-small" data-look={kind === 'callout' ? 'mark' : 'text'} data-ink={c}>
                    A
                  </span>{' '}
                  {inkName(c)}
                </MenuCheck>
              ))}
            </MenuSub>
          )}
          <MenuItem onSelect={() => duplicateBlock(editor, pos)}>
            <Copy /> Duplicate <kbd>⌘D</kbd>
          </MenuItem>
          <MenuItem onSelect={() => moveBlock(editor, pos, -1)}>
            <ArrowUp /> Move up <kbd>⇧⌘↑</kbd>
          </MenuItem>
          <MenuItem onSelect={() => moveBlock(editor, pos, 1)}>
            <ArrowDown /> Move down <kbd>⇧⌘↓</kbd>
          </MenuItem>
          {canTurn && kind !== 'code' && (
            <>
              <hr />
              <MenuItem onSelect={() => onAsk(pos)}>
                <MessageCircle /> Ask Blot
              </MenuItem>
              <MenuItem onSelect={() => onTask(pos)}>
                <TasksIcon /> Add to tasks
              </MenuItem>
            </>
          )}
          <hr />
          <MenuItem className="menu-danger" onSelect={() => deleteBlock(editor, pos)}>
            <Trash2 /> Delete
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  )
}
