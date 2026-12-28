import { ClipboardPaste, Copy, PencilLine, RefreshCw, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { noteHere } from '@/lib/note-agent'
import { getState, openDoc, update, useStore, type Message } from '@/lib/store'
import { chatHere } from '@/lib/chat'

/** Everything a message says, points included. */
const wordsOf = (m: Message) => [m.text, ...(m.points?.list.map((p) => `- ${p.text}`) ?? [])].filter(Boolean).join('\n')

async function copy(m: Message) {
  try {
    await navigator.clipboard.writeText(wordsOf(m))
    toast('Copied')
  } catch {
    toast.error('Copying was blocked')
  }
}

/** Puts it at the end of the note as plain text, whatever it contains. */
function paste(m: Message) {
  const s = getState()
  const doc = [noteHere(s), s.docs[chatHere(s)]].find((d) => d && d.kind !== 'plan')
  if (!doc) return
  const box = document.createElement('div')
  for (const line of wordsOf(m)
    .split('\n')
    .filter((l) => l.trim())) {
    const p = Object.assign(document.createElement('p'), { textContent: line.replace(/^\s*[-*]\s+/, '') })
    if (!/^\s*[-*]\s/.test(line)) box.append(p)
    else {
      const list = box.lastElementChild?.tagName === 'UL' ? box.lastElementChild : box.appendChild(document.createElement('ul'))
      list.appendChild(document.createElement('li')).append(p)
    }
  }
  const before = doc.html
  const html = before.replace(/(<p><\/p>)+$/, '') + box.innerHTML
  const put = (next: string) =>
    update((st) => ({ docs: { ...st.docs, [doc.id]: { ...st.docs[doc.id], html: next, updated: Date.now() } }, synced: Date.now() }))
  put(html)
  toast(`Put in ${doc.title || 'your note'}`, {
    action: {
      label: 'Undo',
      onClick: () => (getState().docs[doc.id]?.html === html ? put(before) : toast('The note has changed since, so it’s left as it is')),
    },
    cancel: { label: 'Open', onClick: () => openDoc(doc.id) },
  })
}

const Tool = ({ label, Icon, off, onClick }: { label: string; Icon: LucideIcon; off?: boolean; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} disabled={off} onClick={onClick}>
    <Icon />
  </button>
)

/** Under each message: copy it, put it in the note, change it or ask again. */
export function MessageTools({ m, busy, onEdit, onAgain }: { m: Message; busy: boolean; onEdit?: () => void; onAgain?: () => void }) {
  const canPaste = useStore((s) => [noteHere(s), s.docs[chatHere(s)]].some((d) => d && d.kind !== 'plan'))
  return (
    <div className="msg-tools">
      <Tool label="Copy" Icon={Copy} onClick={() => void copy(m)} />
      {m.from === 'blot' && canPaste && !m.failed && <Tool label="Paste into the note" Icon={ClipboardPaste} onClick={() => paste(m)} />}
      {onEdit && <Tool label="Edit and send again" Icon={PencilLine} off={busy} onClick={onEdit} />}
      {onAgain && <Tool label={m.failed ? 'Try again' : 'Answer again'} Icon={RefreshCw} off={busy} onClick={onAgain} />}
    </div>
  )
}
