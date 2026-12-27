import { toast } from 'sonner'
import { desktop } from './desktop'
import {
  attempt,
  getRuns,
  knowRun,
  lastSetup,
  onRunNews,
  pickCode,
  usualJobs,
  type Access,
  type Job,
  type LogLine,
  type Role,
  type Run,
} from './runs'
import type { Tone } from './status'
import { getState, update } from './store'

/**
 * Sessions started without a plan: you write what you want, one agent does it in a copy of your code, and you merge it
 * or don't. Each has a page of its own, where a step's session lives in its piece of work.
 */
export const isLive = (r: Run) => r.status === 'running' || r.status === 'asking'
/** Said wherever a session's work is about to be merged. */
/** Said once a session has been opened in the agent's own app. */
export const handedNote = (who: 'claude' | 'codex') =>
  `Carried on in ${who === 'claude' ? 'Claude Code' : 'Codex'}. Anything changed there hasn’t been checked by Blot.`
export const BEHIND = 'Your code has changed since this started, so it was checked against the older code.'
export const quickRuns = (runs: Run[]) => runs.filter((r) => r.quick && r.status !== 'discarded').sort((a, b) => b.started - a.started)

/** Shows a session on its page, or a new one when there's no id. */
export const openQuick = (id = '') => update((s) => ({ sessionId: id, view: 'session', split: s.split === 'session' ? null : s.split }))
/** Beside the page you're on, so a note and the agent working from it share the window. */
export const besideQuick = (id = '') => update((s) => (s.view === 'session' ? { sessionId: id } : { sessionId: id, split: 'session' }))
/** Wherever sessions are already showing: the pane beside the page if that's open, or the page itself. */
export const showQuick = (id = '') => (getState().split === 'session' && getState().view !== 'session' ? besideQuick(id) : openQuick(id))
const onShow = (s: { view: string; split: string | null }) => s.view === 'session' || s.split === 'session'

/** How a session stands. `short` is for its row in the sidebar, where its name needs the room. */
export function quickStatus(run: Run, short = false): { tone: Tone; label: string } {
  if (run.status === 'asking') return { tone: 'needs', label: 'Needs you' }
  if (run.status === 'running') return { tone: 'working', label: 'Working' }
  if (run.status === 'failed') return { tone: 'failed', label: short ? 'Failed' : 'Couldn’t finish' }
  // In your own folder there's nothing to merge: the change is already there.
  if (run.status === 'ready' && run.files.length && !run.inplace) return { tone: 'ready', label: short ? 'Ready' : 'Ready to merge' }
  return { tone: 'quiet', label: run.status === 'merged' ? 'Merged' : run.status === 'stopped' ? 'Stopped' : 'Done' }
}

/** Said out loud only when you can't already see it. */
onRunNews((run, before) => {
  if (!run.quick || !before || !['ready', 'failed', 'asking'].includes(run.status)) return
  if (onShow(getState()) && getState().sessionId === run.id) return
  toast(
    run.status === 'ready'
      ? 'A session has finished'
      : run.status === 'asking'
        ? 'A session is waiting for you'
        : 'A session stopped early',
    {
      id: `run-${run.id}`,
      description: run.title,
      action: { label: 'Open', onClick: () => openQuick(run.id) },
    },
  )
})

/* ---- Who does it, remembered from the last session ---- */
const KEY = 'workspace/session-setup'
type Setup = { job?: Job; access?: Access; team?: boolean }
export const quickSetup = (): Setup => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Setup
    // Full access is a choice for one session, never a habit.
    return { ...saved, access: saved.access === 'full' || saved.access === 'own' ? 'auto' : saved.access }
  } catch {
    return {}
  }
}
/** The agent a new session would use: the last one you picked, if it's still there. */
export function usualJob(): Job | null {
  const { agents } = getRuns()
  const has = (j?: Job) =>
    !!j && (!agents || agents.some((a) => a.id === j.provider && a.state === 'ready' && a.models.some(([m]) => m === j.model)))
  const saved = [quickSetup().job, lastSetup().jobs?.write].find(has)
  if (saved) return saved
  return agents?.some((a) => a.state === 'ready') ? usualJobs(agents).write : null
}

