import { Check, CircleAlert, GitMerge, LoaderCircle, Play, Square, X, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Brand } from '@/components/Brand'
import { DrawingIcon } from '@/components/icons'
import { Bring } from '@/components/run/Pull'
import { Button } from '@/components/ui/button'
import { accept, lastRunOf, live, mergeRun, nextStep, openSession, refuse, setLead, startStep, stepName, useLead } from '@/lib/lead'
import { nameSteps, stepsOf } from '@/lib/steps'
import { attempt, useRuns, type Run } from '@/lib/runs'
import { desktop } from '@/lib/desktop'
import { openSide } from '@/lib/work'
import { canUndraw, undraw } from '@/lib/drawing'
import { patchIn, update, useStore, type Message, type Suggestion } from '@/lib/store'

export const RUN_STATE: Record<Run['status'], [LucideIcon, string]> = {
  running: [LoaderCircle, 'Working'],
  asking: [CircleAlert, 'Waiting for you'],
  ready: [Check, 'Ready to merge'],
  stopped: [Square, 'Stopped'],
  failed: [X, 'Couldn’t finish'],
  merged: [GitMerge, 'Merged'],
  discarded: [X, 'Discarded'],
}

/** Offers the step after the last finished one, unless something is already going. */
export function NextStep({ planId }: { planId: string }) {
  // Read again whenever the plan or a session changes.
  useStore((s) => s.docs[planId])
  // Only this plan's own steps hold it up. Other sessions work beside it.
  const busy = useRuns((s) => s.runs.some((r) => live(r) && !r.quick && r.plan === planId))
  const runs = useRuns((s) => s.runs)
  const next = nextStep(planId)
  // One that's been tried is waiting on you, and has its own buttons.
  if (!next || busy || lastRunOf(runs, next.id)) return null
  const start = () => {
    nameSteps(planId)
    const now = nextStep(planId)
    if (now) void startStep(planId, now.id)
  }
  return (
    <Button size="sm" onClick={start} title={next.title}>
      <Play />{' '}
      <span className="next-name">
        Start step {next.n}: {next.title}
      </span>
    </Button>
  )
}

/** Moves on by itself after a merge. You still do the merging. */
export function KeepGoing() {
  const on = useLead((n) => n.keepGoing)
  return (
    <label className="keep-going">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => setLead({ keepGoing: e.target.checked })} />
      Start the next step after each merge
    </label>
  )
}

/** A session reporting back in the chat. It always shows how things are now. */
export function RunCard({ id, last }: { id: string; last: boolean }) {
  const run = useRuns((s) => s.runs.find((r) => r.id === id))
  useStore((s) => (run ? s.docs[run.plan] : undefined))
  const [busy, setBusy] = useState(false)
  if (!run || run.status === 'discarded') return null
  const [Icon, label] = RUN_STATE[run.status]
  const did = run.did?.at(-1) ?? run.stages.write?.note
  const answer = (value: 'continue' | 'enough') => void attempt('That didn’t work', () => desktop!.run('answer', run.id, { value }))
  const look = (
    <Button size="sm" variant="outline" onClick={() => openSession(run)}>
      Open
    </Button>
  )
  return (
    <section className="report" aria-label={stepName(run)}>
      <header>
        <Icon className={run.status === 'running' ? 'is-turning' : undefined} />
        <strong>{stepName(run)}</strong>
        <Brand id={run.jobs.write.provider} size={15} />
      </header>
      <small>
        {run.status === 'ready' && run.pull
          ? run.pull.url
            ? 'Pull request open'
            : 'Pull request ready to read'
          : run.status === 'ready' && !run.clean
            ? 'Finished, but look closely'
            : label}
        {run.files.length > 0 && `, ${run.files.length === 1 ? '1 file' : `${run.files.length} files`} changed`}
      </small>
      {did && run.status !== 'asking' && <p>{did}</p>}
      {run.asking && <p>{run.asking.text}</p>}
      {run.problem && <p>{run.problem}</p>}
      {(run.status === 'ready' || run.status === 'merged') && run.stages.prove?.note && (
        <p className="run-quiet">{run.stages.prove.note}.</p>
      )}
      {run.heads_up && !run.asking && <p className="run-quiet">For later steps: {run.heads_up}</p>}
      <div>
        {run.status === 'asking' && run.asking?.kind === 'question' ? (
          <>
            <Button size="sm" onClick={() => setLead({ to: run.id })}>
              Answer
            </Button>
            <Button size="sm" variant="outline" onClick={() => answer('continue')}>
              You decide
            </Button>
          </>
        ) : null}
        {run.status === 'ready' && run.clean && !run.pull && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void mergeRun(run).finally(() => setBusy(false))
            }}
          >
            <GitMerge /> Merge
          </Button>
        )}
        {run.status === 'merged' ? last && (run.pull?.url && !run.pull.here ? <Bring run={run} /> : <NextStep planId={run.plan} />) : look}
      </div>
    </section>
  )
}

