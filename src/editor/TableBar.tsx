import type { Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { BetweenHorizontalStart, BetweenVerticalStart, PanelTop, TableColumnsSplit, TableRowsSplit, Trash2 } from 'lucide-react'

const TOOLS = [
  { label: 'Add row', Icon: BetweenHorizontalStart, run: (e: Editor) => e.chain().focus().addRowAfter().run() },
  { label: 'Add column', Icon: BetweenVerticalStart, run: (e: Editor) => e.chain().focus().addColumnAfter().run() },
  { label: 'Header row', Icon: PanelTop, run: (e: Editor) => e.chain().focus().toggleHeaderRow().run() },
  { label: 'Delete row', Icon: TableRowsSplit, run: (e: Editor) => e.chain().focus().deleteRow().run() },
  { label: 'Delete column', Icon: TableColumnsSplit, run: (e: Editor) => e.chain().focus().deleteColumn().run() },
  { label: 'Delete table', Icon: Trash2, run: (e: Editor) => e.chain().focus().deleteTable().run() },
]

/** Appears above a table while the cursor is in it. */
export function TableBar({ editor }: { editor: Editor }) {
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="tableBar"
      className="selection-bar"
      options={{ placement: 'top-start', offset: 8, shift: { padding: 8 } }}
      getReferencedVirtualElement={() => {
        const table = (editor.view.domAtPos(editor.state.selection.from).node as Node).parentElement?.closest('table')
        return table ? { getBoundingClientRect: () => table.getBoundingClientRect() } : null
      }}
      shouldShow={({ state, view, element }) =>
        editor.isActive('table') && state.selection.empty && (view.hasFocus() || element.contains(document.activeElement))
      }
    >
      <div className="tool-row" onMouseDown={(e) => e.preventDefault()}>
        {TOOLS.map(({ label, Icon, run }) => (
          <button
            key={label}
            type="button"
            className={label.startsWith('Add') ? 'tool-wide' : undefined}
            aria-label={label}
            title={label}
            data-danger={Icon === Trash2 || undefined}
            onClick={() => run(editor)}
          >
            <Icon /> {label.startsWith('Add') && label.slice(4).replace(/^./, (c) => c.toUpperCase())}
          </button>
        ))}
      </div>
    </BubbleMenu>
  )
}
