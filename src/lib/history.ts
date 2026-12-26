import { useSyncExternalStore } from 'react'
import { getState, subscribe, update, type Place } from './store'
import { exists, inNewTab, placeOf, samePlace, toPlace } from './tabs'

/** Where each tab's main pane has been this session, for the back and forward arrows. */
type Stack = { stops: Place[]; at: number }
const stacks = new Map<string, Stack>()
let can = { back: false, forward: false }
let watching = false
const listeners = new Set<() => void>()

const stack = () => {
  const id = getState().tab
  if (!stacks.has(id)) stacks.set(id, { stops: [], at: -1 })
  return stacks.get(id)!
}
const next = (way: 1 | -1) => {
  const s = getState()
  const { stops, at } = stack()
  const now = placeOf(s)
  let i = at + way
  while (stops[i] && (!exists(s, stops[i]) || samePlace(stops[i], now))) i += way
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
  const s = getState()
  // A closed tab takes its history with it.
  for (const id of stacks.keys()) if (!s.tabs.some((t) => t.id === id)) stacks.delete(id)
  const mine = stack()
  const now = placeOf(s)
  if (!mine.stops[mine.at] || !samePlace(mine.stops[mine.at], now)) {
    mine.stops = [...mine.stops.slice(0, mine.at + 1), now].slice(-100)
    mine.at = mine.stops.length - 1
  }
  refresh()
}
export function travel(way: 1 | -1) {
  const i = next(way)
  if (i < 0) return
  const mine = stack()
  mine.at = i
  update((s) => toPlace(s, mine.stops[i]))
}
/** Starts the tab in front again from where it is, so a page opened in a new tab has nothing behind it. */
function forget() {
  stacks.delete(getState().tab)
  if (watching) note()
}
/** Opens something in a tab of its own. */
export const openInTab = (open: () => void) => inNewTab(open, forget)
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
