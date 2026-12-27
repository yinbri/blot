import { toast } from 'sonner'
import { addWhere, createPage, getState, ofWork, openDoc, patchDoc, patchIn, update, type Doc, type State, type View } from './store'
import { branches, isWork, plansOf, workOf } from './tree'
import { newPlanInside } from './plan'

/** The sides of a piece of work. */
export type Side = 'note' | 'refs' | 'drawing' | 'plan' | 'sessions'
const VIEW: Record<Side, View> = { note: 'pages', refs: 'refs', drawing: 'drawing', plan: 'plans', sessions: 'sessions' }

/** Which piece of work the main pane is showing, and which side of it. */
export function workHere(s: State): { id: string; side: Side } | null {
  const id =
    s.view === 'pages'
      ? workOf(s.docs, s.pageId)
      : s.view === 'plans'
        ? s.planId
          ? workOf(s.docs, s.planId)
          : s.workId
        : ofWork(s.view)
          ? s.workId
          : ''
  if (!isWork(s.docs, id)) return null
  return { id, side: s.view === 'pages' ? 'note' : s.view === 'plans' ? 'plan' : (s.view as Side) }
}

/** The open note and plan for a piece of work, keeping the ones already open if they're part of it. */
function inside(s: State, id: string): Partial<State> {
  return {
    workId: id,
    pageId: workOf(s.docs, s.pageId) === id ? s.pageId : id,
    planId: s.planId && workOf(s.docs, s.planId) === id ? s.planId : (plansOf(s.docs, id)[0]?.id ?? ''),
  }
}
export const openSide = (id: string, side: Side) =>
  update((s) => ({
    ...inside(s, id),
    ...(side === 'note' && { pageId: id }),
    view: VIEW[side],
    split: s.split === VIEW[side] ? null : s.split,
  }))
export const besideWork = (id: string, side: Side) => update((s) => ({ ...inside(s, id), split: VIEW[side] }))

export function newWork() {
  const id = createPage({ work: true })
  openDoc(id)
  setTimeout(() => document.querySelector<HTMLTextAreaElement>('.pane:first-child .note-title')?.focus(), 120)
}

/** Gives a page, or a plan that was on its own, its own board, plan and sessions. */
export function makeWork(id: string) {
  const { docs } = getState()
  const doc = docs[id]
  if (!doc || doc.kind === 'day' || isWork(docs, id)) return
  const name = doc.title || 'Untitled'
  if (doc.kind === 'page') {
    const { parent, work } = doc
    patchDoc(id, { parent: undefined, work: true })
    openDoc(id)
    toast(`${name} is now a piece of work`, { action: { label: 'Undo', onClick: () => patchDoc(id, { parent, work }) } })
    return
  }
  const { parent } = doc
  const home = createPage({ work: true, title: doc.title, icon: doc.icon })
  patchDoc(id, { parent: home })
  openDoc(id)
  toast(`${name} is now a piece of work`, {
    description: 'It has a note and a board to go with the plan.',
    action: {
      label: 'Undo',
      onClick: () =>
        update((s) => {
          const { [home]: made, ...rest } = s.docs
          // Once something is written in the new note, it stays.
          const docs = made?.html || branches(s.docs).get(home)?.length !== 1 ? s.docs : rest
          return {
            docs: docs[id] ? { ...docs, [id]: { ...docs[id], parent } } : docs,
            ...(s.pageId === home && docs === rest && { pageId: '' }),
          }
        }),
    },
  })
}

/** Back to a plain note. Its plan stays inside it, and its board comes back if it's made into work again. */
export function plainNote(id: string) {
  const before = getState().docs[id]?.work
  patchDoc(id, { work: false })
  openDoc(id)
  toast('Moved to your notes', {
    description: 'Its board is kept in case you change your mind.',
    action: { label: 'Undo', onClick: () => patchDoc(id, { work: before }) },
  })
}

/** How a piece of work stands. Finished and dropped are both put away; on hold stays in sight, set apart. */
export type Standing = 'active' | 'hold' | 'done' | 'dropped'
export const standingOf = (doc: Pick<Doc, 'finished' | 'status'>): Standing =>
  doc.finished ? (doc.status === 'dropped' ? 'dropped' : 'done') : doc.status === 'hold' ? 'hold' : 'active'
const SAID: Record<Standing, string> = { active: 'is open again', hold: 'is on hold', done: 'is finished', dropped: 'is dropped' }
export function setStanding(id: string, to: Standing) {
  const doc = getState().docs[id]
  if (!doc) return
  const before = { finished: doc.finished, status: doc.status }
  patchDoc(id, {
    finished: to === 'done' || to === 'dropped' || undefined,
    status: to === 'hold' || to === 'dropped' ? to : undefined,
  })
  toast(`${doc.title || 'Untitled'} ${SAID[to]}`, { action: { label: 'Undo', onClick: () => patchDoc(id, before) } })
}
export const finishWork = (id: string, finished: boolean) => setStanding(id, finished ? 'done' : 'active')

export function planFor(id: string) {
  newPlanInside(id, getState().docs[id]?.title)
}

/* ---- What's on its board ---- */

/** Puts things on a piece of work's board. They stay in Inspiration, so there's only ever one copy. */
export function putOn(ids: string[], work: string, quiet = false) {
  const { board, docs } = getState()
  const fresh = board.filter((b) => ids.includes(b.id) && !b.on?.includes(work)).map((b) => b.id)
  const name = docs[work]?.title || 'Untitled'
  if (fresh.length) update((s) => ({ board: s.board.map((b) => (fresh.includes(b.id) ? { ...b, on: addWhere(b.on, work) } : b)) }))
  if (quiet) return
  if (!fresh.length) return void toast(`Already on the board for ${name}`)
  toast(`Added to the board for ${name}`, { action: { label: 'Undo', onClick: () => lift(fresh, work) } })
}
const lift = (ids: string[], work: string) =>
  update((s) => ({ board: s.board.map((b) => (ids.includes(b.id) ? { ...b, on: b.on?.filter((w) => w !== work) } : b)) }))
export function takeOff(ids: string[], work: string) {
  if (!ids.length) return
  lift(ids, work)
  update((s) => (s.boardOpen && ids.includes(s.boardOpen) ? { boardOpen: null } : {}))
  toast(ids.length === 1 ? 'Taken off this board' : `${ids.length} taken off this board`, {
    description: 'Still in Inspiration.',
    action: { label: 'Undo', onClick: () => putOn(ids, work, true) },
  })
}

/** Where something sits when arranged by hand. Each board keeps its own layout. */
export const placeOf = (b: State['board'][number], work: string) => (work && b.at?.[work]) || { x: b.x, y: b.y }
export const placeAt = (id: string, work: string, x: number, y: number) =>
  update((s) => ({ board: patchIn(s.board, id, work ? { at: { ...s.board.find((b) => b.id === id)?.at, [work]: { x, y } } } : { x, y }) }))

/** Every piece of work, open ones first. */
export const worksIn = (docs: Record<string, Doc>) =>
  (branches(docs).get('') ?? []).filter((d) => isWork(docs, d.id)).sort((a, b) => Number(!!a.finished) - Number(!!b.finished))
