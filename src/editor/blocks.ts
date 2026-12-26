import type { Editor } from '@tiptap/react'
import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model'
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state'
import {
  ChevronRight,
  CodeXml,
  FlaskConical,
  Footprints,
  Images,
  Target,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Lightbulb,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  Quote,
  Table,
  Type,
  type LucideIcon,
} from 'lucide-react'
import { PageIcon } from '@/components/icons'
import { toast } from 'sonner'
import { pickImage, readImage } from '@/lib/image'
import { addStep, plainStep } from './step'
import { createPage, getState, openDoc } from '@/lib/store'

export type Kind = {
  id: string
  label: string
  Icon: LucideIcon
  /** What you can type instead of opening the menu. */
  hint?: string
  words?: string
  group: 'Basic blocks' | 'Plan' | 'Media and pages'
  /** False for things that hold no text, so nothing can be turned into them. */
  turn: boolean
  apply: (editor: Editor) => unknown
}

const ITEMS = ['listItem', 'taskItem']
const LISTS = ['bulletList', 'orderedList', 'taskList']

/** Takes the current block back to plain text, out of any list it is in. */
function toText(editor: Editor) {
  if (editor.state.selection.$from.parent.type.name === 'detailsSummary') return void editor.commands.unsetDetails()
  for (let i = 0; i < 8; i++) {
    const { $from } = editor.state.selection
    const item = $from.depth > 1 ? $from.node(-1).type.name : ''
    if (!ITEMS.includes(item) || !editor.commands.liftListItem(item)) break
  }
  editor.commands.setParagraph()
}
const after = (fn: (editor: Editor) => unknown) => (editor: Editor) => {
  toText(editor)
  fn(editor)
}

/** Replaces the block around `$from` with an open toggle that uses its text as the title. */
export function toggleBlock(tr: Transaction, $from: ResolvedPos) {
  const { details, detailsSummary, detailsContent, paragraph } = tr.doc.type.schema.nodes
  const index = $from.index(-1)
  if (!$from.node(-1).canReplaceWith(index, index + 1, details)) return false
  const text: PMNode[] = []
  $from.parent.forEach((n) => void (n.isText && text.push(n)))
  const start = $from.before()
  const node = details.create({ open: true }, [detailsSummary.create(null, text), detailsContent.create(null, paragraph.create())])
  tr.replaceWith(start, $from.after(), node)
  tr.setSelection(TextSelection.create(tr.doc, start + 2 + node.child(0).content.size))
  return true
}

export async function insertImage(editor: Editor, file: File | null, pos?: number) {
  if (!file) return
  try {
    const src = await readImage(file)
    if (editor.isDestroyed) return
    const image = { type: 'image', attrs: { src } }
    if (pos === undefined) editor.chain().focus().insertContent(image).run()
    else editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), image).run()
  } catch {
    toast.error('That picture couldn’t be read')
  }
}

