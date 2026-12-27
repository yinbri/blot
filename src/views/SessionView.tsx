import { Bot, Check, CircleAlert, GitMerge, LoaderCircle, Maximize2, Plus, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Brand } from '@/components/Brand'
import { toast } from 'sonner'
import { ChangesDialog } from '@/components/run/dialogs'
import { JobMenu } from '@/components/run/menus'
import { PreparePull, Pull } from '@/components/run/Pull'
import { Founds, Stages } from '@/components/run/RunPanel'
import { Shots } from '@/components/run/Shots'
import { SessionComposer } from '@/components/session/SessionComposer'
import { Thread } from '@/components/session/Thread'
import { Status } from '@/components/Status'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { attempt, findAgents, modelName, useRuns, type Job, type Role, type Run, type StageName } from '@/lib/runs'
import { isLive, openQuick, quickStatus, showQuick, tokens, usedBy } from '@/lib/sessions'
import { getState, update, useStore } from '@/lib/store'

/** It has stopped for you: a change to look at, a choice to make, or an agent that fell over. A question is answered in the box below. */
function NeedsYou({ run, onRead }: { run: Run; onRead: () => void }) {
  const asking = run.asking
  if (!asking || asking.kind === 'question') return null
  const answer = (value: 'continue' | 'enough' | 'stop', job?: Job) =>
    void attempt('That didn’t work', () => desktop!.run('answer', run.id, { value, ...(job && { job }) }))
  // What each choice does, in its own words. The first is the way forward.
  const choices: Record<Exclude<NonNullable<Run['asking']>['kind'], 'question'>, [yes: string, no?: string]> = {
    retry: ['Try again'],
    look: ['Looks good, carry on'],
    rounds: ['Try one more round', 'Leave them'],
    baseline: ['Carry on anyway'],
    command: ['Run it', 'Skip it'],
  }
  const [yes, no] = choices[asking.kind]
  const role = asking.role ?? 'write'
  return (
    <section className="qs-card qs-ask" role="group" aria-label="Waiting for you">
      <p>
        <CircleAlert /> {asking.text}
      </p>
      {asking.output && <pre>{asking.output}</pre>}
      <div className="qs-card-foot">
        <Button size="sm" onClick={() => answer('continue')}>
          {yes}
        </Button>
        {no && (
          <Button variant="outline" size="sm" onClick={() => answer('enough')}>
            {no}
          </Button>
        )}
        {asking.kind === 'look' && (
          <Button variant="outline" size="sm" onClick={onRead}>
            Read the changes
          </Button>
        )}
        {asking.kind === 'retry' && (
          <JobMenu label="Try it with" align="start" job={run.jobs[role] ?? run.jobs.write} onChange={(job) => answer('continue', job)} />
        )}
        <Button variant="ghost" size="sm" className="qs-end" onClick={() => answer('stop')}>
          Stop
        </Button>
      </div>
    </section>
  )
}

