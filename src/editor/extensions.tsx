import { Blockquote } from '@tiptap/extension-blockquote'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder, Selection } from '@tiptap/extensions'
import {
  Extension,
  InputRule,
  Mark,
  mergeAttributes,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  wrappingInputRule,
  type NodeViewProps,
} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { DocIcon } from '@/components/icons'
import { Cut, Trace } from '@/lib/editor'
import { openDoc, useStore } from '@/lib/store'
import { Code } from './code'
import { asInk } from './colors'
import { PlanDocument } from './step'
import { blockAt, duplicateBlock, moveBlock, toggleBlock } from './blocks'

/** A colour by name. It's never a style, so nothing pasted in can restyle the app. */
const color = () => ({
  color: {
    default: null,
    parseHTML: (el: HTMLElement) => asInk(el.getAttribute('data-ink')),
    renderHTML: (a: Record<string, unknown>) => (asInk(a.color) ? { 'data-ink': a.color } : {}),
  },
})
const Ink = Mark.create({
  name: 'ink',
  addAttributes: color,
  parseHTML: () => [{ tag: 'span[data-ink]', getAttrs: (el) => (asInk(el.getAttribute('data-ink')) ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
})

const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: color,
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-callout': '' }, HTMLAttributes), 0],
})

function PageLinkView({ node, selected }: NodeViewProps) {
  const id = node.attrs.id as string
  const doc = useStore((s) => s.docs[id])
  const title = doc ? doc.title || 'Untitled' : null
  return (
    <NodeViewWrapper>
      <button
        type="button"
        className="page-link"
        data-selected={selected || undefined}
        disabled={title === null}
        onClick={() => openDoc(id)}
      >
        <DocIcon doc={doc} /> <span>{title ?? 'Deleted page'}</span>
      </button>
    </NodeViewWrapper>
  )
}
const PageLink = Node.create({
  name: 'pageLink',
  group: 'block',
  atom: true,
  addAttributes: () => ({
    id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-page'), renderHTML: (a) => ({ 'data-page': a.id }) },
  }),
  parseHTML: () => [{ tag: 'div[data-page]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(PageLinkView),
})

/** Notion's typing shortcuts: > for a toggle, " for a quote. */
const Shortcuts = Extension.create({
  name: 'blockShortcuts',
  addInputRules: () => [
    new InputRule({
      find: /^>\s$/,
      handler: ({ state, range }) => {
        const { tr } = state
        if (tr.doc.resolve(range.from).parent.type.name !== 'paragraph') return null
        tr.delete(range.from, range.to)
        if (!toggleBlock(tr, tr.doc.resolve(range.from))) return null
      },
    }),
  ],
  addKeyboardShortcuts() {
    const move = (by: -1 | 1) => () => {
      const pos = blockAt(this.editor.state.selection.$from)
      if (pos !== null) moveBlock(this.editor, pos, by)
      return true
    }
    return {
      'Mod-Shift-ArrowUp': move(-1),
      'Mod-Shift-ArrowDown': move(1),
      'Mod-d': () => {
        const pos = blockAt(this.editor.state.selection.$from)
        if (pos !== null) duplicateBlock(this.editor, pos)
        return true
      },
    }
  },
})

export const extensions = (first: string) => [
  Node.create({ name: 'doc', topNode: true, content: '(block | planStep)+' }),
  PlanDocument,
  StarterKit.configure({
    document: false,
    codeBlock: false,
    heading: { levels: [1, 2, 3] },
    blockquote: false,
    link: { openOnClick: false, protocols: ['http', 'https'] },
    dropcursor: { color: 'var(--foreground)', width: 3 },
  }),
  Code,
  Blockquote.extend({
    addInputRules() {
      return [wrappingInputRule({ find: /^\s*["“”]\s$/, type: this.type })]
    },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Details.configure({ persist: true, openWithoutDelay: true }),
  DetailsSummary,
  DetailsContent,
  TableKit.configure({ table: { resizable: true, cellMinWidth: 80 } }),
  // Only pictures stored inside the note. A pasted web picture could report back when it loads.
  Image.extend({ parseHTML: () => [{ tag: 'img[src^="data:image/"]' }] }).configure({
    allowBase64: true,
    resize: { enabled: true, directions: ['left', 'right'], minWidth: 80, alwaysPreserveAspectRatio: true },
  }),
  Highlight.extend({ addAttributes: color }),
  Ink,
  Callout,
  PageLink,
  Selection,
  Shortcuts,
  Placeholder.configure({
    includeChildren: true,
    // Runs before the editor has the new document, so hints that depend on the parent block are in the styles.
    placeholder: ({ editor, node }) => {
      if (node.type.name === 'heading') return `Heading ${node.attrs.level}`
      if (node.type.name === 'detailsSummary') return 'Toggle'
      if (node.type.name !== 'paragraph') return ''
      return editor.isEmpty ? first : 'Write, or press / for blocks'
    },
  }),
  Trace,
  Cut,
]