/** What the lead drew. It's already in the drawing, so this is where you look at it or take it back. */
export function Drew({ m }: { m: Message }) {
  const [gone, setGone] = useState(false)
  const back = () => {
    if (!undraw(m.id)) return void toast('You’ve drawn since, so it’s left as it is', { description: 'Undo inside the drawing works too.' })
    setGone(true)
    update((s) => ({ messages: patchIn(s.messages, m.id, { drew: 'Put back how it was' }) }))
  }
  return (
    <div className="report" data-ink="purple">
      <header>
        <DrawingIcon /> <strong>{m.drew}</strong>
      </header>
      <div>
        {m.work && (
          <Button size="sm" variant="outline" onClick={() => openSide(m.work!, 'drawing')}>
            See it
          </Button>
        )}
        {!gone && canUndraw(m.id) && (
          <Button size="sm" variant="ghost" onClick={back}>
            Undo
          </Button>
        )}
      </div>
    </div>
  )
}

const DONE: Record<Suggestion['kind'], string> = { start: 'Started', tell: 'Sent', mobbin: 'Searched', plan: 'Plan updated' }
function Suggested({ m, s }: { m: Message; s: Suggestion }) {
  const [busy, setBusy] = useState(false)
  const step = s.kind === 'start' ? stepsOf(s.plan).find((x) => x.id === s.step) : undefined
  const yes = () => {
    setBusy(true)
    void accept(m, s).finally(() => setBusy(false))
  }
  const [title, go] =
    s.kind === 'start'
      ? [step ? `Start step ${step.n}: ${step.title}` : 'Start a step', 'Start']
      : s.kind === 'mobbin'
        ? [`Search Mobbin for “${s.query}”`, 'Search']
        : s.kind === 'tell'
          ? [`Tell ${s.title}`, 'Send']
          : s.edit === 'add'
            ? [`Add a step: ${s.title}`, 'Add it']
            : s.edit === 'remove'
              ? [`Remove “${s.name}”`, 'Remove it']
              : [s.title === s.name ? `Change “${s.name}”` : `Change “${s.name}” to “${s.title}”`, 'Change it']
  return (
    <div className="report">
      <strong>{title}</strong>
      {s.kind === 'tell' && <p>{s.text}</p>}
      {s.kind === 'plan' && s.why && <p className="run-quiet">{s.why}</p>}
      {s.kind === 'plan' && s.checks.length > 0 && (
        <ul>
          {s.checks.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      )}
      {s.state === 'open' ? (
        <div>
          <Button size="sm" disabled={busy} onClick={yes}>
            {go}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => refuse(m, s)}>
            Not now
          </Button>
        </div>
      ) : (
        <span className="row settled">
          {s.state === 'done' ? <Check /> : <X />} {s.state === 'done' ? DONE[s.kind] : 'Left out'}
        </span>
      )}
    </div>
  )
}
export const Suggestions = ({ m }: { m: Message }) => (
  <>
    {m.suggest!.map((s) => (
      <Suggested key={s.id} m={m} s={s} />
    ))}
  </>
)
