import {
  Bug,
  BugOff,
  Check,
  ChevronDown,
  CircleDashed,
  CodeXml,
  Ellipsis,
  FileDiff,
  GitMerge,
  LoaderCircle,
  MessagesSquare,
  Minus,
  RotateCcw,
  ScrollText,
  Square,
  SquareTerminal,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { BEHIND, entryWords, handedNote } from '@/lib/sessions'
import { Brand, hasBrand } from '@/components/Brand'
import { FolderIcon } from '@/components/icons'
import { jobLook } from '@/components/run/jobs'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ChangesDialog, RulesDialog } from '@/components/run/dialogs'
import { JobMenu } from '@/components/run/menus'
import { Bring, PreparePull, Pull } from '@/components/run/Pull'
import { Shots } from '@/components/run/Shots'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { desktop } from '@/lib/desktop'
import { mergeRun, openSession, othersOf } from '@/lib/lead'
import { attempt, findAgents, modelName, useRuns, type Finding, type Role, type Run, type StageName } from '@/lib/runs'

const STATE = {
  waiting: [CircleDashed, 'Waiting'],
  working: [LoaderCircle, 'Working'],
  done: [Check, 'Done'],
  failed: [X, 'Problem found'],
  skipped: [Minus, 'Skipped'],
  stopped: [Square, 'Stopped'],
} as const

/** Fills with its job's colour as it goes, so a finished step reads from left to right. */
function Stage({
  name,
  who,
  by,
  run,
  stage,
}: {
  name: string
  who: string
  /** Whose model it is. */ by?: string
  run: Run
  stage: StageName
}) {
  const now = run.stages[stage]
  const state = now?.state ?? 'waiting'
  const [Icon, label] = STATE[state]
  const job = jobLook(stage, run.kind)
  return (
    <li className="stage" data-state={state} data-job={stage} data-ink={job.ink} title={now?.note || job.does}>
      <span className="ink" aria-hidden="true">
        <svg viewBox="0 0 200 10" preserveAspectRatio="none">
          <path d="M0 5 Q 12.5 0 25 5 T 50 5 T 75 5 T 100 5 T 125 5 T 150 5 T 175 5 T 200 5 V 10 H 0 Z" />
        </svg>
      </span>
      <span className="stage-text">
        <b>
          <span className="job-mark">
            <job.Icon />
          </span>{' '}
          {name}
        </b>
        <span className="stage-who">
          {by && <Brand id={by} size={13} />} <span>{who}</span>
        </span>
        <span className="stage-state">
          <Icon /> {label}
        </span>
      </span>
    </li>
  )
}

/** Each job as a box that fills as it's done, in the order they happen. Only the jobs this run really has. */
export function Stages({ run }: { run: Run }) {
  const agents = useRuns((s) => s.agents)
  const maker = (role: Role) => ({
    who: modelName(agents, run.jobs[role] ?? run.jobs.write),
    by: (run.jobs[role] ?? run.jobs.write).provider,
  })
  // A session with no plan has no test written first.
  const first = run.kind !== 'small' && run.check && !run.quick
  return (
    <ol className="stages">
      {first && (
        <Stage
          name={run.kind === 'bug' ? 'Show the bug' : 'Write a test'}
          {...maker(run.jobs.tests ? 'tests' : 'write')}
          run={run}
          stage="reproduce"
        />
      )}
      <Stage name="Write" {...maker('write')} run={run} stage="write" />
      {run.kind !== 'small' && run.check && run.jobs.tests && <Stage name="Unit tests" {...maker('tests')} run={run} stage="tests" />}
      {run.kind !== 'small' && <Stage name="Review" {...maker('review')} run={run} stage="review" />}
      {run.kind !== 'small' && run.risky && <Stage name="Final check" {...maker('final')} run={run} stage="final" />}
      {(run.check || !run.quick) && <Stage name="Prove" who="Blot" run={run} stage="prove" />}
      {run.stages.pull && <Stage name="Pull request" {...maker('pull')} run={run} stage="pull" />}
    </ol>
  )
}