export const KINDS: Kind[] = [
  { id: 'text', label: 'Text', Icon: Type, words: 'paragraph plain', group: 'Basic blocks', turn: true, apply: toText },
  {
    id: 'h1',
    label: 'Heading 1',
    Icon: Heading1,
    hint: '#',
    words: 'title big',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.setHeading({ level: 1 })),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    Icon: Heading2,
    hint: '##',
    words: 'subtitle',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.setHeading({ level: 2 })),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    Icon: Heading3,
    hint: '###',
    words: 'small',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.setHeading({ level: 3 })),
  },
  {
    id: 'bullet',
    label: 'Bulleted list',
    Icon: List,
    hint: '-',
    words: 'unordered points',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.toggleBulletList()),
  },
  {
    id: 'number',
    label: 'Numbered list',
    Icon: ListOrdered,
    hint: '1.',
    words: 'ordered',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.toggleOrderedList()),
  },
  {
    id: 'todo',
    label: 'To-do list',
    Icon: ListTodo,
    hint: '[]',
    words: 'todo task checkbox checklist',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.toggleTaskList()),
  },
  {
    id: 'toggle',
    label: 'Toggle list',
    Icon: ChevronRight,
    hint: '>',
    words: 'collapse details hide',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.command(({ tr }) => toggleBlock(tr, tr.selection.$from))),
  },
  {
    id: 'callout',
    label: 'Callout',
    Icon: Lightbulb,
    words: 'note box tip',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.wrapIn('callout')),
  },
  {
    id: 'quote',
    label: 'Quote',
    Icon: Quote,
    hint: '"',
    words: 'blockquote',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.wrapIn('blockquote')),
  },
  {
    id: 'code',
    label: 'Code',
    Icon: CodeXml,
    hint: '```',
    words: 'snippet',
    group: 'Basic blocks',
    turn: true,
    apply: after((e) => e.commands.setCodeBlock()),
  },
  {
    id: 'divider',
    label: 'Divider',
    Icon: Minus,
    hint: '---',
    words: 'line rule separator',
    group: 'Basic blocks',
    turn: false,
    apply: after((e) => e.commands.setHorizontalRule()),
  },
  {
    id: 'table',
    label: 'Table',
    Icon: Table,
    words: 'grid rows columns',
    group: 'Basic blocks',
    turn: false,
    apply: after((e) => e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })),
  },
  {
    id: 'step',
    label: 'Step',
    Icon: Footprints,
    words: 'plan progress stage phase',
    group: 'Plan',
    turn: true,
    apply: (e) => addStep(e, 'step'),
  },
  {
    id: 'goal',
    label: 'End goal',
    Icon: Target,
    words: 'plan finish outcome',
    group: 'Plan',
    turn: false,
    apply: (e) => addStep(e, 'goal'),
  },
  {
    id: 'testing',
    label: 'Testing',
    Icon: FlaskConical,
    words: 'plan check verify test',
    group: 'Plan',
    turn: false,
    apply: (e) => addStep(e, 'testing'),
  },
  {
    id: 'pictures',
    label: 'Pictures from board',
    Icon: Images,
    words: 'reference image inspiration gallery',
    group: 'Media and pages',
    turn: false,
    apply: (e) => e.commands.insertContent({ type: 'pictures' }),
  },
  {
    id: 'image',
    label: 'Image',
    Icon: Image,
    words: 'picture photo screenshot upload',
    group: 'Media and pages',
    turn: false,
    apply: async (e) => insertImage(e, await pickImage()),
  },
  {
    id: 'page',
    label: 'Page',
    Icon: PageIcon,
    words: 'new subpage link',
    group: 'Media and pages',
    turn: false,
    apply: (e) => {
      // A page made here sits inside this one. Journal days can't hold pages, so from there it goes to the top.
      const here = getState().docs[e.view.dom.dataset.doc ?? '']
      const id = createPage(here && here.kind !== 'day' ? { parent: here.id } : {})
      e.commands.insertContent({ type: 'pageLink', attrs: { id } })
      openDoc(id)
    },
  },
]

function kindOf(node: PMNode, parent: PMNode | null): string {
  switch (node.type.name) {
    case 'heading':
      return `h${node.attrs.level}`
    case 'taskItem':
      return 'todo'
    case 'listItem':
      return parent?.type.name === 'orderedList' ? 'number' : 'bullet'
    case 'details':
      return 'toggle'
    case 'step':
      return node.attrs.kind as string
    case 'callout':
      return 'callout'
    case 'blockquote':
      return 'quote'
    case 'codeBlock':
      return 'code'
    case 'horizontalRule':
      return 'divider'
    case 'paragraph':
      return 'text'
    default:
      return node.type.name
  }
}

export const kindAt = (editor: Editor, pos: number) => {
  const node = editor.state.doc.nodeAt(pos)
  return node ? kindOf(node, editor.state.doc.resolve(pos).parent) : 'text'
}

/** The kind of block the cursor is in, looking outwards from the text. */
export function currentKind(editor: Editor) {
  const { $from } = editor.state.selection
  if ($from.depth === 0) return 'text'
  if ($from.parent.type.name === 'detailsSummary') return 'toggle'
  if ($from.parent.type.name === 'stepTitle') return $from.node(-1).attrs.kind as string
  const own = kindOf($from.parent, null)
  if (own !== 'text' || $from.depth < 2) return own
  const outer = kindOf($from.node(-1), $from.node(-2))
  return ['bullet', 'number', 'todo', 'callout', 'quote'].includes(outer) ? outer : 'text'
}

