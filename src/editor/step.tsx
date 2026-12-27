import { Extension, mergeAttributes, Node, NodeViewWrapper, ReactNodeViewRenderer, type Editor, type NodeViewProps } from '@tiptap/react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { createRoot } from 'react-dom/client'
import { Check, ImagePlus, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { titleOf, pictureOf } from '@/board/find'
import type { Progress } from '@/lib/plan'
import type { StepKind } from '@/lib/plan-html'
import { StepRun } from '@/components/run/StepRun'
import { go, update, useStore, type BoardItem } from '@/lib/store'
import { openSide } from '@/lib/work'
import { Sketch } from '@/views/Sketch'

export function countChecks(node: PMNode): Progress {
  const n = { done: 0, all: 0 }
  node.descendants((child) => {
    if (child.type.name !== 'taskItem') return
    n.all++
    if (child.attrs.checked) n.done++
  })
  return n
}

const roots = new WeakMap<globalThis.Node, ReturnType<typeof createRoot>>()

/** A step, the end goal or testing: a title with ordinary blocks under it. */
export const Step = Node.create({
  name: 'step',
  // Its own group, so steps sit side by side on the page and never inside each other.
  group: 'planStep',
  content: 'stepTitle block*',
  defining: true,
  addAttributes: () => ({
    kind: {
      default: 'step',
      parseHTML: (el: HTMLElement) => (['goal', 'testing'].includes(el.dataset.step ?? '') ? el.dataset.step : 'step'),
      renderHTML: (a) => ({ 'data-step': a.kind }),
    },
    /** Given to a step the first time it's started, so its runs can find it. */
    id: {
      default: null,
      parseHTML: (el: HTMLElement) => el.dataset.stepId || null,
      renderHTML: (a) => (a.id ? { 'data-step-id': a.id } : {}),
    },
  }),
  parseHTML: () => [{ tag: 'section[data-step]' }],
  renderHTML: ({ HTMLAttributes }) => ['section', mergeAttributes(HTMLAttributes), 0],
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        // A blank line partway down a step is just a blank line; at the end it leaves the step.
        const midStep =
          empty &&
          $from.depth === 2 &&
          $from.node(1).type.name === 'step' &&
          $from.parent.type.name === 'paragraph' &&
          !$from.parent.content.size &&
          $from.index(1) < $from.node(1).childCount - 1
        return midStep && editor.commands.splitBlock()
      },
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parentOffset || $from.parent.type.name !== 'stepTitle') return false
        return editor.commands.command(({ tr }) => openStep(tr, $from.before(1)))
      },
    }
  },
  /** Writes each count on its title, where the styles turn it into a bar. */
  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        // A copied step is a new piece of work, so it doesn't keep the original's runs.
        appendTransaction(changes, _before, { doc, tr }) {
          if (!changes.some((c) => c.docChanged)) return null
          const seen = new Set<string>()
          doc.forEach((node, pos) => {
            if (node.type.name !== 'step' || !node.attrs.id) return
            if (seen.has(node.attrs.id)) tr.setNodeAttribute(pos, 'id', null)
            seen.add(node.attrs.id)
          })
          return tr.docChanged ? tr : null
        },
        props: {
          decorations: ({ doc }) => {
            const marks: Decoration[] = []
            let nth = 0
            doc.forEach((node, pos) => {
              if (node.type.name !== 'step') return
              if (node.attrs.kind === 'step')
                marks.push(
                  Decoration.widget(
                    pos + node.nodeSize - 1,
                    (_view, getPos) => {
                      const box = Object.assign(document.createElement('div'), { className: 'step-run', contentEditable: 'false' })
                      const root = createRoot(box)
                      roots.set(box, root)
                      // The editor can draw this while React is drawing the page, and a root can't start then.
                      queueMicrotask(() => root.render(<StepRun editor={editor} getPos={getPos} />))
                      return box
                    },
                    {
                      // Kept by order, so typing in a step doesn't rebuild what's under it.
                      key: `run-${nth++}`,
                      side: 1,
                      ignoreSelection: true,
                      stopEvent: () => true,
                      destroy: (box) => {
                        const root = roots.get(box)
                        setTimeout(() => root?.unmount())
                      },
                    },
                  ),
                )
              const { done, all } = countChecks(node)
              if (all)
                marks.push(
                  Decoration.node(pos + 1, pos + 1 + node.child(0).nodeSize, {
                    'data-count': `${done} of ${all}`,
                    style: `--done: ${(done / all) * 100}%`,
                  }),
                )
            })
            return DecorationSet.create(doc, marks)
          },
        },
      }),
    ]
  },
})

export const StepTitle = Node.create({
  name: 'stepTitle',
  content: 'inline*',
  defining: true,
  parseHTML: () => [{ tag: 'h2[data-step-title]', priority: 80 }],
  renderHTML: () => ['h2', { 'data-step-title': '' }, 0],
})

/** Turns a step back into plain blocks, title first. */
function openStep(tr: Transaction, pos: number) {
  const node = tr.doc.nodeAt(pos)
  if (node?.type.name !== 'step') return false
  tr.replaceWith(pos, pos + node.nodeSize, plainStep(node))
  tr.setSelection(TextSelection.create(tr.doc, pos + 1))
  return true
}
export function plainStep(node: PMNode) {
  const blocks = [node.type.schema.nodes.paragraph.create(null, node.child(0).content)]
  node.forEach((n, _at, i) => void (i && blocks.push(n)))
  return blocks
}

