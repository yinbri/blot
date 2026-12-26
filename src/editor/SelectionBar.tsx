import { keys as shortcut } from '@/lib/desktop'
import { TextSelection } from '@tiptap/pm/state'
import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  Baseline,
  Bold,
  Check,
  ChevronDown,
  CodeXml,
  Highlighter,
  Italic,
  Link2,
  MessageCircle,
  Pin,
  Scissors,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react'
import { DecisionsIcon, TasksIcon } from '@/components/icons'
import { useState } from 'react'
import { toast } from 'sonner'
import { suggestCuts } from '@/lib/editor'
import { addContext, addTask, addToBoard, getState, go, update, type Source } from '@/lib/store'
import { workOf } from '@/lib/tree'
import { safeUrl, uid } from '@/lib/utils'
import { openSide } from '@/lib/work'
import { currentKind, KINDS } from './blocks'
import { ColorPanel } from './ColorMenu'
import { asInk } from './colors'

const short = (s: string, n = 72) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[.,;:]+$/, '')

/** Marks the selected words and returns a link back to them. */
function trace(editor: Editor, docId: string): Source {
  const { from, to } = editor.state.selection
  const quote = editor.state.doc.textBetween(from, to, ' ').trim()
  const existing = editor.getAttributes('trace').id as string | undefined
  const traceId = existing ?? `t-${uid()}`
  if (!existing) editor.chain().setMark('trace', { id: traceId }).run()
  return { docId, traceId, quote }
}

const saveAs = {
  ask: (source: Source) => addContext({ id: source.traceId, label: short(source.quote, 48), source }),
  task: (source: Source) => {
    addTask(short(sentence(source.quote)), source)
    toast('Task added', { action: { label: 'View', onClick: () => go('tasks') } })
  },
  decision: (source: Source) => {
    update((s) => ({ decisions: [{ id: uid(), title: short(sentence(source.quote)), why: '', rejected: '', source }, ...s.decisions] }))
    toast('Decision saved', { action: { label: 'Add the reason', onClick: () => go('decisions') } })
  },
  pin: (source: Source) => {
    const work = workOf(getState().docs, source.docId)
    addToBoard([{ type: 'note', w: 220, text: source.quote, ...(work && { on: [work] }) }])
    toast(work ? 'Pinned to this work’s board' : 'Pinned to Inspiration', {
      action: { label: 'View', onClick: () => (work ? openSide(work, 'refs') : go('board')) },
    })
  },
}

