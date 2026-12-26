import type { Editor } from '@tiptap/react'
import { asInk, inkName, INKS, type Ink } from './colors'

export const setHighlight = (editor: Editor, color: Ink | null) =>
  color ? editor.chain().focus().setMark('highlight', { color }).run() : editor.chain().focus().unsetMark('highlight').run()
export const setInk = (editor: Editor, color: Ink | null) =>
  color ? editor.chain().focus().setMark('ink', { color }).run() : editor.chain().focus().unsetMark('ink').run()

/** The callout around the cursor, if there is one. */
export const inCallout = (editor: Editor) => editor.isActive('callout')

/** Text colours on top, highlighters under them. */
export function ColorPanel({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const ink = asInk(editor.getAttributes('ink').color)
  const mark = editor.isActive('highlight') ? (asInk(editor.getAttributes('highlight').color) ?? 'yellow') : null
  const box = inCallout(editor) ? (asInk(editor.getAttributes('callout').color) ?? 'yellow') : undefined
  const row = (label: string, now: Ink | null, look: 'text' | 'mark', pick: (c: Ink | null) => void, clear = true) => (
    <div role="group" aria-label={label}>
      <p className="menu-label">{label}</p>
      <div className="hues">
        {clear && (
          <button
            type="button"
            className="hue"
            data-look={look}
            aria-pressed={!now}
            aria-label={`${label}: none`}
            title="None"
            onClick={() => {
              pick(null)
              onDone()
            }}
          >
            A
          </button>
        )}
        {INKS.map((c) => (
          <button
            key={c}
            type="button"
            className="hue"
            data-look={look}
            data-ink={c}
            aria-pressed={now === c}
            aria-label={`${label}: ${inkName(c)}`}
            title={inkName(c)}
            onClick={() => {
              pick(c)
              onDone()
            }}
          >
            A
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div className="menu tool-panel tool-colors">
      {row('Text', ink, 'text', (c) => setInk(editor, c))}
      {row('Highlight', mark, 'mark', (c) => setHighlight(editor, c))}
      {box !== undefined &&
        row('Callout', box, 'mark', (c) => editor.chain().focus().updateAttributes('callout', { color: c }).run(), false)}
    </div>
  )
}
