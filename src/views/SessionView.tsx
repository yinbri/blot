import { CircleAlert, GitMerge, Maximize2, Plus, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Brand } from '@/components/Brand'
import { toast } from 'sonner'
import { ChangesDialog, Sheet } from '@/components/run/dialogs'
import { JobMenu } from '@/components/run/menus'
import { PreparePull, Pull } from '@/components/run/Pull'
import { Founds, Stages } from '@/components/run/RunPanel'
import { Shots } from '@/components/run/Shots'
import { SessionComposer } from '@/components/session/SessionComposer'
import { Thread } from '@/components/session/Thread'
import { Status } from '@/components/Status'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { showPane } from '@/lib/panes'
import { attempt, findAgents, useRuns, type Job, type Run } from '@/lib/runs'
import { BEHIND, isLive, openQuick, quickStatus, showQuick } from '@/lib/sessions'
import { update, useStore } from '@/lib/store'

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

/** What the whole session used. The cost is what the tool itself reports, when it reports one. */
/** What it changed, and the only way any of it reaches your code. */
function Changes({ run, onRead }: { run: Run; onRead: () => void }) {
  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [undoing, setUndoing] = useState(false)
  if (!run.files.length) return null
  const added = run.files.reduce((n, f) => n + f.added, 0)
  const removed = run.files.reduce((n, f) => n + f.removed, 0)
  const merge = async () => {
    setBusy(true)
    const done = await attempt('It wasn’t merged', async () => (await desktop!.run('merge', run.id), true))
    if (done) toast(`Merged into ${run.on}`)
    setBusy(false)
  }
  const undo = async () => {
    setBusy(true)
    const done = await attempt('It couldn’t be undone', async () => (await desktop!.run('undo', run.id), true))
    setBusy(false)
    if (done) setUndoing(false)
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
        {run.inplace && !isLive(run) && (run.steps?.length ?? 0) > 0 && run.status !== 'discarded' && (
          <Button size="sm" variant="outline" onClick={() => setUndoing(true)}>
            <Undo2 /> Undo last change
          </Button>
        )}
        {run.status === 'ready' && !run.inplace && !run.pull?.url && (
          <Button size="sm" disabled={busy} onClick={() => void merge()}>
            <GitMerge /> Merge
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onRead}>
          Read the changes
        </Button>
        {run.status === 'ready' && !run.inplace && !run.pull && !preparing && (
          <Button variant="outline" size="sm" onClick={() => setPreparing(true)}>
            <Brand id="github" /> Pull request
          </Button>
        )}
      </div>
      {run.inplace && <p className="qs-card-note">These are already in your folder. Blot hasn’t committed anything.</p>}
      <Sheet
        open={undoing}
        onOpenChange={setUndoing}
        title="Undo its last change?"
        about="The files it changed in its last turn go back to how they were just before that turn, and files it made then are deleted. If you’ve edited one of those same files since, that edit goes too. Every other file is left alone."
      >
        <footer>
          <Button variant="outline" autoFocus onClick={() => setUndoing(false)}>
            Keep it
          </Button>
          <Button disabled={busy} onClick={() => void undo()}>
            Undo
          </Button>
        </footer>
      </Sheet>
      {preparing && run.status === 'ready' && <PreparePull run={run} onDone={() => setPreparing(false)} />}
      {!preparing && run.status === 'ready' && run.pull && <Pull key={run.pull.commit} run={run} onAgain={() => setPreparing(true)} />}
    </section>
  )
}

/** Takes a session away, with its copy of your code and anything it wrote there. Merged work stays as a record. */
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
  const [dialog, setReading] = useState(false)
  /** On a page of its own the changes open in the panel on the right. Beside a note there's no room, so they open over it. */
  const read = () => {
    if (beside) return setReading(true)
    showPane('changes')
    update({ askOpen: true })
  }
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
  // The Details pane lists subagents too. Choosing one there opens it here.
  useEffect(() => {
    const open = (e: Event) => show((e as CustomEvent<string>).detail)
    window.addEventListener('blot:agent', open)
    return () => window.removeEventListener('blot:agent', open)
  }, [])
  return (
    <div className="qs" data-beside={beside || undefined}>
      <div className="qs-scroll">
        <div className="qs-col">
          {/* On a page of its own the tab names it and the sidebar says how it stands. Beside a note it has neither. */}
          {beside && (
            <header className="qs-head">
              <h1>{run.title}</h1>
              <Status status={quickStatus(run)} />
              <PaneTools id={run.id} />
            </header>
          )}
          {/* More than one agent: who has it now, and who is still to come. */}
          {run.kind !== 'small' && <Stages run={run} />}
          <Thread run={run} open={open} onToggle={toggle} />
          <Shots run={run} />
          <Founds run={run} />
          <NeedsYou run={run} onRead={read} />
          {run.problem && !isLive(run) && (
            <p className="qs-problem">
              <CircleAlert /> {run.problem}
            </p>
          )}
          {run.behind && run.status === 'ready' && run.files.length > 0 && <p className="qs-behind">{BEHIND}</p>}
          <Changes run={run} onRead={read} />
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
      {dialog && <ChangesDialog run={run} open onOpenChange={setReading} />}
    </div>
  )
}

/** A session on a page of its own: the one that's open, or the start of a new one. */
export function SessionView({ beside }: { beside?: boolean }) {
  const inplace = useRuns((r) => r.inplace)
  const id = useStore((s) => s.sessionId)
  const run = useRuns((s) => (id ? s.runs.find((r) => r.id === id && r.quick && r.status !== 'discarded') : undefined))
  useEffect(() => void findAgents(), [])
  if (run) return <Open key={run.id} run={run} beside={beside} />
  return (
    <div className="qs qs-fresh" data-beside={beside || undefined}>
      {beside && <PaneTools id="" />}
      <div className="qs-hero">
        <h1>What should change?</h1>
        <p>
          {inplace
            ? 'The agent works in your code folder itself. Undo takes back its last change.'
            : 'The agent works in a copy of your code. Nothing reaches your branch until you merge.'}
        </p>
        <SessionComposer autoFocus />
      </div>
    </div>
  )
}
