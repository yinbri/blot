import {
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Copy,
  Eye,
  Globe,
  LoaderCircle,
  Pencil,
  Reply,
  Search,
  SquarePen,
  SquareTerminal,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Role, Run, Subagent } from '@/lib/runs'
import { Markdown, inline } from '@/components/session/Markdown'
import { compose, elapsed, entriesOf, entryWords, saidAt, summaryOf, threadOf, tokens, workOf, type Entry, type Row } from '@/lib/sessions'

/*
 * How a session reads while it works and after: the "Working for" timer, the line of light across what it's doing now,
 * the work log folded under each turn, and a row for each subagent that opens onto what it did. Ported from T3 Code's
 * chat timeline (apps/web/src/components/chat: TimelineWorkGroupRows, TimelineRowParts, WorkLog, ProviderSubagentBar,
 * SubagentTooltipContent), MIT, and rewritten for Blot's sessions and plain CSS. See docs/credits.md.
 */

const ICON: Record<Exclude<Entry['kind'], 'said' | 'agent'>, LucideIcon> = {
  read: Eye,
  edit: SquarePen,
  command: SquareTerminal,
  look: Globe,
  find: Search,
  tool: Wrench,
  note: CircleDashed,
}

/** Counts up once a second by writing its own text, so the thread around it isn't drawn again. */
function WorkingTimer({ at }: { at: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const tick = () => ref.current && (ref.current.textContent = elapsed(Date.now() - at))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [at])
  return <span ref={ref} />
}

/** A band of light that crosses whatever is happening now. The words are there twice: dim, and lit under the band. */
function Shimmer({ children }: { children: ReactNode }) {
  return (
    <span className="qs-live">
      {children}
      <span aria-hidden className="qs-live-focus">
        <span className="qs-live-counter">
          <span className="qs-live-lit">{children}</span>
        </span>
      </span>
    </span>
  )
}

function Line({ Icon, children, lit, note }: { Icon: LucideIcon; children: ReactNode; lit?: boolean; note?: string }) {
  const row = (
    <span className="qs-line">
      <span className="qs-line-icon">
        <Icon />
      </span>
      <span className="qs-line-label">{children}</span>
      {note && <span className="qs-line-note">{note}</span>}
    </span>
  )
  return lit ? <Shimmer>{row}</Shimmer> : row
}
const words = (e: Pick<Entry, 'kind' | 'text'>, now = false) => {
  const { verb, text } = entryWords(e, now)
  return verb ? (
    <>
      {verb} <code>{text}</code>
    </>
  ) : (
    text
  )
}
const WHO: Partial<Record<Role, string>> = { write: 'Writer', tests: 'Tester', review: 'Reviewer', final: 'Reviewer' }
/** Agents write `code` and **bold** the way they would in a chat. Those two are shown as such; the rest stays as written. */
const paragraphs = (text: string) => text.split(/\n{2,}/).map((p, i) => <p key={i}>{inline(p)}</p>)

/** What a subagent was asked, what it did and what it reported, kept shut until you ask. */
type Agents = { of: Map<string, Subagent>; work: Map<string, Entry[]>; open: Set<string>; toggle: (id: string) => void; live: boolean }

/** One thing it did. A command that printed something, or was turned away, opens to show it. */
function Did({ e, running, agents }: { e: Entry; running: boolean; agents: Agents }) {
  const [shown, setShown] = useState(false)
  if (e.kind === 'agent') return <AgentRow e={e} agents={agents} />
  if (e.kind === 'said') return <li className="qs-aside">{paragraphs(e.text)}</li>
  const note = e.state === 'denied' ? 'not allowed' : e.state === 'failed' ? 'failed' : undefined
  const line = (
    <Line Icon={ICON[e.kind]} lit={running} note={note}>
      {words(e, running)}
    </Line>
  )
  return (
    <li data-state={e.state}>
      {e.out ? (
        <button className="qs-line-more" aria-expanded={shown} onClick={() => setShown(!shown)}>
          {line}
        </button>
      ) : (
        line
      )}
      {shown && <pre className="qs-out">{e.out}</pre>}
    </li>
  )
}

