import { mergeAttributes, Mark, type Editor } from '@tiptap/react'

/** Marks the words a task, decision or question came from. */
export const Trace = Mark.create({
  name: 'trace',
  inclusive: false,
  addAttributes: () => ({
    id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-trace'), renderHTML: (a) => ({ 'data-trace': a.id }) },
  }),
  parseHTML: () => [{ tag: 'span[data-trace]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), 0],
})

/** A suggested cut. The words stay in place until you accept. */
export const Cut = Mark.create({
  name: 'cut',
  priority: 200, // before strikethrough, which also reads <del>
  inclusive: false,
  parseHTML: () => [{ tag: 'del[data-cut]' }],
  renderHTML: () => ['del', { 'data-cut': '' }, 0],
})

const FILLER = /\b(really|just|actually|basically|honestly|kind of|sort of|very|simply|quite)\s/g

type Range = { from: number; to: number }

/** Finds filler words in the selection and suggests cutting them. Returns how many. */
export function suggestCuts(editor: Editor): number {
  const { from, to } = editor.state.selection
  const hits: Range[] = []
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || !node.text) return
    for (const m of node.text.matchAll(FILLER)) {
      const start = pos + m.index
      if (start >= from && start + m[0].length <= to) hits.push({ from: start, to: start + m[0].length })
    }
  })
  if (!hits.length) return 0
  const tr = editor.state.tr
  hits.forEach((h) => tr.addMark(h.from, h.to, editor.schema.marks.cut.create()))
  editor.view.dispatch(tr)
  return hits.length
}

export function cutRanges(editor: Editor): Range[] {
  const out: Range[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some((m) => m.type.name === 'cut')) out.push({ from: pos, to: pos + node.nodeSize })
  })
  return out
}

export function settleCuts(editor: Editor, accept: boolean) {
  const tr = editor.state.tr
  for (const r of cutRanges(editor).reverse()) {
    if (accept) tr.delete(r.from, r.to)
    else tr.removeMark(r.from, r.to, editor.schema.marks.cut)
  }
  editor.view.dispatch(tr)
  editor.commands.focus()
}
