import { toast } from 'sonner'
import { desktop } from './desktop'
import { attempt, getRuns, knowRun, lastSetup, onRunNews, pickCode, usualJobs, type Access, type Doing, type Job, type Run } from './runs'
import type { Tone } from './status'
import { getState, update } from './store'

/**
 * Sessions started without a plan: you write what you want, one agent does it in a copy of your code, and you merge it
 * or don't. Each has a page of its own, where a step's session lives in its piece of work.
 */
export const isLive = (r: Run) => r.status === 'running' || r.status === 'asking'
export const quickRuns = (runs: Run[]) => runs.filter((r) => r.quick && r.status !== 'discarded').sort((a, b) => b.started - a.started)

/** Shows a session on its page, or a new one when there's no id. */
export const openQuick = (id = '') => update((s) => ({ sessionId: id, view: 'session', split: s.split === 'session' ? null : s.split }))

/** How a session stands. `short` is for its row in the sidebar, where its name needs the room. */
export function quickStatus(run: Run, short = false): { tone: Tone; label: string } {
  if (run.status === 'asking') return { tone: 'needs', label: 'Needs you' }
  if (run.status === 'running') return { tone: 'working', label: 'Working' }
  if (run.status === 'failed') return { tone: 'failed', label: short ? 'Failed' : 'Couldn’t finish' }
  if (run.status === 'ready' && run.files.length) return { tone: 'ready', label: short ? 'Ready' : 'Ready to merge' }
  return { tone: 'quiet', label: run.status === 'merged' ? 'Merged' : run.status === 'stopped' ? 'Stopped' : 'Done' }
}

/** Said out loud only when you can't already see it. */
onRunNews((run, before) => {
  if (!run.quick || !before || !['ready', 'failed', 'asking'].includes(run.status)) return
  const { view, sessionId } = getState()
  if (view === 'session' && sessionId === run.id) return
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
type Setup = { job?: Job; access?: Access }
export const quickSetup = (): Setup => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Setup
    // Full access is a choice for one session, never a habit.
    return { ...saved, access: saved.access === 'full' ? 'auto' : saved.access }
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

/** Starts a session on what you wrote. One works at a time, the same as steps. */
export async function startQuick(goal: string, job: Job, access: Access) {
  if (!desktop) return false
  const { runs, code } = getRuns()
  const busy = runs.find(isLive)
  if (busy) {
    toast('Another session is still working', {
      description: 'One at a time, so each starts from finished code.',
      ...(busy.quick && { action: { label: 'Open it', onClick: () => openQuick(busy.id) } }),
    })
    return false
  }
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
      jobs: { write: job },
    }),
  )
  if (!run) return false
  localStorage.setItem(KEY, JSON.stringify({ job, access } satisfies Setup))
  knowRun(run)
  // Only if you're still looking at the page you started it from.
  if (getState().view === 'session' && !getState().sessionId) update({ sessionId: run.id })
  return true
}

/* ---- A session as a thread: what was said, with each stretch of work folded between ---- */
export type Entry = Doing & { at: number }
export type Row =
  | { kind: 'me' | 'session'; key: string; text: string }
  | { kind: 'work'; key: string; at: number; ended?: number; live: boolean; entries: Entry[] }

export function threadOf(run: Run): Row[] {
  const talk = run.talk ?? []
  const log = run.log ?? []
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
    const say = (m: (typeof said)[number]) => rows.push({ kind: m.from, key: `${m.from}-${m.at}-${rows.length}`, text: m.text })
    lead.forEach(say)
    if (entries.length || live || turn.ended)
      rows.push({ kind: 'work', key: `work-${turn.at}`, at: turn.at, ended: turn.ended, live, entries })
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

const VERB: Record<Doing['kind'], string> = { command: 'Running', edit: 'Editing', read: 'Reading', look: 'Looking at', note: '' }
const DID: Record<Doing['kind'], string> = { command: 'Ran', edit: 'Edited', read: 'Read', look: 'Looked at', note: '' }
/** One thing it did, said as it's happening or once it has. */
export const entryWords = (e: Doing, now = false) => ({ verb: (now ? VERB : DID)[e.kind], text: e.text })

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** A turn's work in a few lines: how many files it read and changed, and what it ran. */
export function summaryOf(entries: Entry[]): Doing[] {
  const of = (kind: Doing['kind']) => entries.filter((e) => e.kind === kind)
  const files = (kind: Doing['kind']) => new Set(of(kind).map((e) => e.text)).size
  const lines: Doing[] = []
  const add = (kind: Doing['kind'], n: number, did: string, one: string, many: string) =>
    n && lines.push({ kind, text: `${did} ${count(n, one, many)}` })
  add('read', files('read'), 'Read', 'file', 'files')
  add('edit', files('edit'), 'Edited', 'file', 'files')
  add('command', of('command').length, 'Ran', 'command', 'commands')
  add('look', of('look').length, 'Looked at', 'page', 'pages')
  return lines
}