const MARK = { working: LoaderCircle, done: Check, failed: X, stopped: X } as const
function AgentRow({ e, agents }: { e: Entry; agents: Agents }) {
  const agent = agents.of.get(e.id ?? '')
  const kids = agents.work.get(e.id ?? '') ?? []
  const open = agents.open.has(e.id ?? '')
  // Once the session has stopped, nothing in it is still working, whatever was last heard.
  const status = agent?.status === 'working' && !agents.live ? 'stopped' : (agent?.status ?? (e.state ? 'done' : 'working'))
  const Mark = MARK[status]
  const Chevron = open ? ChevronDown : ChevronRight
  const now = status === 'working' ? kids.findLast((k) => k.kind !== 'said' && k.kind !== 'agent' && !k.state) : undefined
  const steps = agent?.steps ?? kids.filter((k) => k.kind !== 'said').length
  const meta = [
    steps ? `${steps} ${steps === 1 ? 'step' : 'steps'}` : '',
    agent?.tokens ? `${tokens(agent.tokens)} tokens` : '',
    agent?.ended ? elapsed(agent.ended - agent.at) : '',
  ].filter(Boolean)
  return (
    <li className="qs-agent" id={`agent-${e.id}`} data-status={status}>
      <button
        className="qs-agent-head"
        aria-expanded={open}
        title={agent?.prompt?.slice(0, 400)}
        onClick={() => e.id && agents.toggle(e.id)}
      >
        <span className="qs-line-icon">
          <Bot />
        </span>
        <span className="qs-agent-title">{agent?.title ?? e.text}</span>
        <span className="qs-agent-meta">
          {now ? <Shimmer>{words(now, true)}</Shimmer> : status === 'working' ? <Shimmer>Working</Shimmer> : meta.join(' · ')}
        </span>
        <Mark className="qs-agent-mark" aria-label={status} />
        <Chevron />
      </button>
      {open && (
        <div className="qs-agent-body">
          {agent?.prompt && (
            <details className="qs-agent-asked">
              <summary>What it was asked</summary>
              {paragraphs(agent.prompt)}
            </details>
          )}
          {agent?.hidden && <p className="qs-agent-none">Codex says when a subagent starts and finishes, but not what it does.</p>}
          {kids.length > 0 && (
            <ul className="qs-log" data-open aria-label="What it did">
              {kids
                // Its last words are its report, shown below.
                .filter((k, i) => !(agent?.result && k.kind === 'said' && i === kids.length - 1))
                .map((k) => (
                  <Did key={k.key} e={k} running={status === 'working' && !k.state && k.kind !== 'said'} agents={agents} />
                ))}
            </ul>
          )}
          {agent?.result && (
            <div className="qs-agent-report">
              <b>What it reported</b>
              <Markdown text={agent.result} />
            </div>
          )}
        </div>
      )}
    </li>
  )
}

/** One stretch of work: how long it took, and what it did, folded to a few lines until you open it. */
function Work({ row, run, agents }: { row: Extract<Row, { kind: 'work' }>; run: Run; agents: Agents }) {
  const [open, setOpen] = useState(false)
  const waiting = run.status === 'asking'
  const now = row.live && !waiting
  // Still going: it has started and not finished. Lines from before endings were kept go by what the session says it's doing.
  const last = row.entries.at(-1)
  const running = (e: Entry) =>
    now && e.kind !== 'agent' && (e.id ? !e.state : e === last && !!run.doing && run.doing.text === e.text && run.doing.kind === e.kind)
  const done = row.entries.filter((e) => e.kind !== 'agent' && !running(e))
  const going = row.entries.filter(running)
  const helpers = row.entries.filter((e) => e.kind === 'agent')
  const busy = helpers.some((e) => agents.of.get(e.id ?? '')?.status === 'working')
  const Chevron = open ? ChevronDown : ChevronRight
  const label = row.live ? (
    <>
      {waiting ? 'Waiting for you after' : 'Working for'} <WorkingTimer at={row.at} />
    </>
  ) : row.ended ? (
    `Worked for ${elapsed(row.ended - row.at)}`
  ) : (
    'Worked'
  )
  // Later stretches of the same turn have no timer of their own: just a way to open them.
  const head = row.first ? label : open ? 'Hide the steps' : 'Show the steps'
  return (
    <section className="qs-work" data-live={now || undefined} data-more={!row.first || undefined} aria-live="off">
      {(row.first || done.length > 0) && (
        <div className="qs-work-head">
          {done.length ? (
            <button aria-expanded={open} onClick={() => setOpen(!open)}>
              <span>{head}</span> <Chevron />
            </button>
          ) : (
            <span>{head}</span>
          )}
        </div>
      )}
      <ul className="qs-log" data-open={open || undefined} aria-label={open ? 'Everything it did' : 'What it did'}>
        {open
          ? row.entries.map((e) => <Did key={e.key} e={e} running={running(e)} agents={agents} />)
          : [
              ...summaryOf(done).map((e) => (
                <li key={e.text}>
                  <Line Icon={ICON[e.kind]}>{e.text}</Line>
                </li>
              )),
              ...helpers.map((e) => <Did key={e.key} e={e} running={false} agents={agents} />),
              ...going.map((e) => <Did key={e.key} e={e} running agents={agents} />),
            ]}
        {now && !going.length && !busy && (
          <li>
            {/* Blot's own work, such as running your check, has no ending to wait for. */}
            {run.doing && !last?.id && last?.text !== run.doing.text ? (
              <Line Icon={ICON[run.doing.kind]} lit>
                {words(run.doing, true)}
              </Line>
            ) : (
              <Line Icon={Brain} lit>
                Thinking
              </Line>
            )}
          </li>
        )}
      </ul>
    </section>
  )
}

