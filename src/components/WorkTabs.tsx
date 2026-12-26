import { Check, CircleCheckBig, Columns2, PanelsTopLeft, SquareTerminal, Target, X, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo } from 'react'
import { BoardIcon, DrawingIcon, PageIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { glide } from '@/lib/motion'
import { openSession, setLead, useLead } from '@/lib/lead'
import { useWorkStatus } from '@/lib/status'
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

/** A piece of work goes from a note to a plan, is built a step at a time, and each step is looked over before it's merged. */
const STAGES = ['note', 'plan', 'build', 'review'] as const
type Stage = (typeof STAGES)[number]
const NAME: Record<Stage, string> = { note: 'Note', plan: 'Plan', build: 'Build', review: 'Review' }
const ABOUT: Record<Stage, string> = {
  note: 'What you want, in your own words',
  plan: 'The steps to get there',
  build: 'Agents do the steps, one at a time',
  review: 'Look over what they did, then merge it',
}
/** The side a stage has to itself. Building and reviewing happen in the plan and in sessions. */
const SIDE: Partial<Record<Stage, Side>> = { note: 'note', plan: 'plan' }

/** Where the work has got to, then the sides of it that aren't a stage. */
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
  const status = useWorkStatus(id)
  const steps = status?.steps ?? { done: 0, all: 0 }
  const waiting = status?.waiting ?? []
  const written = /\S/.test(docs[id].title + docs[id].html.replace(/<[^>]*>/g, ''))
  /** The stage the work has reached. Everything before it is done. */
  const at = !written ? 0 : !steps.all ? 1 : steps.done < steps.all ? 2 : 3
  const note: Record<Stage, string> = {
    note: '',
    plan: steps.all ? `${steps.all} ${steps.all === 1 ? 'step' : 'steps'}` : '',
    build: steps.all ? `${steps.done} of ${steps.all}` : '',
    review: waiting.length ? `${waiting.length} waiting` : '',
  }
  const go: Record<Stage, () => void> = {
    note: () => openSide(id, 'note'),
    plan: () => openSide(id, 'plan'),
    // Building happens in the plan, at the first step that isn't done.
    build: () => {
      openSide(id, 'plan')
      setTimeout(() => {
        const next = document.querySelector('.prose [data-step="step"]:has(li[data-checked="false"])')
        next?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      }, 200)
    },
    // The session that has stopped for you, or all of them when none has.
    review: () => (waiting[0] ? openSession(waiting[0]) : (setLead({ open: null }), openSide(id, 'sessions'))),
  }
  return (
    <div className="work-tabs">
      <nav className="stages" aria-label="How far this piece of work has got">
        {STAGES.map((stage, i) => {
          const state = i < at ? 'done' : i === at || (stage === 'review' && waiting.length > 0) ? 'on' : 'todo'
          const opens = SIDE[stage]
          return (
            <button
              key={stage}
              data-stage={state}
              aria-current={opens && opens === side ? 'page' : undefined}
              title={ABOUT[stage]}
              onClick={go[stage]}
            >
              <b>{state === 'done' ? <Check /> : i + 1}</b>
              {NAME[stage]} {note[stage] && <span>{note[stage]}</span>}
              {opens && opens === side && <motion.i layoutId="work-tab" transition={glide} />}
            </button>
          )
        })}
      </nav>
      <nav aria-label="This piece of work">
        {SIDES.filter(({ side: s }) => s !== 'note' && s !== 'plan').map(({ side: s, label }) => (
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
              <CircleCheckBig /> <span>Mark as finished</span>
            </Button>
          )}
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