/** Where the movable block around a position starts: a list item, or a whole top-level block. */
export function blockAt($pos: ResolvedPos): number | null {
  for (let d = $pos.depth; d > 0; d--) {
    if (!ITEMS.includes($pos.node(d).type.name)) continue
    let nested = true
    for (let up = d - 1; up > 0; up--) nested &&= [...ITEMS, ...LISTS, 'step'].includes($pos.node(up).type.name)
    if (nested) return $pos.before(d)
  }
  // Blocks under a step move on their own; its title moves the whole step.
  if ($pos.depth > 1 && $pos.node(1).type.name === 'step' && $pos.node(2).type.name !== 'stepTitle') return $pos.before(2)
  if ($pos.depth) return $pos.before(1)
  return $pos.nodeAfter ? $pos.pos : null
}

export function turnInto(editor: Editor, pos: number, kind: Kind) {
  const { tr, doc, schema } = editor.state
  const node = doc.nodeAt(pos)
  if (!node || kindAt(editor, pos) === kind.id) return
  let end = pos + node.nodeSize
  let first = pos
  if (['callout', 'blockquote', 'details', 'step'].includes(node.type.name)) {
    const inside: PMNode[] = []
    if (node.type.name === 'details') {
      inside.push(schema.nodes.paragraph.create(null, node.child(0).content))
      // An untouched toggle has one blank line inside; don't leave it behind.
      if (node.child(1).textContent || node.child(1).childCount > 1) node.child(1).forEach((n) => void inside.push(n))
    } else if (node.type.name === 'step') inside.push(...plainStep(node))
    else node.forEach((n) => void inside.push(n))
    tr.replaceWith(pos, end, inside)
    end = pos + inside.reduce((n, x) => n + x.nodeSize, 0)
    if (!['callout', 'quote'].includes(kind.id)) end = pos + inside[0].nodeSize
  } else if (ITEMS.includes(node.type.name)) {
    first = pos + 1
    end = first + node.child(0).nodeSize
  }
  tr.setSelection(TextSelection.between(tr.doc.resolve(first + 1), tr.doc.resolve(end - 1)))
  editor.view.dispatch(tr)
  kind.apply(editor)
  editor.commands.setTextSelection(editor.state.selection.to)
  editor.view.focus()
}

export function selectBlock(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos)
  if (node && NodeSelection.isSelectable(node))
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)))
}

export function duplicateBlock(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos)
  if (node) editor.view.dispatch(editor.state.tr.insert(pos + node.nodeSize, node).scrollIntoView())
}

export function deleteBlock(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return
  editor.view.dispatch(editor.state.tr.deleteRange(pos, pos + node.nodeSize))
  editor.view.focus()
}

/** Swaps a block with its neighbour, keeping the cursor in it. */
export function moveBlock(editor: Editor, pos: number, by: -1 | 1) {
  const { tr, doc, selection } = editor.state
  const $pos = doc.resolve(pos)
  const index = $pos.index()
  const node = $pos.parent.maybeChild(index)
  const other = $pos.parent.maybeChild(index + by)
  if (!node || !other || other.type.name === 'stepTitle') return false
  const start = by < 0 ? pos - other.nodeSize : pos
  tr.replaceWith(start, start + node.nodeSize + other.nodeSize, by < 0 ? [node, other] : [other, node])
  const shift = by < 0 ? -other.nodeSize : other.nodeSize
  const inside = selection instanceof TextSelection && selection.from > pos && selection.to < pos + node.nodeSize
  if (inside) tr.setSelection(TextSelection.create(tr.doc, selection.from + shift, selection.to + shift))
  else if (NodeSelection.isSelectable(node)) tr.setSelection(NodeSelection.create(tr.doc, pos + shift))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}

/** The + button: opens the block menu on a blank line under this block. */
export function addBelow(editor: Editor, pos: number) {
  const { doc, schema, tr } = editor.state
  const node = doc.nodeAt(pos)
  if (!node) return
  const blank = schema.nodes.paragraph.create(null, schema.text('/'))
  const isItem = ITEMS.includes(node.type.name)
  const empty = !node.textContent && (node.type.name === 'paragraph' || (isItem && node.childCount === 1))
  if (empty) {
    const at = pos + (isItem ? 2 : 1)
    tr.insertText('/', at).setSelection(TextSelection.create(tr.doc, at + 1))
  } else {
    const at = pos + node.nodeSize
    tr.insert(at, isItem ? node.type.create(null, blank) : blank).setSelection(TextSelection.create(tr.doc, at + (isItem ? 3 : 2)))
  }
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}
