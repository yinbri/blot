import { CircleCheckBig, Columns2, PanelsTopLeft, SquareTerminal, Target, X, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo } from 'react'
import { BoardIcon, DrawingIcon, PageIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { glide } from '@/lib/motion'
import { setLead, useLead } from '@/lib/lead'
import { progressOf } from '@/lib/plan'
import { useRuns } from '@/lib/runs'
import { update, useStore, type View } from '@/lib/store'
import { plansOf } from '@/lib/tree'
import { besideWork, finishWork, openSide, workHere, type Side } from '@/lib/work'

export const SIDES: { side: Side; view: View; label: string; Icon: LucideIcon; tone?: string }[] = [
  { side: 'note', view: 'pages', label: 'Note', Icon: PageIcon },
  { side: 'refs', view: 'refs', label: 'Board', Icon: BoardIcon, tone: 'board' },
  { side: 'drawing', view: 'drawing', label: 'Drawing', Icon: DrawingIcon, tone: 'board' },
  { side: 'plan', view: 'plans', label: 'Plan', Icon: Target, tone: 'plan' },
  { side: 'sessions', view: 'sessions', label: 'Sessions', Icon: SquareTerminal },
]

/** The sides of the piece of work that's open. */
export function WorkTabs({ phone }: { phone: boolean }) {
  const id = useStore((s) => workHere(s)?.id ?? '')
  return id ? <Tabs id={id} phone={phone} /> : null
}

function Tabs({ id, phone }: { id: string; phone: boolean }) {
  const side = useStore((s) => workHere(s)?.side)
  const split = useStore((s) => s.split)
  const docs = useStore((s) => s.docs)
  const pinned = useStore((s) => s.board.filter((b) => b.on?.includes(id)).length)
  const plans = useMemo(() => plansOf(docs, id), [docs, id])
  const sum = plans.map(progressOf).reduce((a, p) => ({ done: a.done + p.done, all: a.all + p.all }), { done: 0, all: 0 })
  const runs = useRuns((s) => s.runs.filter((r) => r.status !== 'discarded' && plans.some((p) => p.id === r.plan)).length)
  const count: Record<Side, string> = {
    note: '',
    refs: pinned ? String(pinned) : '',
    drawing: '',
    plan: sum.all ? `${sum.done} of ${sum.all}` : '',
    sessions: runs ? String(runs) : '',
  }
  const all = sum.all > 0 && sum.done === sum.all && !docs[id].finished
  const cards = useLead((n) => n.cards)
  /** Left alone, they come and go with the room there is, so look before choosing. */
  const flip = () =>
    setLead({ cards: cards !== 'closed' && document.querySelector<HTMLElement>('.side-cards')?.offsetParent ? 'closed' : 'open' })
  // The board goes beside whatever you're writing, and the note goes beside the board.
  const other: Side = side === 'refs' ? 'note' : 'refs'
  return (
    <div className="work-tabs">
      <nav aria-label="This piece of work">
        {SIDES.map(({ side: s, label }) => (
          <button
            key={s}
            aria-current={s === side ? 'page' : undefined}
            onClick={() => {
              // Pressed again, it goes back to the whole list.
              if (s === 'sessions' && side === s) setLead({ open: null })
              openSide(id, s)
            }}
          >
            {label} {count[s] && <span>{count[s]}</span>}
            {s === side && <motion.i layoutId="work-tab" transition={glide} />}
          </button>
        ))}
      </nav>
      {!phone && (
        <div>
          {all && (
            <Button size="sm" variant="outline" onClick={() => finishWork(id, true)}>
              <CircleCheckBig /> Mark as finished
            </Button>
          )}
          {split ? (
            <Button size="sm" variant="ghost" onClick={() => update({ split: null })}>
              <X /> Close side by side
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => besideWork(id, other)}>
              <Columns2 /> {other === 'refs' ? 'Board beside' : 'Note beside'}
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
