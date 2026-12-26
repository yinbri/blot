import { useSyncExternalStore } from 'react'
import { getState, ofWork, PLACE, subscribe, update, type State } from './store'
import { isWork } from './tree'

/** Where the main pane has been this session, for the back and forward arrows. */
type Stop = { view: State['view']; id: string }
let stops: Stop[] = []
let at = -1
let can = { back: false, forward: false }
let watching = false
const listeners = new Set<() => void>()

const kindOf = { today: 'day', pages: 'page', plans: 'plan' } as const
function here(s: State): Stop {
  if (s.view === 'board') return { view: s.view, id: s.boardFolder }
  if (ofWork(s.view)) return { view: s.view, id: s.workId }
  if (s.view === 'tasks' || s.view === 'decisions') return { view: s.view, id: '' }
  return { view: s.view, id: s[PLACE[kindOf[s.view]][1]] }
}
/** Pages and folders can be deleted after you leave them. */
function exists({ view, id }: Stop) {
  const s = getState()
  if (view === 'board') return !id || s.folders.some((f) => f.id === id)
  if (ofWork(view)) return isWork(s.docs, id)
  return view === 'tasks' || view === 'decisions' || !id || !!s.docs[id]
}
const same = (a: Stop, b: Stop) => a.view === b.view && a.id === b.id
const next = (way: 1 | -1) => {
  const now = here(getState())
  let i = at + way
  while (stops[i] && (!exists(stops[i]) || same(stops[i], now))) i += way
  return stops[i] ? i : -1
}
function refresh() {
  const back = next(-1) >= 0
  const forward = next(1) >= 0
  if (back === can.back && forward === can.forward) return
  can = { back, forward }
  listeners.forEach((l) => l())
}
function note() {
  const now = here(getState())
  if (!stops[at] || !same(stops[at], now)) {
    stops = [...stops.slice(0, at + 1), now].slice(-100)
    at = stops.length - 1
  }
  refresh()
}
export function travel(way: 1 | -1) {
  const i = next(way)
  if (i < 0) return
  at = i
  const { view, id } = stops[i]
  const place =
    view === 'board'
      ? { boardFolder: id }
      : ofWork(view)
        ? { workId: id }
        : view === 'tasks' || view === 'decisions'
          ? {}
          : { [PLACE[kindOf[view]][1]]: id }
  update((s) => ({ ...place, view, split: s.split === view ? null : s.split }))
}
export const useTravel = () =>
  useSyncExternalStore(
    (l) => {
      if (!watching) {
        watching = true
        subscribe(note)
        note()
      }
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => can,
  )
