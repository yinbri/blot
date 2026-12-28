import { Columns2, PanelsTopLeft, X, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { BoardIcon, DrawingIcon, PageIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { setChat, useChat } from '@/lib/chat'
import { glide } from '@/lib/motion'
import { update, useStore, type View } from '@/lib/store'
import { besideWork, openSide, workHere, type Side } from '@/lib/work'

export const SIDES: { side: Side; view: View; label: string; Icon: LucideIcon; tone?: string }[] = [
  { side: 'note', view: 'pages', label: 'Note', Icon: PageIcon },
  { side: 'refs', view: 'refs', label: 'Board', Icon: BoardIcon, tone: 'board' },
  { side: 'drawing', view: 'drawing', label: 'Drawing', Icon: DrawingIcon, tone: 'board' },
]

/** The sides of a piece of work: what you wrote, what you collected and what you drew. */
export function WorkTabs({ phone }: { phone: boolean }) {
  const id = useStore((s) => workHere(s)?.id ?? '')
  return id ? <Tabs id={id} phone={phone} /> : null
}

function Tabs({ id, phone }: { id: string; phone: boolean }) {
  const side = useStore((s) => workHere(s)?.side)
  const split = useStore((s) => s.split)
  const pinned = useStore((s) => s.board.filter((b) => b.on?.includes(id)).length)
  const cards = useChat((n) => n.cards)
  /** Left alone, they come and go with the room there is, so look before choosing. */
  const flip = () =>
    setChat({ cards: cards !== 'closed' && document.querySelector<HTMLElement>('.side-cards')?.offsetParent ? 'closed' : 'open' })
  // The board goes beside whatever you're writing, and the note goes beside the board.
  const other: Side = side === 'refs' ? 'note' : 'refs'
  return (
    <div className="work-tabs">
      <nav aria-label="This piece of work">
        {SIDES.map(({ side: s, label }) => (
          <button key={s} aria-current={s === side ? 'page' : undefined} onClick={() => openSide(id, s)}>
            {label} {s === 'refs' && pinned > 0 && <span>{pinned}</span>}
            {s === side && <motion.i layoutId="work-tab" transition={glide} />}
          </button>
        ))}
      </nav>
      {!phone && (
        <div>
          {split ? (
            <Button size="sm" variant="ghost" onClick={() => update({ split: null })}>
              <X /> <span>Close side by side</span>
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => besideWork(id, other)}>
              <Columns2 /> <span>{other === 'refs' ? 'Board beside' : 'Note beside'}</span>
            </Button>
          )}
          <Tip label="At a glance">
            <Button size="icon" variant="ghost" className="size-8" aria-label="Show or hide the cards" onClick={flip}>
              <PanelsTopLeft />
            </Button>
          </Tip>
        </div>
      )}
    </div>
  )
}
