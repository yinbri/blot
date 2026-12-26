import { Brain, ChevronDown, ChevronRight, CircleDashed, Eye, Globe, SquarePen, SquareTerminal, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Doing, Run } from '@/lib/runs'
import { elapsed, entryWords, summaryOf, threadOf, type Entry, type Row } from '@/lib/sessions'

/*
 * How a session reads while it works and after: the "Working for" timer, the line of light across what it's doing now,
 * and the work log folded under each turn. Ported from T3 Code's chat timeline (apps/web/src/components/chat:
 * TimelineWorkGroupRows, TimelineRowParts, WorkLog), MIT, and rewritten for Blot's sessions and plain CSS.
 * See docs/credits.md.
 */

const ICON: Record<Doing['kind'], LucideIcon> = { read: Eye, edit: SquarePen, command: SquareTerminal, look: Globe, note: CircleDashed }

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

function Line({ kind, children, lit }: { kind: Doing['kind'] | 'think'; children: ReactNode; lit?: boolean }) {
  const Icon = kind === 'think' ? Brain : ICON[kind]
  const row = (
    <span className="qs-line">
      <span className="qs-line-icon">
        <Icon />
      </span>
      <span className="qs-line-label">{children}</span>
    </span>
  )
  return <li>{lit ? <Shimmer>{row}</Shimmer> : row}</li>
}
const words = (e: Doing, now = false) => {
  const { verb, text } = entryWords(e, now)
  return verb ? (
    <>
      {verb} <code>{text}</code>
    </>
  ) : (
    text
  )
}

/** One stretch of work: how long it took, and what it did, folded to a few lines until you open it. */
function Work({ row, doing, waiting }: { row: Extract<Row, { kind: 'work' }>; doing: Doing | null; waiting: boolean }) {
  const [open, setOpen] = useState(false)
  const now = row.live && !waiting
  // The last thing in the log is what it's doing, while it's still doing it.
  const done: Entry[] = now && doing ? row.entries.slice(0, -1) : row.entries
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
  return (
    <section className="qs-work" data-live={now || undefined} aria-live="off">
      <div className="qs-work-head">
        {done.length ? (
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            <span>{label}</span> <Chevron />
          </button>
        ) : (
          <span>{label}</span>
        )}
      </div>
      <ul className="qs-log" data-open={open || undefined} aria-label={open ? 'Everything it did' : 'What it did'}>
        {open
          ? done.map((e, i) => (
              <Line key={i} kind={e.kind}>
                {words(e)}
              </Line>
            ))
          : summaryOf(done).map((e) => (
              <Line key={e.kind} kind={e.kind}>
                {e.text}
              </Line>
            ))}
        {now &&
          (doing ? (
            <Line kind={doing.kind} lit>
              {words(doing, true)}
            </Line>
          ) : (
            <Line kind="think" lit>
              Thinking
            </Line>
          ))}
      </ul>
    </section>
  )
}

/** Everything said in a session, in order, with the work between. */
export function Thread({ run }: { run: Run }) {
  return (
    <div className="qs-thread" aria-live="polite">
      {threadOf(run).map((row) =>
        row.kind === 'work' ? (
          <Work key={row.key} row={row} doing={run.doing} waiting={run.status === 'asking'} />
        ) : row.kind === 'me' ? (
          <div key={row.key} className="qs-me">
            <p>{row.text}</p>
          </div>
        ) : (
          <div key={row.key} className="qs-said">
            {row.text.split(/\n+/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        ),
      )}
    </div>
  )
}
