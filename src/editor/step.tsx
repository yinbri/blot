import { Extension, mergeAttributes, Node, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { Check, ImagePlus, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { titleOf, pictureOf } from '@/board/find'
import type { Progress } from '@/lib/plan'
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

/** A step, the end goal or testing from a plan made before: a title with ordinary blocks under it. It's kept so those pages still open and save as they were. */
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
    /** From when steps were run by agents. Kept so a saved plan isn't changed by opening it. */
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
    return [
      new Plugin({
        props: {
          decorations: ({ doc }) => {
            const marks: Decoration[] = []
            doc.forEach((node, pos) => {
              if (node.type.name !== 'step') return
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
