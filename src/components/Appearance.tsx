import { useEffect, useState } from 'react'
import { Sheet } from '@/components/run/dialogs'
import { FONTS, LOOKS, SIZES, WIDTHS, type Notes } from '@/lib/notes'
import { update, useStore } from '@/lib/store'

const EVENT = 'open-appearance'
export const openAppearance = () => dispatchEvent(new Event(EVENT))

function Choice<T extends string>({
  label,
  name,
  list,
  value,
  onPick,
}: {
  label: string
  name: string
  list: readonly { id: T; name: string }[]
  value: T
  onPick: (id: T) => void
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {list.map((x) => (
          <label key={x.id} data-font={name === 'font' ? x.id : undefined}>
            <input type="radio" name={name} checked={x.id === value} onChange={() => onPick(x.id)} />
            {x.name}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Every change shows at once, in the samples and on the page behind. */
export function Appearance({ onTheme }: { onTheme: () => void }) {
  const [open, setOpen] = useState(false)
  const notes = useStore((s) => s.notes)
  const theme = useStore((s) => s.theme)
  useEffect(() => {
    const on = () => setOpen(true)
    addEventListener(EVENT, on)
    return () => removeEventListener(EVENT, on)
  }, [])
  const set = (patch: Partial<Notes>) => update((s) => ({ notes: { ...s.notes, ...patch } }))
  return (
    <Sheet open={open} onOpenChange={setOpen} title="Appearance" about="How your journal, pages and plans look." wide>
      <div className="appearance">
        <Choice
          label="Theme"
          name="theme"
          list={[
            { id: 'light', name: 'Light' },
            { id: 'dark', name: 'Dark' },
          ]}
          value={theme}
          onPick={(id) => id !== theme && onTheme()}
        />
        <fieldset className="look-list">
          <legend>Look</legend>
          <div>
            {LOOKS.map((l) => (
              <label key={l.id}>
                <input
                  type="radio"
                  name="look"
                  aria-label={`${l.name}. ${l.about}`}
                  checked={notes.look === l.id}
                  onChange={() => set({ look: l.id })}
                />
                <span className="sample written" data-look={l.id} data-font={notes.font} aria-hidden>
                  <strong className="note-title">Trip ideas</strong>
                  <span className="aside">Today</span>
                  <span className="prose">
                    <h2>Where to go</h2>
                    <p>
                      Somewhere <strong>warm</strong>, near <a>the coast</a>.
                    </p>
                    <ul>
                      <li>
                        <p>Book the train</p>
                      </li>
                    </ul>
                  </span>
                </span>
                <b>{l.name}</b>
                <small>{l.about}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <Choice label="Font" name="font" list={FONTS} value={notes.font} onPick={(font) => set({ font })} />
        <Choice label="Text size" name="size" list={SIZES} value={notes.size} onPick={(size) => set({ size })} />
        <Choice label="Page width" name="width" list={WIDTHS} value={notes.width} onPick={(width) => set({ width })} />
      </div>
    </Sheet>
  )
}