/** Saves the selected words somewhere, leaving a link behind. */
export function keep(editor: Editor, docId: string, as: keyof typeof saveAs) {
  if (!editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ').trim())
    return void toast('Write something there first')
  const source = trace(editor, docId)
  editor.commands.setTextSelection(editor.state.selection.to)
  saveAs[as](source)
}

const KEEP: { as: keyof typeof saveAs; label: string; Icon: LucideIcon }[] = [
  { as: 'ask', label: 'Ask Blot', Icon: MessageCircle },
  { as: 'task', label: 'Task', Icon: TasksIcon },
  { as: 'decision', label: 'Decision', Icon: DecisionsIcon },
  { as: 'pin', label: 'Pin', Icon: Pin },
]
const STYLES: { mark: string; label: string; keys: string; Icon: LucideIcon }[] = [
  { mark: 'bold', label: 'Bold', keys: shortcut('⌘B'), Icon: Bold },
  { mark: 'italic', label: 'Italic', keys: shortcut('⌘I'), Icon: Italic },
  { mark: 'underline', label: 'Underline', keys: shortcut('⌘U'), Icon: Underline },
  { mark: 'strike', label: 'Strikethrough', keys: shortcut('⇧⌘S'), Icon: Strikethrough },
  { mark: 'code', label: 'Code', keys: shortcut('⌘E'), Icon: CodeXml },
  { mark: 'highlight', label: 'Highlight', keys: shortcut('⇧⌘H'), Icon: Highlighter },
]

export function SelectionBar({ editor, docId }: { editor: Editor; docId: string }) {
  const [panel, setPanel] = useState<'turn' | 'link' | 'color' | null>(null)
  const now = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      kind: currentKind(e),
      marks: STYLES.filter((s) => e.isActive(s.mark)).map((s) => s.mark),
      href: (e.getAttributes('link').href as string | undefined) ?? '',
      ink: asInk(e.getAttributes('ink').color),
    }),
  })
  const kind = KINDS.find((k) => k.id === now.kind) ?? KINDS[0]
  const flip = (p: 'turn' | 'link' | 'color') => () => setPanel(panel === p ? null : p)

  const link = (raw: string) => {
    const text = raw.trim()
    const chain = editor.chain().focus().extendMarkRange('link')
    if (!text) chain.unsetLink().run()
    else {
      const url = safeUrl(text) ?? (/^[^\s:/]+\.[^\s:]+$/.test(text) ? safeUrl(`https://${text}`) : null)
      if (!url) return void toast('That isn’t a web address')
      chain.setLink({ href: url.href }).run()
    }
    setPanel(null)
  }

  return (
    <BubbleMenu
      editor={editor}
      className="selection-bar"
      options={{ placement: 'top-start', offset: 8, shift: { padding: 8 }, onHide: () => setPanel(null) }}
      shouldShow={({ state, view, element }) =>
        state.selection instanceof TextSelection &&
        !state.selection.empty &&
        !!state.doc.textBetween(state.selection.from, state.selection.to).length &&
        !editor.isActive('codeBlock') &&
        (view.hasFocus() || element.contains(document.activeElement))
      }
    >
      {/* Keeps the words selected while you press buttons. */}
      <div onMouseDown={(e) => void ((e.target as Element).closest('input') || e.preventDefault())}>
        <div className="tool-row">
          <button type="button" className="tool-wide" aria-expanded={panel === 'turn'} onClick={flip('turn')}>
            {kind.label} <ChevronDown />
          </button>
          <i />
          {STYLES.map(({ mark, label, keys, Icon }) => (
            <button
              key={mark}
              type="button"
              aria-label={label}
              title={`${label} ${keys}`}
              aria-pressed={now.marks.includes(mark)}
              onClick={() => editor.chain().focus().toggleMark(mark).run()}
            >
              <Icon />
            </button>
          ))}
          <button
            type="button"
            className="tool-ink"
            data-ink={now.ink ?? undefined}
            aria-label="Colours"
            title="Colours"
            aria-expanded={panel === 'color'}
            onClick={flip('color')}
          >
            <Baseline />
          </button>
          <button
            type="button"
            aria-label="Link"
            title="Link"
            aria-pressed={!!now.href}
            aria-expanded={panel === 'link'}
            onClick={flip('link')}
          >
            <Link2 />
          </button>
        </div>
        <div className="tool-row">
          {KEEP.map(({ as, label, Icon }) => (
            <button key={as} type="button" className="tool-wide" onClick={() => keep(editor, docId, as)}>
              <Icon /> {label}
            </button>
          ))}
          <button
            type="button"
            className="tool-wide"
            onClick={() => {
              if (!suggestCuts(editor)) toast('No filler words in that selection')
              editor.commands.setTextSelection(editor.state.selection.to)
            }}
          >
            <Scissors /> Trim
          </button>
        </div>
        {panel === 'turn' && (
          <div className="menu tool-panel">
            {KINDS.filter((k) => k.turn).map((k) => (
              <button
                key={k.id}
                type="button"
                className="menu-item"
                onClick={() => {
                  if (k.id !== now.kind) k.apply(editor)
                  editor.view.focus()
                  setPanel(null)
                }}
              >
                <k.Icon /> {k.label} {k.id === now.kind && <Check className="menu-check" />}
              </button>
            ))}
          </div>
        )}
        {panel === 'color' && <ColorPanel editor={editor} onDone={() => setPanel(null)} />}
        {panel === 'link' && (
          <form
            className="menu tool-panel tool-link"
            onSubmit={(e) => {
              e.preventDefault()
              link(String(new FormData(e.currentTarget).get('url') ?? ''))
            }}
          >
            <input
              name="url"
              autoFocus
              defaultValue={now.href}
              placeholder="Paste a link"
              aria-label="Link address"
              autoComplete="off"
              onKeyDown={(e) => void (e.key === 'Escape' && (setPanel(null), editor.view.focus()))}
            />
            {now.href && (
              <button type="button" className="menu-item" onClick={() => link('')}>
                Remove link
              </button>
            )}
          </form>
        )}
      </div>
    </BubbleMenu>
  )
}