const FOUND = { open: [Bug, 'Still there'], fixed: [Check, 'Fixed'], aside: [Minus, 'Set aside'], unproven: [BugOff, 'No proof'] } as const
function Found({ f, who, by }: { f: Finding; who: string; by: string }) {
  const [Icon, label] = FOUND[f.state]
  return (
    <details className="found" data-state={f.state}>
      <summary>
        <Icon /> <span>{f.title}</span> <small>{label}</small> <ChevronDown />
      </summary>
      <div>
        {f.why && <p>The writer’s reason: {f.why}</p>}
        <pre>
          $ {f.command}
          {'\n'}
          {f.output || '(printed nothing)'}
        </pre>
        <p>
          Should print: {f.expected}. Found by <Brand id={by} size={13} /> {who} in round {f.round}.
        </p>
      </div>
    </details>
  )
}

/** What the reviewers found, and what became of each. */
export function Founds({ run }: { run: Run }) {
  const agents = useRuns((s) => s.agents)
  if (!run.findings.length) return null
  const maker = (role: Role) => ({
    who: modelName(agents, run.jobs[role] ?? run.jobs.write),
    by: (run.jobs[role] ?? run.jobs.write).provider,
  })
  const real = run.findings.filter((f) => f.state !== 'unproven')
  const unproven = run.findings.filter((f) => f.state === 'unproven')
  return (
    <div className="founds">
      {real.map((f) => (
        <Found key={f.id} f={f} {...maker(f.by)} />
      ))}
      {unproven.length > 0 && (
        <details className="found found-none">
          <summary>
            <BugOff /> <span>{unproven.length} ignored, no proof</span> <ChevronDown />
          </summary>
          {unproven.map((f) => (
            <Found key={f.id} f={f} {...maker(f.by)} />
          ))}
        </details>
      )}
    </div>
  )
}

export const OpenerIcon = ({ id }: { id: string }) =>
  id === 'files' ? <FolderIcon /> : id === 'terminal' ? <SquareTerminal /> : hasBrand(id) ? <Brand id={id} /> : <CodeXml />