const ROLES: [Role, string, StageName][] = [
  ['write', 'Writer', 'write'],
  ['tests', 'Tester', 'tests'],
  ['review', 'Reviewer', 'review'],
]
const MARK = { working: LoaderCircle, done: Check, failed: X, stopped: X } as const
/** Who is on the job: each agent, how far it is, what it used, and the subagents it started. */
function Agents({ run, onOpen }: { run: Run; onOpen: (id: string) => void }) {
  const known = useRuns((s) => s.agents)
  const live = isLive(run)
  const roles = ROLES.filter(([role]) =>
    role === 'write' ? true : run.kind !== 'small' && (role !== 'tests' || (run.check && run.jobs.tests)),
  )
  const subs = run.agents ?? []
  if (run.kind === 'small' && !subs.length) return null
  return (
    <aside className="qs-side" aria-label="Agents">
      <h2>Agents</h2>
      <ul>
        {roles.map(([role, name, stage]) => {
          const job = run.jobs[role] ?? run.jobs.write
          const state = run.stages[stage]?.state
          const used = run.usage?.[role]
          return (
            <li key={role} data-state={state === 'working' && live ? 'working' : state}>
              <p className="qs-side-who">
                <Brand id={job.provider} size={14} />
                <b>{name}</b>
                <span>{modelName(known, job)}</span>
              </p>
              <p className="qs-side-how">
                {state === 'working' && live
                  ? 'Working'
                  : state === 'done'
                    ? 'Done'
                    : state === 'failed'
                      ? 'Couldn’t finish'
                      : state
                        ? 'Stopped'
                        : 'Waiting'}
                {used && ` · ${tokens(used.in + used.out)} tokens`}
              </p>
              {subs.some((a) => a.role === role) && (
                <ul className="qs-side-subs">
                  {subs
                    .filter((a) => a.role === role)
                    .map((a) => {
                      const status = a.status === 'working' && !live ? 'stopped' : a.status
                      const Mark = MARK[status]
                      return (
                        <li key={a.id}>
                          <button data-status={status} title={a.prompt?.slice(0, 400)} onClick={() => onOpen(a.id)}>
                            <Bot /> <span>{a.title ?? 'Subagent'}</span> <Mark aria-label={status} />
                          </button>
                        </li>
                      )
                    })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

/** What the whole session used. The cost is what the tool itself reports, when it reports one. */
function Used({ run }: { run: Run }) {
  const used = usedBy(run)
  if (!used) return null
  return (
    <p className="qs-used" title={`${tokens(used.in)} read, ${tokens(used.cached)} read again from its cache, ${tokens(used.out)} written`}>
      Used {tokens(used.in + used.out)} tokens
      {used.cost > 0 && ` · $${used.cost.toFixed(2)} at list prices`}
    </p>
  )
}

/** What it changed, and the only way any of it reaches your code. */
function Changes({ run, onRead }: { run: Run; onRead: () => void }) {
  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState(false)
  if (!run.files.length) return null
  const added = run.files.reduce((n, f) => n + f.added, 0)
  const removed = run.files.reduce((n, f) => n + f.removed, 0)
  const merge = async () => {
    setBusy(true)
    const done = await attempt('It wasn’t merged', async () => (await desktop!.run('merge', run.id), true))
    if (done) toast(`Merged into ${run.on}`)
    setBusy(false)
  }
  return (
    <section className="qs-card" aria-label="Changes">
      <p className="qs-card-head">
        <b>{run.files.length === 1 ? '1 file changed' : `${run.files.length} files changed`}</b>
        <span className="qs-count">
          <ins>+{added}</ins> <del>−{removed}</del>
        </span>
        {run.status === 'merged' && (
          <span className="qs-merged">
            <GitMerge /> Merged into {run.on}
          </span>
        )}
      </p>
      <ul className="qs-files">
        {run.files.slice(0, 12).map((f) => (
          <li key={f.path}>
            <code title={f.path}>{f.path}</code>
            <span className="qs-count">
              <ins>+{f.added}</ins> <del>−{f.removed}</del>
            </span>
          </li>
        ))}
        {run.files.length > 12 && <li className="qs-more">and {run.files.length - 12} more</li>}
      </ul>
      <div className="qs-card-foot">
        {run.status === 'ready' && !run.pull?.url && (
          <Button size="sm" disabled={busy} onClick={() => void merge()}>
            <GitMerge /> Merge
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onRead}>
          Read the changes
        </Button>
        {run.status === 'ready' && !run.pull && !preparing && (
          <Button variant="outline" size="sm" onClick={() => setPreparing(true)}>
            <Brand id="github" /> Pull request
          </Button>
        )}
      </div>
      {preparing && run.status === 'ready' && <PreparePull run={run} onDone={() => setPreparing(false)} />}
      {!preparing && run.status === 'ready' && run.pull && <Pull key={run.pull.commit} run={run} onAgain={() => setPreparing(true)} />}
    </section>
  )
}

/** Takes a session away, with its copy of your code and anything it wrote there. Merged work stays as a record. */
function Remove({ run }: { run: Run }) {
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  if (isLive(run) || run.status === 'merged') return null
  const remove = async () => {
    setBusy(true)
    const done = await attempt('It wasn’t removed', async () => (await desktop!.run('discard', run.id), true))
    setBusy(false)
    // Back to a new one, unless you've gone somewhere else meanwhile.
    if (done && getState().sessionId === run.id) showQuick()
  }
  if (!sure)
    return (
      <Button variant="ghost" size="sm" className="qs-end" disabled={!desktop} onClick={() => setSure(true)}>
        <Trash2 /> Remove
      </Button>
    )
  return (
    <div className="qs-sure" role="alertdialog" aria-label="Remove this session">
      <span>
        {run.files.length
          ? 'Discard what it wrote and remove the session? This can’t be undone. Your own code stays as it is.'
          : 'Remove this session? This can’t be undone.'}
      </span>
      <Button variant="outline" size="sm" autoFocus onClick={() => setSure(false)}>
        Keep it
      </Button>
      <Button size="sm" disabled={busy} onClick={() => void remove()}>
        Remove
      </Button>
    </div>
  )
}

/** Beside a page, a session can take the whole page or go away again. */
function PaneTools({ id }: { id: string }) {
  return (
    <span className="qs-pane-tools">
      <Button variant="ghost" size="icon" aria-label="Open as a full page" title="Open as a full page" onClick={() => openQuick(id)}>
        <Maximize2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Close the session pane" title="Close" onClick={() => update({ split: null })}>
        <X />
      </Button>
    </span>
  )
}

function Open({ run, beside }: { run: Run; beside?: boolean }) {
  const [reading, setReading] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const marks = `${run.talk?.length} ${run.log?.length} ${run.status} ${run.files.length}`
  useEffect(() => void end.current?.scrollIntoView({ block: 'end' }), [marks])
  // Which subagents are showing what they did.
  const [open, setOpen] = useState(() => new Set<string>())
  const toggle = useCallback((id: string) => setOpen((was) => new Set(was.has(id) ? [...was].filter((x) => x !== id) : [...was, id])), [])
  const show = (id: string) => {
    setOpen((was) => new Set([...was, id]))
    requestAnimationFrame(() => document.getElementById(`agent-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }
  return (
    <div className="qs" data-beside={beside || undefined}>
      <div className="qs-scroll">
        <Agents run={run} onOpen={show} />
        <div className="qs-col">
          <header className="qs-head">
            <h1>{run.title}</h1>
            <Status status={quickStatus(run)} />
            <Remove run={run} />
            {beside && <PaneTools id={run.id} />}
          </header>
          {/* More than one agent: who has it now, and who is still to come. */}
          <Used run={run} />
          {run.kind !== 'small' && <Stages run={run} />}
          <Thread run={run} open={open} onToggle={toggle} />
          <Shots run={run} />
          <Founds run={run} />
          <NeedsYou run={run} onRead={() => setReading(true)} />
          {run.problem && !isLive(run) && (
            <p className="qs-problem">
              <CircleAlert /> {run.problem}
            </p>
          )}
          <Changes run={run} onRead={() => setReading(true)} />
          <div ref={end} className="qs-end-mark" />
        </div>
      </div>
      <div className="qs-dock">
        {run.status === 'merged' ? (
          <p className="qs-over">
            This session is merged and closed.
            <Button variant="outline" size="sm" onClick={() => showQuick()}>
              <Plus /> New session
            </Button>
          </p>
        ) : (
          <SessionComposer run={run} autoFocus />
        )}
      </div>
      {reading && <ChangesDialog run={run} open onOpenChange={setReading} />}
    </div>
  )
}

/** A session on a page of its own: the one that's open, or the start of a new one. */
export function SessionView({ beside }: { beside?: boolean }) {
  const id = useStore((s) => s.sessionId)
  const run = useRuns((s) => (id ? s.runs.find((r) => r.id === id && r.quick && r.status !== 'discarded') : undefined))
  useEffect(() => void findAgents(), [])
  if (run) return <Open key={run.id} run={run} beside={beside} />
  return (
    <div className="qs qs-fresh" data-beside={beside || undefined}>
      {beside && <PaneTools id="" />}
      <div className="qs-hero">
        <h1>What should change?</h1>
        <p>Agents work on it in a copy of your code. Nothing reaches your branch until you merge.</p>
        <SessionComposer autoFocus />
      </div>
    </div>
  )
}