/** Uses the current line as the title. Inside another block, the new step goes after it. */
export function addStep(editor: Editor, kind: StepKind) {
  return editor.commands.command(({ tr }) => {
    const { $from } = tr.selection
    const { step, stepTitle, paragraph, taskList, taskItem, bulletList, listItem, pictures } = tr.doc.type.schema.nodes
    if ($from.depth === 0) return false
    const text = $from.parent.type.name === 'stepTitle' ? undefined : $from.parent.content
    const name = kind === 'goal' ? 'End goal' : 'Testing'
    const title = text?.size ? text : kind === 'step' ? undefined : tr.doc.type.schema.text(name)
    const body =
      kind === 'goal'
        ? [bulletList.create(null, listItem.create(null, paragraph.create())), pictures.create()]
        : [taskList.create(null, taskItem.create(null, paragraph.create()))]
    const node = step.create({ kind }, [stepTitle.create(null, title), ...body])
    let at = $from.before(1)
    if ($from.depth === 1) tr.replaceWith(at, $from.after(1), node)
    else {
      at = $from.after(1)
      tr.insert(at, node)
      if (text) {
        // Take the line along, with any list or box that held nothing else.
        let d = $from.depth
        while (d > 1 && $from.node(d - 1).childCount === 1 && $from.node(d - 1).type.name !== 'step') d--
        const needed = ['listItem', 'taskItem'].includes($from.node(d - 1).type.name)
        tr.delete(needed ? $from.start(d) : $from.before(d), needed ? $from.end(d) : $from.after(d))
        at = tr.mapping.maps[tr.mapping.maps.length - 1].map(at)
      }
    }
    const titled = tr.doc.nodeAt(at)!.child(0).content.size
    // A named section is ready to fill in; a blank step wants its title first.
    tr.setSelection(TextSelection.near(tr.doc.resolve(kind === 'step' && !titled ? at + 2 : at + titled + 3)))
    tr.scrollIntoView()
    return true
  })
}

const Thumb = ({ item }: { item: BoardItem }) =>
  pictureOf(item) ? (
    <img src={pictureOf(item)} alt="" draggable={false} />
  ) : item.type === 'sketch' ? (
    <Sketch kind={item.sketch} />
  ) : (
    <span className="ref-text">{titleOf(item)}</span>
  )

function PicturesView({ node, updateAttributes, selected }: NodeViewProps) {
  const ids = node.attrs.ids as string[]
  const board = useStore((s) => s.board)
  const work = useStore((s) => s.workId)
  const shown = ids.flatMap((id) => board.find((b) => b.id === id) ?? [])
  const flip = (id: string) => updateAttributes({ ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] })
  return (
    <NodeViewWrapper className="refs" data-selected={selected || undefined} contentEditable={false}>
      {shown.map((item) => (
        <div key={item.id} className="ref">
          <button
            type="button"
            className="ref-open"
            aria-label={`Open ${titleOf(item)} on the board`}
            onClick={() => {
              if (item.on?.includes(work)) openSide(work, 'refs')
              else go('board')
              update({ split: null, boardFolder: '', boardOpen: item.id })
            }}
          >
            <Thumb item={item} />
          </button>
          <button type="button" className="ref-remove" aria-label={`Remove ${titleOf(item)} from this plan`} onClick={() => flip(item.id)}>
            <X />
          </button>
        </div>
      ))}
      <Popover.Root>
        <Popover.Trigger className="ref-add press">
          <ImagePlus /> Add from board
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="menu ref-picker" align="start" sideOffset={6} collisionPadding={8} aria-label="Pick from the board">
            {!board.length && <p>Nothing in Inspiration yet. Add pictures there first.</p>}
            {[...board]
              .sort((a, b) => Number(!!b.on?.includes(work)) - Number(!!a.on?.includes(work)) || (b.added ?? 0) - (a.added ?? 0))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ref-open"
                  aria-pressed={ids.includes(item.id)}
                  aria-label={titleOf(item)}
                  title={titleOf(item)}
                  onClick={() => flip(item.id)}
                >
                  <Thumb item={item} />
                  {ids.includes(item.id) && (
                    <span className="ref-check">
                      <Check />
                    </span>
                  )}
                </button>
              ))}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </NodeViewWrapper>
  )
}

/** Pictures borrowed from the board, so there is only ever one copy. */
export const Pictures = Node.create({
  name: 'pictures',
  group: 'block',
  atom: true,
  addAttributes: () => ({
    ids: {
      default: [],
      parseHTML: (el: HTMLElement) => (el.getAttribute('data-pictures') ?? '').split(' ').filter(Boolean),
      renderHTML: (a) => ({ 'data-pictures': (a.ids as string[]).join(' ') }),
    },
  }),
  parseHTML: () => [{ tag: 'div[data-pictures]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PicturesView, { stopEvent: ({ event }) => !!(event.target as Element).closest?.('button') }),
})

export const PlanDocument = Extension.create({ name: 'planBlocks', addExtensions: () => [Step, StepTitle, Pictures] })
