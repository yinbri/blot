import { toast } from 'sonner'
import { useSyncExternalStore } from 'react'
import type { Ink } from '@/editor/colors'
import { desktop } from './desktop'
import { getRuns, NOTE_AGENTS, why, type Agent, type Job } from './runs'
import { getState, go, update, type Council, type PersonaId, type Said, type Seat, type Turn } from './store'
import { uid } from './utils'

/**
 * A council is a few models with different tempers, asked one question. The rounds are fixed, because that's what
 * keeps it honest: everyone answers alone, everyone reads the others without names and answers once more, and a chair
 * says where they came out and where they still differ. Agreeing is left to you: a verdict becomes a decision only
 * when you save it. What each seat is told is in desktop/council.mjs.
 */
export const PERSONAS: Record<PersonaId, { name: string; about: string; ink: Ink }> = {
  skeptic: { name: 'Skeptic', about: 'Looks for what breaks', ink: 'red' },
  builder: { name: 'Builder', about: 'The smallest thing that ships', ink: 'orange' },
  advocate: { name: 'Advocate', about: 'Speaks for whoever uses it', ink: 'pink' },
  dreamer: { name: 'Dreamer', about: 'What it could become', ink: 'purple' },
  historian: { name: 'Historian', about: 'What was tried and decided before', ink: 'yellow' },
  minimalist: { name: 'Minimalist', about: 'What could be left out', ink: 'teal' },
}
export const PERSONA_IDS = Object.keys(PERSONAS) as PersonaId[]
export const FEWEST = 2
export const MOST_SEATS = 5
export const letterOf = (council: Council, seat: string) => 'ABCDEFGH'[council.seats.findIndex((s) => s.id === seat)] ?? '?'
export const seatOf = (council: Council, letter: string) => council.seats['ABCDEFGH'.indexOf(letter)]

/** Every model that can be kept to words alone, a maker at a time, so neighbouring seats come from different makers. */
function pool(agents: Agent[] | null): Job[] {
  const ready = (agents ?? []).filter((a) => a.state === 'ready' && NOTE_AGENTS.includes(a.id) && a.models.length)
  const lists = ready.map((a) => a.models.slice(0, 3).map(([model]): Job => ({ provider: a.id, model, effort: 'medium' })))
  const mixed: Job[] = []
  for (let i = 0; i < 3; i++) for (const l of lists) if (l[i]) mixed.push(l[i])
  return mixed.length ? mixed : [{ provider: 'claude', model: 'sonnet', effort: 'medium' }]
}
const USUAL: PersonaId[] = ['skeptic', 'builder', 'advocate', 'dreamer']
/** Four tempers that pull in different directions, spread over the models you're signed in to. */
export function usualSeats(agents: Agent[] | null): Seat[] {
  const jobs = pool(agents)
  return USUAL.map((persona, i) => ({ id: uid(), persona, job: jobs[i % jobs.length] }))
}
/** The chair needs the most careful reader you have. It argues for nothing, so it may share a model with a seat. */
export const usualChair = (agents: Agent[] | null): Job => pool(agents)[0]

/* ---- Which turns are being worked on now. Not saved: after a restart, a turn left half done has simply stopped. ---- */
const live = new Map<string, { stopped: boolean }>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))
let snapshot = ''
export const useLive = () =>
  useSyncExternalStore(subscribe, () => {
    const next = [...live.keys()].join(' ')
    if (next !== snapshot) snapshot = next
    return snapshot
  })
export const isLive = (turn: Turn) => live.has(turn.id)
/** How a turn stands, whatever was last written down for it. */
export const stateOf = (turn: Turn): Turn['state'] => (isLive(turn) || ['done', 'failed'].includes(turn.state) ? turn.state : 'stopped')

export const openCouncil = (id = '') => {
  update({ councilId: id })
  go('council')
}
const put = (id: string, change: (c: Council) => Partial<Council>) =>
  update((s) => ({ councils: s.councils.map((c) => (c.id === id ? { ...c, ...change(c) } : c)) }))