/** Who else would work on it as a team, and the check they'd run: the same choices your steps use. */
export function teamFor(write: Job) {
  const { agents, code } = getRuns()
  const usual = { ...(agents && usualJobs(agents)), ...lastSetup().jobs }
  const check = (code?.dir && lastSetup().checks?.[code.dir]) || ''
  return {
    check,
    jobs: {
      write,
      review: usual.review ?? write,
      final: usual.final ?? usual.review ?? write,
      ...(check && usual.tests && { tests: usual.tests }),
    },
  }
}

/** Starts a session on what you wrote. A few can work at once; the desktop app says when there's no room for another. */
export async function startQuick(goal: string, job: Job, access: Access, team = false) {
  if (!desktop) return false
  const { code } = getRuns()
  if (!code?.here) {
    toast('Pick your code folder first', { action: { label: 'Choose', onClick: () => void pickCode() } })
    return false
  }
  const run = await attempt('That session couldn’t start', () =>
    desktop!.run('start', null, {
      quick: true,
      title: '',
      goal,
      access,
      shell: lastSetup().shell ?? code.shells[0].id,
      ...(getRuns().inplace ? { inplace: true } : { from: getRuns().from }),
      ...(team && !getRuns().inplace ? teamFor(job) : { jobs: { write: job } }),
    }),
  )
  if (!run) return false
  localStorage.setItem(KEY, JSON.stringify({ job, access, team } satisfies Setup))
  knowRun(run)
  // Only if you're still looking at the page you started it from.
  if (onShow(getState()) && !getState().sessionId) update({ sessionId: run.id })
  return true
}

/* ---- A session as a thread: what was said, with each stretch of work folded between ---- */
/** One thing it did, from start to finish. Without a `state` it's still going, or was cut off. */
export type Entry = {
  key: string
  at: number
  kind: NonNullable<LogLine['kind']>
  text: string
  id?: string
  by?: string
  role?: Role
  state?: LogLine['end']
  ended?: number
  out?: string
}
export type Row =
  | { kind: 'me' | 'session'; key: string; text: string; at: number }
  /** Something an agent said along the way. */
  | { kind: 'aside'; key: string; text: string; role?: Role }
  /** `first` is the one that carries the turn's timer. */
  | { kind: 'work'; key: string; at: number; ended?: number; live: boolean; first: boolean; entries: Entry[] }

const folded = new WeakMap<LogLine[], Entry[]>()
/** The log with each thing's ending joined to its start. */
export function entriesOf(log: LogLine[] = []): Entry[] {
  const had = folded.get(log)
  if (had) return had
  const entries: Entry[] = []
  const byId = new Map<string, Entry>()
  log.forEach((l, i) => {
    if (l.kind) {
      const e: Entry = { key: l.id ?? `${l.at}-${i}`, at: l.at, kind: l.kind, text: l.text ?? '', id: l.id, by: l.by, role: l.role }
      entries.push(e)
      if (l.id) byId.set(l.id, e)
    } else if (l.id && l.end) {
      const e = byId.get(l.id)
      if (e) Object.assign(e, { state: l.end, ended: l.at, out: l.out })
    }
  })
  folded.set(log, entries)
  return entries
}
/** What each subagent did, by its id. */
export function workOf(entries: Entry[]) {
  const kids = new Map<string, Entry[]>()
  for (const e of entries) if (e.by) kids.set(e.by, [...(kids.get(e.by) ?? []), e])
  return kids
}

