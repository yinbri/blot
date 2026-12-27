import { useEffect, useState } from 'react'
import { Sheet } from '@/components/run/dialogs'
import { Button } from '@/components/ui/button'
import { getState, patchDoc, useStore } from '@/lib/store'

const EVENT = 'open-icon-picker'
export const pickIcon = (id: string) => dispatchEvent(new CustomEvent(EVENT, { detail: id }))

const EMOJI =
  '💡 📝 📌 📚 🔍 🧠 🎯 🚀 ✏️ 🎨 🖌️ 📐 🧩 🔧 ⚙️ 🧪 🐛 💻 📱 🖥️ 🌐 🔒 🔑 📦 📊 📈 🗓️ ⏰ ✅ 🔥 ⭐ 💬 📣 🎧 🎬 📷 🌱 🌿 🌸 🍋 🍓 ☕ 🌊 🌙 ☀️ 🏔️ 🏡 🐙'.split(
    ' ',
  )
/** The first whole emoji in what was typed, so a family or a flag stays in one piece. */
function firstEmoji(text: string) {
  for (const { segment } of new Intl.Segmenter().segment(text))
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment)) return segment
  return ''
}

export function IconPicker() {
  const [id, setId] = useState('')
  const [text, setText] = useState('')
  const icon = useStore((s) => s.docs[id]?.icon)
  useEffect(() => {
    const on = (e: Event) => {
      setText('')
      setId((e as CustomEvent<string>).detail)
    }
    addEventListener(EVENT, on)
    return () => removeEventListener(EVENT, on)
  }, [])
  const choose = (next?: string) => {
    if (getState().docs[id]) patchDoc(id, { icon: next })
    setId('')
  }
  const typed = firstEmoji(text)
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && setId('')} title="Page icon" about="It shows beside the page’s name everywhere.">
      <div className="icon-grid">
        {EMOJI.map((e) => (
          <button key={e} aria-label={e} aria-pressed={e === icon} onClick={() => choose(e)}>
            {e}
          </button>
        ))}
      </div>
      <form
        className="icon-own"
        onSubmit={(e) => {
          e.preventDefault()
          if (typed) choose(typed)
        }}
      >
        <input aria-label="Any other emoji" placeholder="Or paste any emoji" value={text} onChange={(e) => setText(e.target.value)} />
        {icon && (
          <Button variant="dangerQuiet" size="sm" onClick={() => choose()}>
            Remove
          </Button>
        )}
        <Button type="submit" size="sm" disabled={!typed}>
          Use {typed || 'it'}
        </Button>
      </form>
    </Sheet>
  )
}