const putTurn = (id: string, turn: string, patch: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
  put(id, (c) => ({ turns: c.turns.map((t) => (t.id === turn ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)) }))

/** What the seats are given beside the question: what this council settled before, and what you've already decided. */
const earlier = (council: Council) =>
  council.turns
    .filter((t) => t.verdict)
    .slice(-4)
    // The chair's own question goes along, or an answer to it would reach members who never heard it asked.
    .map(
      (t) =>
        `They asked: ${t.question}\nThe council said: ${t.verdict!.recommendation} ${t.verdict!.because}` +
        (t.verdict!.ask ? `\nThe council then asked them: ${t.verdict!.ask}` : ''),
    )
    .join('\n\n')
const decided = () =>
  getState()
    .decisions.filter((d) => d.title.trim())
    .slice(0, 20)
    .map((d) => `- ${d.title}${d.why ? ` Because: ${d.why}` : ''}`)
    .join('\n')

/** Puts a question to a council, making the council first if there isn't one. Returns once the chair has spoken. */
export async function convene(question: string, seats: Seat[], chair: Job, councilId = '') {
  if (!desktop) return
  const asked = question.trim()
  if (!asked) return
  let council = getState().councils.find((c) => c.id === councilId)
  if (council?.turns.some(isLive)) return void toast('The council is still talking')
  if (!council) {
    council = { id: uid(), seats, chair, turns: [], started: Date.now() }
    update((s) => ({ councils: [council!, ...s.councils], councilId: council!.id }))
  }
  const { id } = council
  const turn: Turn = { id: uid(), question: asked, at: Date.now(), first: {}, second: {}, state: 'first' }
  const mine = { stopped: false }
  const context = { turn: turn.id, question: asked, earlier: earlier(council), decided: decided() }
  put(id, (c) => ({ turns: [...c.turns, turn] }))
  live.set(turn.id, mine)
  tell()
  const now = () =>
    getState()
      .councils.find((c) => c.id === id)
      ?.turns.find((t) => t.id === turn.id)
  const heard = (round: 'first' | 'second') => (seat: Seat) => (said: Said) =>
    mine.stopped || putTurn(id, turn.id, (t) => ({ [round]: { ...t[round], [seat.id]: said } }))
  const failed = (e: unknown): Said => ({ position: '', text: '', failed: why(e) })
  try {
    // Alone first. Nobody sees anybody, so nobody starts by agreeing.
    await Promise.all(
      council.seats.map((seat) =>
        desktop!
          .council('ask', { what: 'opinion', job: seat.job, persona: seat.persona, ...context })
          .then(heard('first')(seat), (e) => heard('first')(seat)(failed(e))),
      ),
    )
    if (mine.stopped) return
    const spoke = council.seats.filter((s) => now()?.first[s.id] && !now()!.first[s.id].failed)
    if (spoke.length < FEWEST) {
      const reason = Object.values(now()?.first ?? {}).find((s) => s.failed)?.failed
      return putTurn(id, turn.id, {
        state: 'failed',
        problem: reason ?? 'Fewer than two members could answer, so there was nothing to weigh.',
      })
    }
    const lettered = (round: 'first' | 'second', seat: Seat) => {
      const t = now()!
      const said = (round === 'second' && !t.second[seat.id]?.failed && t.second[seat.id]) || t.first[seat.id]
      return { who: letterOf(council!, seat.id), position: said.position, text: said.text }
    }
    // Then once more, having read the others by letter.
    putTurn(id, turn.id, { state: 'second' })
    await Promise.all(
      spoke.map((seat) =>
        desktop!
          .council('ask', {
            what: 'rebuttal',
            job: seat.job,
            persona: seat.persona,
            ...context,
            mine: lettered('first', seat),
            others: spoke.filter((s) => s.id !== seat.id).map((s) => lettered('first', s)),
          })
          .then(heard('second')(seat), (e) => heard('second')(seat)(failed(e))),
      ),
    )
    if (mine.stopped) return
    putTurn(id, turn.id, { state: 'chair' })
    const verdict = await desktop.council('ask', {
      what: 'verdict',
      job: council.chair,
      ...context,
      first: spoke.map((s) => lettered('first', s)),
      others: spoke.map((s) => lettered('second', s)),
    })
    if (mine.stopped) return
    putTurn(id, turn.id, { state: 'done', verdict })
    const s = getState()
    if (s.view !== 'council' || s.councilId !== id)
      toast('The council has come out', { description: verdict.recommendation, action: { label: 'Open', onClick: () => openCouncil(id) } })
  } catch (e) {
    if (!mine.stopped) putTurn(id, turn.id, { state: 'failed', problem: why(e) })
  } finally {
    live.delete(turn.id)
    tell()
  }
}

export function stopCouncil(council: Council) {
  for (const t of council.turns) {
    const mine = live.get(t.id)
    if (!mine) continue
    mine.stopped = true
    putTurn(council.id, t.id, { state: 'stopped' })
    // Only this turn's seats: another council may be talking at the same time.
    void desktop?.council('stop', t.id)
  }
}

/** Agreeing is yours to do. This writes the verdict down as a decision, in the words you'd look it up by. */
export function decide(council: Council, turn: Turn) {
  if (!turn.verdict || turn.decided) return
  const decision = uid()
  update((s) => ({
    decisions: [
      { id: decision, title: turn.verdict!.recommendation, why: turn.verdict!.because, rejected: turn.verdict!.instead },
      ...s.decisions,
    ],
  }))
  putTurn(council.id, turn.id, { decided: decision })
  toast('Saved as a decision', { action: { label: 'Open', onClick: () => go('decisions') } })
}

export function removeCouncil(council: Council) {
  stopCouncil(council)
  const before = getState().councils
  const at = before.findIndex((c) => c.id === council.id)
  const gone = before[at] ?? council
  update((s) => ({ councils: s.councils.filter((c) => c.id !== council.id), councilId: s.councilId === council.id ? '' : s.councilId }))
  // Undo puts this one back where it was and nothing else: another council may have gone on talking since.
  const back = () =>
    update((s) =>
      s.councils.some((c) => c.id === gone.id) ? {} : { councils: [...s.councils.slice(0, at), gone, ...s.councils.slice(at)] },
    )
  toast('Council removed', { action: { label: 'Undo', onClick: back } })
}

/* ---- The line-up for the next council, kept between visits ---- */
const KEY = 'workspace/council-setup'
type Setup = { seats: Seat[]; chair?: Job }
const real = (j?: Job, agents?: Agent[] | null) =>
  !!j &&
  (!agents ||
    agents.some((a) => a.id === j.provider && a.state === 'ready' && NOTE_AGENTS.includes(a.id) && a.models.some(([m]) => m === j.model)))
export function lineup(): { seats: Seat[]; chair: Job } {
  const { agents } = getRuns()
  let saved: Setup | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Setup | null
  } catch {
    saved = null
  }
  const kept = (saved?.seats ?? []).filter((s) => s?.persona in PERSONAS && real(s.job, agents)).slice(0, MOST_SEATS)
  const seats = kept.length >= FEWEST ? kept : usualSeats(agents)
  return { seats, chair: real(saved?.chair, agents) ? saved!.chair! : usualChair(agents) }
}
export const keepLineup = (setup: Setup) => localStorage.setItem(KEY, JSON.stringify(setup))