/**
 * Under a message: copy it, answer it or write it again, and when it was said. They show when you point at the message.
 * The controls and when they show follow T3 Code's (TimelineAssistantRows, TimelineUserMessageRow, MessageCopyButton).
 */
function Meta({ text, at, mine, closed }: { text: string; at: number; mine?: boolean; closed?: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const time = (
    <time dateTime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
      {saidAt(at)}
    </time>
  )
  const copyButton = (
    <button
      onClick={copy}
      aria-label={copied ? 'Copied' : 'Copy message'}
      title={copied ? 'Copied' : 'Copy message'}
      data-done={copied || undefined}
    >
      {copied ? <Check /> : <Copy />}
    </button>
  )
  return (
    <div className="qs-meta">
      {mine && time}
      {mine && !closed && (
        <button onClick={() => compose(text)} aria-label="Write it again" title="Put this back in the box to change and send again">
          <Pencil />
        </button>
      )}
      {copyButton}
      {!mine && !closed && (
        <button onClick={() => compose(text, true)} aria-label="Reply to this" title="Reply to this">
          <Reply />
        </button>
      )}
      {!mine && time}
    </div>
  )
}

/** Everything said in a session, in order, with the work between. `open` is which subagents are showing their work. */
export function Thread({ run, open, onToggle }: { run: Run; open: Set<string>; onToggle: (id: string) => void }) {
  const live = run.status === 'running' || run.status === 'asking'
  const agents = useMemo<Agents>(
    () => ({ of: new Map((run.agents ?? []).map((a) => [a.id, a])), work: workOf(entriesOf(run.log)), open, toggle: onToggle, live }),
    [run.agents, run.log, open, onToggle, live],
  )
  const rows = threadOf(run)
  // The newest answer keeps its controls showing. A merged session has no box to reply into.
  const last = live ? undefined : rows.findLast((r) => r.kind === 'session')
  const closed = run.status === 'merged'
  return (
    <div className="qs-thread" aria-live="polite">
      {rows.map((row) =>
        row.kind === 'work' ? (
          <Work key={row.key} row={row} run={run} agents={agents} />
        ) : row.kind === 'me' ? (
          <div key={row.key} className="qs-me">
            <div className="qs-bubble">
              <Markdown text={row.text} />
            </div>
            <Meta text={row.text} at={row.at} mine closed={closed} />
          </div>
        ) : row.kind === 'aside' ? (
          <div key={row.key} className="qs-said qs-aside">
            {/* With more than one agent on it, who is speaking. */}
            {run.kind !== 'small' && row.role && WHO[row.role] && <b>{WHO[row.role]}</b>}
            <Markdown text={row.text} />
          </div>
        ) : (
          <div key={row.key} className="qs-said" data-last={row === last || undefined}>
            <Markdown text={row.text} />
            <Meta text={row.text} at={row.at} closed={closed} />
          </div>
        ),
      )}
    </div>
  )
}