export function threadOf(run: Run): Row[] {
  const talk = run.talk ?? []
  // What a subagent did is shown under the subagent.
  const log = entriesOf(run.log).filter((e) => !e.by)
  // Sessions from before turns were kept have one, as long as the session.
  const turns = run.turns?.length ? run.turns : [{ at: run.started, ended: run.ended }]
  const rows: Row[] = []
  turns.forEach((turn, i) => {
    const from = i ? turn.at : -Infinity
    const to = turns[i + 1]?.at ?? Infinity
    const within = <T extends { at: number }>(list: T[]) => list.filter((x) => x.at >= from && x.at < to)
    const said = within(talk)
    const entries = within(log)
    const live = i === turns.length - 1 && isLive(run)
    // What you wrote to set it off comes first; anything said once it was working comes after the work.
    const first = Math.min(entries[0]?.at ?? Infinity, said.find((m) => m.from === 'session')?.at ?? Infinity)
    const lead = said.filter((m) => m.from === 'me' && m.at <= first)
    const say = (m: (typeof said)[number]) => rows.push({ kind: m.from, key: `${m.from}-${m.at}-${rows.length}`, text: m.text, at: m.at })
    lead.forEach(say)
    // The work comes in stretches, with what it said along the way between them.
    const stretches: Row[] = []
    let open: Entry[] | null = null
    const work = (list: Entry[]) =>
      stretches.push({
        kind: 'work',
        key: `work-${turn.at}-${stretches.length}`,
        at: turn.at,
        ended: turn.ended,
        live: false,
        first: false,
        entries: list,
      })
    for (const e of entries) {
      if (e.kind !== 'said') {
        if (!open) work((open = []))
        open.push(e)
      } else {
        open = null
        stretches.push({ kind: 'aside', key: `aside-${e.key}`, text: e.text, role: e.role })
      }
    }
    const works = stretches.filter((r) => r.kind === 'work')
    // While it works there's always a stretch at the end, to say what it's doing now.
    if ((live && stretches.at(-1)?.kind !== 'work') || (!works.length && turn.ended)) work([])
    const all = stretches.filter((r) => r.kind === 'work')
    if (all[0]) all[0].first = true
    const last = all.at(-1)
    if (last) last.live = live
    rows.push(...stretches)
    said.filter((m) => !lead.includes(m)).forEach(say)
  })
  return rows
}

/** 24s, then 1m 12s, then 1h 4m. */
export function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

type Did = Exclude<Entry['kind'], 'said' | 'agent'>
const VERB: Record<Did, string> = {
  command: 'Running',
  edit: 'Editing',
  read: 'Reading',
  look: 'Looking at',
  find: 'Looking for',
  tool: 'Using',
  note: '',
}
const DID: Record<Did, string> = {
  command: 'Ran',
  edit: 'Edited',
  read: 'Read',
  look: 'Looked at',
  find: 'Looked for',
  tool: 'Used',
  note: '',
}
/** One thing it did, said as it's happening or once it has. */
export const entryWords = (e: { kind: Entry['kind']; text: string }, now = false) => ({
  verb: e.kind === 'said' || e.kind === 'agent' ? '' : (now ? VERB : DID)[e.kind],
  text: e.text,
})

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** A stretch of work in a few lines: how many files it read and changed, and what it ran. */
export function summaryOf(entries: Entry[]): { kind: Did; text: string }[] {
  const of = (kind: Did) => entries.filter((e) => e.kind === kind)
  const files = (kind: Did) => new Set(of(kind).map((e) => e.text)).size
  const lines: { kind: Did; text: string }[] = []
  const add = (kind: Did, n: number, did: string, one: string, many: string) =>
    n && lines.push({ kind, text: `${did} ${count(n, one, many)}` })
  add('read', files('read'), 'Read', 'file', 'files')
  add('find', of('find').length, 'Searched', 'time', 'times')
  add('edit', files('edit'), 'Edited', 'file', 'files')
  add('command', of('command').length, 'Ran', 'command', 'commands')
  add('look', of('look').length, 'Looked at', 'page', 'pages')
  add('tool', of('tool').length, 'Used', 'tool', 'tools')
  const not = entries.filter((e) => e.state === 'denied').length
  if (not) lines.push({ kind: 'command', text: `${count(not, 'command', 'commands')} not allowed` })
  return lines
}
/** 950, then 12k, then 1.2m. */
export const tokens = (n: number) => (n < 1000 ? `${n}` : n < 999_500 ? `${Math.round(n / 1000)}k` : `${(n / 1_000_000).toFixed(1)}m`)
/** Everything a session's agents used, added up. */
export function usedBy(run: Run) {
  const all = Object.values(run.usage ?? {})
  const sum = (key: 'in' | 'cached' | 'out' | 'cost') => all.reduce((n, u) => n + (u?.[key] ?? 0), 0)
  return all.length ? { in: sum('in'), cached: sum('cached'), out: sum('out'), cost: sum('cost') } : null
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
/** When something was said: the time today, and the day too once it's older. */
export function saidAt(at: number, now = Date.now()) {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  const time = clock.format(at)
  return days <= 0 ? time : days === 1 ? `yesterday at ${time}` : `${day.format(at)}, ${time}`
}

/** Puts words in the box you write to a session in. `quote` sets them above what's there, as what you're answering. */
export function compose(text: string, quote = false) {
  window.dispatchEvent(new CustomEvent('blot:compose', { detail: { text, quote } }))
}
