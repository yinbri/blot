import { ArrowLeft, ArrowUp, ChevronRight, SquareTerminal, Target } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Brand } from '@/components/Brand'
import { KeepGoing, NextStep, RUN_STATE } from '@/components/run/ChatRun'
import { PickMenu } from '@/components/run/menus'
import { RunPanel } from '@/components/run/RunPanel'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { canTell, giveFeedback, live, openSetup, planOf, setLead, stepName, useLead } from '@/lib/lead'
import { modelName, useRuns, type Run } from '@/lib/runs'
import { openDoc, useStore } from '@/lib/store'
import { plansOf } from '@/lib/tree'
import { ago } from '@/lib/utils'
import { openSide } from '@/lib/work'

/** Opens the plan on the step a session belongs to. */
function openStep(run: Run) {
  openDoc(run.plan)
  setTimeout(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .querySelector(`[data-step-id="${CSS.escape(run.step)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }, 200)
}

export const FEEDBACK = [
  { id: 'session', name: 'Send to session' },
  { id: 'note', name: 'Keep in a note' },
]
export const FeedbackMenu = () => {
  const to = useLead((n) => n.feedbackTo)
  return (
    <PickMenu label="What you write" value={to} options={FEEDBACK} onChange={(id) => setLead({ feedbackTo: id as 'session' | 'note' })} />
  )
}

/** One session, with everything said in it. You can write to it whether it's working or done. */
function Session({ run }: { run: Run }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const agents = useRuns((s) => s.agents)
  const to = useLead((n) => n.feedbackTo)
  const talk = run.talk ?? []
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => void end.current?.scrollIntoView({ block: 'nearest' }), [talk.length])
  const asked = run.asking?.kind === 'question'
  const send = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    if (await giveFeedback(run, text.trim())) setText('')
    setBusy(false)
  }
  return (
    <div className="session">
      <div className="scroll">
        <div className="page">
          <header className="session-head">
            <Button variant="ghost" size="sm" onClick={() => setLead({ open: null })}>
              <ArrowLeft /> All sessions
            </Button>
            <Button variant="ghost" size="sm" onClick={() => openStep(run)}>
              <Target /> Show in plan
            </Button>
          </header>
          <h2>{stepName(run)}</h2>
          <div className="step-run">
            <RunPanel run={run} alone onAgain={() => openSetup(run.plan, run.step)} />
          </div>
          {talk.length > 0 && (
            <ol className="talk" aria-live="polite">
              {talk.map((t, i) => (
                <li key={i} className="msg" data-from={t.from}>
                  <p>{t.text}</p>
                </li>
              ))}
              {run.status === 'running' && <li className="msg shimmer">Working</li>}
            </ol>
          )}
          <div ref={end} />
        </div>
      </div>
      {run.status === 'merged' && (
        <div className="session-next">
          <KeepGoing />
          {(!run.pull?.url || run.pull.here) && <NextStep planId={run.plan} />}
        </div>
      )}
      {canTell(run) && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <textarea
            rows={2}
            aria-label="Message this session"
            value={text}
            placeholder={
              asked
                ? 'Answer its question'
                : to === 'note'
                  ? 'Feedback to keep in a note'
                  : live(run)
                    ? 'Say something. It reads this at its next turn'
                    : `Ask ${modelName(agents, run.jobs.write)} for a change, or why it did something`
            }
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              void send()
            }}
          />
          <div className="composer-foot">
            {!asked && <FeedbackMenu />}
            <button type="submit" className="send press" aria-label="Send" disabled={!text.trim() || busy}>
              <ArrowUp />
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

/** Every step an agent has worked on for one piece of work, newest first. */
export function SessionsView() {
  const id = useStore((s) => s.workId)
  const docs = useStore((s) => s.docs)
  const all = useRuns((s) => s.runs)
  const agents = useRuns((s) => s.agents)
  const open = useLead((n) => n.open)
  const runs = useMemo(() => {
    const plans = plansOf(docs, id).map((p) => p.id)
    return all.filter((r) => r.status !== 'discarded' && plans.includes(r.plan)).sort((a, b) => b.started - a.started)
  }, [all, docs, id])
  const plan = planOf(id)
  const chosen = runs.find((r) => r.id === open)
  if (chosen) return <Session key={chosen.id} run={chosen} />
  if (!runs.length)
    return (
      <div className="scroll">
        <div className="empty">
          <SquareTerminal size={40} strokeWidth={1.5} />
          <h2>No sessions yet</h2>
          <p>
            {desktop
              ? 'Each step of the plan gets a session of its own, and it shows up here.'
              : 'Agents run in the desktop app. You can still write the plan here.'}
          </p>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" onClick={() => openSide(id, 'plan')}>
              Go to the plan
            </Button>
            {desktop && plan && <NextStep planId={plan.id} />}
          </div>
        </div>
      </div>
    )
  return (
    <div className="scroll">
      <div className="page">
        <div className="sessions-top">
          <KeepGoing />
          {plan && <NextStep planId={plan.id} />}
        </div>
        <ul className="sessions">
          {runs.map((r) => {
            const [Icon, label] = RUN_STATE[r.status]
            const note = r.asking?.text ?? r.problem ?? r.did?.at(-1) ?? r.stages.write?.note
            return (
              <li key={r.id}>
                <button onClick={() => setLead({ open: r.id })}>
                  <Icon className={r.status === 'running' ? 'is-turning' : undefined} />
                  <span>
                    <strong>{stepName(r)}</strong>
                    {note && <span>{note}</span>}
                    <small>
                      {label}, <Brand id={r.jobs.write.provider} size={13} /> {modelName(agents, r.jobs.write)}, {ago(r.started)}
                      {r.files.length > 0 && `, ${r.files.length === 1 ? '1 file' : `${r.files.length} files`} changed`}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