/** How a step is going, what was found, and what to do with it. */
export function RunPanel({
  run,
  onAgain,
  alone,
}: {
  run: Run
  onAgain: () => void
  /** On its own page, with the conversation below. */ alone?: boolean
}) {
  const agents = useRuns((s) => s.agents)
  const openers = useRuns((s) => s.openers)
  const [changes, setChanges] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [rules, setRules] = useState(false)
  const [rule, setRule] = useState<string | null>(run.rule || null)
  const [seenRule, setSeenRule] = useState(run.rule)
  if (run.rule !== seenRule) {
    setSeenRule(run.rule)
    setRule(run.rule)
  }
  const who = (role: Role) => modelName(agents, run.jobs[role] ?? run.jobs.write)
  const by = (role: Role) => (run.jobs[role] ?? run.jobs.write).provider
  const [preparing, setPreparing] = useState(false)
  const behind = !!run.behind && run.status === 'ready'
  const answer = (value: 'continue' | 'enough' | 'stop') =>
    void attempt('That didn’t work', () => desktop!.run('answer', run.id, { value }))
  const act = async (title: string, work: () => Promise<unknown>) => {
    setBusy(true)
    const done = await attempt(title, async () => (await work(), true))
    setBusy(false)
    return done
  }
  /** Keeping one attempt removes the others, so that's asked about first. */
  const others = useRuns((s) => othersOf(s.runs, run))
  const [keeping, setKeeping] = useState(false)
  const merge = async () => {
    if (others && !keeping) return setKeeping(true)
    setBusy(true)
    await mergeRun(run, true)
    setBusy(false)
    setKeeping(false)
  }
  const added = run.files.reduce((n, f) => n + f.added, 0)
  const removed = run.files.reduce((n, f) => n + f.removed, 0)
  const drafting = run.status === 'running' && run.stages.pull?.state === 'working'
  const live = run.status === 'running' || run.status === 'asking'
  /** The writer's own program, when it's one that can pick a conversation up again. */
  const own = !live && (run.jobs.write.provider === 'claude' || run.jobs.write.provider === 'codex') ? run.jobs.write.provider : null
  const see = run.files.length > 0 && (
    <Button variant="outline" size="sm" onClick={() => setChanges(true)}>
      <FileDiff /> See changes
    </Button>
  )

  if (run.status === 'merged')
    return (
      <section className="run run-merged" aria-label="How this step went">
        <GitMerge /> <span>{run.pull?.url ? 'Merged on GitHub' : `Merged into ${run.on}`}</span>
        <Bring run={run} />
        <Button variant="ghost" size="sm" onClick={onAgain}>
          Start again
        </Button>
      </section>
    )

  const asking = run.asking
  const buttons: Record<NonNullable<Run['asking']>['kind'], ReactNode> = {
    retry: (
      <>
        {asking?.role && (
          <JobMenu
            label="Who does it"
            job={run.jobs[asking.role] ?? run.jobs.write}
            onChange={(job) => void attempt('That didn’t work', () => desktop!.run('answer', run.id, { value: 'continue', job }))}
          />
        )}
        <Button size="sm" onClick={() => answer('continue')}>
          Try again
        </Button>
      </>
    ),
    look: (
      <Button size="sm" onClick={() => answer('continue')}>
        Looks good, carry on
      </Button>
    ),
    rounds: (
      <>
        <Button variant="outline" size="sm" onClick={() => answer('enough')}>
          Leave them
        </Button>
        <Button size="sm" onClick={() => answer('continue')}>
          Try one more round
        </Button>
      </>
    ),
    baseline: (
      <Button size="sm" onClick={() => answer('continue')}>
        Carry on anyway
      </Button>
    ),
    question: (
      <>
        <Button variant="outline" size="sm" onClick={() => answer('continue')}>
          You decide
        </Button>
        <Button
          size="sm"
          onClick={() => (alone ? document.querySelector<HTMLTextAreaElement>('.session textarea')?.focus() : openSession(run))}
        >
          Answer
        </Button>
      </>
    ),
    command: (
      <>
        <Button variant="outline" size="sm" onClick={() => answer('enough')}>
          Skip it
        </Button>
        <Button size="sm" onClick={() => answer('continue')}>
          Run it
        </Button>
      </>
    ),
  }

  return (
    <section className="run" aria-label="How this step is going">
      <div className="run-head">
        <strong aria-live="polite">
          {drafting
            ? 'Preparing the pull request'
            : run.status === 'running'
              ? 'Working'
              : run.status === 'asking'
                ? 'Waiting for you'
                : run.status === 'ready'
                  ? run.clean
                    ? 'Ready to merge'
                    : 'Finished, but look closely'
                  : run.status === 'stopped'
                    ? 'Stopped'
                    : 'Couldn’t finish'}
        </strong>
        {run.round > 0 && (
          <span className="rounds" role="img" aria-label={`Review round ${run.round}`}>
            {Array.from({ length: Math.max(3, run.round) }, (_, i) => {
              const n = i + 1
              const state = n > run.round ? 'waiting' : n < run.round ? 'failed' : (run.stages.review?.state ?? 'waiting')
              return (
                <i key={n} data-state={state}>
                  {state === 'done' ? <Check /> : state === 'failed' ? <X /> : n}
                </i>
              )
            })}
          </span>
        )}
        {!alone && (
          <Button variant="ghost" size="sm" onClick={() => openSession(run)}>
            <MessagesSquare /> Talk to it
          </Button>
        )}
        {live && (
          <Button variant="ghost" size="sm" onClick={() => answer('stop')}>
            <Square /> Stop
          </Button>
        )}
      </div>

      <Stages run={run} />

      {run.doing && (
        <p className="doing">
          {entryWords(run.doing, true).verb} {run.doing.kind === 'note' ? run.doing.text : <code>{run.doing.text}</code>}
        </p>
      )}
      {run.problem && (
        <p className="run-problem">
          <TriangleAlert /> {run.problem}
        </p>
      )}
      {run.status === 'ready' && run.stages.prove?.note && <p className="run-quiet">{run.stages.prove.note}.</p>}
      {asking && (
        <div className="needs-you">
          <p>{asking.text}</p>
          {asking.output && <pre>{asking.output}</pre>}
          <div>
            {see}
            {buttons[asking.kind]}
          </div>
        </div>
      )}

      <Shots run={run} />

      <Founds run={run} />
      {(run.notes.length > 0 || behind || run.handed) && (
        <ul className="run-notes">
          {run.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
          {behind && <li>{BEHIND}</li>}
          {run.handed && <li>{handedNote(run.handed)}</li>}
        </ul>
      )}

      {rule !== null && !live && (
        <form
          className="rule"
          onSubmit={(e) => {
            e.preventDefault()
            void attempt('The rule wasn’t saved', async () => {
              const rules = await desktop!.rules()
              await desktop!.rules(`${rules}\n${rule.replace(/\s+/g, ' ').trim()}`.trim())
              setRule(null)
              toast('Rule added', { description: 'Every agent reads it from now on.' })
            })
          }}
        >
          <ScrollText />
          <label>
            Suggested by <Brand id={by('review')} size={13} /> {who('review')}. Add it to your house rules?
            <input value={rule} onChange={(e) => setRule(e.target.value)} />
          </label>
          <Button variant="ghost" size="sm" onClick={() => setRule(null)}>
            Skip
          </Button>
          <Button variant="outline" size="sm" type="submit" disabled={!rule.trim()}>
            Add rule
          </Button>
        </form>
      )}

      {keeping && (
        <div className="needs-you" role="alertdialog" aria-label="Keep this attempt">
          <p>
            Keep attempt {run.attempt}? It’s merged into {run.on}, and the other {others === 1 ? 'attempt is' : 'attempts are'} removed.
            This can’t be undone.
          </p>
          <div>
            <Button variant="outline" size="sm" autoFocus onClick={() => setKeeping(false)}>
              Not yet
            </Button>
            <Button size="sm" disabled={busy} onClick={() => void merge()}>
              Merge this one
            </Button>
          </div>
        </div>
      )}
      {sure && (
        <div className="needs-you" role="alertdialog" aria-label="Discard this step’s changes">
          <p>Discard what was written? This can’t be undone. Your own code stays as it is.</p>
          <div>
            <Button variant="outline" size="sm" autoFocus onClick={() => setSure(false)}>
              Keep it
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => void act('It wasn’t discarded', () => desktop!.run('discard', run.id))}
            >
              Discard
            </Button>
          </div>
        </div>
      )}
      {!live && preparing && <PreparePull run={run} onDone={() => setPreparing(false)} />}
      {!live && !preparing && run.status === 'ready' && run.pull && (
        <Pull key={run.pull.commit} run={run} onAgain={() => setPreparing(true)} />
      )}
      {!live && !sure && !keeping && (
        <div className="run-foot">
          {run.files.length > 0 && (
            <span className="run-size">
              {run.files.length === 1 ? '1 file' : `${run.files.length} files`} <b>+{added}</b> −{removed}
            </span>
          )}
          <Menu>
            <MenuTrigger className="pill pill-icon press" aria-label="More for this step">
              <Ellipsis />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onSelect={onAgain}>
                <RotateCcw /> Start again
              </MenuItem>
              <MenuItem onSelect={() => setRules(true)}>
                <ScrollText /> House rules
              </MenuItem>
              <hr />
              <MenuItem danger onSelect={() => setSure(true)}>
                <Trash2 /> Discard
              </MenuItem>
            </MenuContent>
          </Menu>
          {run.files.length > 0 && (
            <Menu>
              <MenuTrigger className="pill press">
                Open in <ChevronDown />
              </MenuTrigger>
              <MenuContent align="end">
                {openers.map((o) => (
                  <MenuItem key={o.id} onSelect={() => void attempt('It couldn’t be opened', () => desktop!.run('open', run.id, o.id))}>
                    <OpenerIcon id={o.id} /> {o.name}
                  </MenuItem>
                ))}
                {own && (
                  <>
                    <hr />
                    <MenuItem
                      title="Opens a terminal in this session’s folder, with the same conversation"
                      onSelect={() => void attempt('It couldn’t be carried on there', () => desktop!.run('hand', run.id))}
                    >
                      <Brand id={own} size={15} /> Carry on in {own === 'claude' ? 'Claude Code' : 'Codex'}
                    </MenuItem>
                  </>
                )}
              </MenuContent>
            </Menu>
          )}
          {see}
          {/* A pull request settles which attempt is kept, so it waits until the others are gone. */}
          {run.status === 'ready' && !run.pull && !preparing && !others && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void findAgents()
                setPreparing(true)
              }}
            >
              <Brand id="github" /> Pull request
            </Button>
          )}
          {run.status === 'ready' && !run.pull?.url && (
            <Button size="sm" variant={run.clean && !run.pull ? 'default' : 'outline'} disabled={busy} onClick={() => void merge()}>
              <GitMerge /> {others ? 'Keep this one' : run.clean ? 'Merge' : 'Merge anyway'}
            </Button>
          )}
        </div>
      )}
      <RulesDialog open={rules} onOpenChange={setRules} />
      <ChangesDialog run={run} open={changes} onOpenChange={setChanges} />
    </section>
  )
}
