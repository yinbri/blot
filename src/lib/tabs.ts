import { getState, ofWork, PLACE, update, type Place, type State, type Tab } from './store'
import { isWork } from './tree'
import { dayKey } from './utils'

/**
 * Tabs along the top of the window. Each is a place in the app and remembers where it was; only the one in front is
 * showing, and it follows the main pane wherever that goes.
 */
export const MAX_TABS = 12

const kindOf = { today: 'day', pages: 'page', plans: 'plan' } as const
type Noted = keyof typeof kindOf
const noted = (view: State['view']): view is Noted => view in kindOf

/** Where the main pane is now. */
export function placeOf(s: State): Place {
  if (s.view === 'board') return { view: s.view, id: s.boardFolder }
  if (ofWork(s.view)) return { view: s.view, id: s.workId }
  if (s.view === 'session') return { view: s.view, id: s.sessionId }
  if (s.view === 'council') return { view: s.view, id: s.councilId }
  if (noted(s.view)) return { view: s.view, id: s[PLACE[kindOf[s.view]][1]] }
  return { view: s.view, id: '' }
}
/** Pages and folders can be deleted after you leave them. */
export function exists(s: State, { view, id }: Place) {
  if (view === 'board') return !id || s.folders.some((f) => f.id === id)
  if (ofWork(view)) return isWork(s.docs, id)
  // No id is the page where a new council is set up.
  if (view === 'council') return !id || s.councils.some((c) => c.id === id)
  return !noted(view) || !id || !!s.docs[id]
}
export const samePlace = (a: Place, b: Place) => a.view === b.view && a.id === b.id

/** What to change so the main pane shows a place. */
export function toPlace(s: State, { view, id }: Place): Partial<State> {
  const open =
    view === 'board'
      ? { boardFolder: id }
      : ofWork(view)
        ? { workId: id }
        : view === 'session'
          ? { sessionId: id }
          : view === 'council'
            ? { councilId: id }
            : noted(view)
              ? { [PLACE[kindOf[view]][1]]: id }
              : {}
  return { ...open, view, split: s.split === view ? null : s.split }
}

const today = (s: State): Place => ({ view: 'today', id: s.docs[dayKey()] ? dayKey() : s.docId })
/** The tabs with the one in front brought up to date, ready for another to take its place. */
const settled = (s: State): Tab[] => s.tabs.map((t) => (t.id === s.tab ? { ...t, place: placeOf(s) } : t))
/** One change, so the arrows never see a half-made move. */
const front = (s: State, tabs: Tab[], id: string): Partial<State> => {
  const tab = tabs.find((t) => t.id === id)!
  return { tabs, tab: id, ...toPlace(s, exists(s, tab.place) ? tab.place : today(s)) }
}

export function switchTab(id: string) {
  update((s) => (id === s.tab || !s.tabs.some((t) => t.id === id) ? {} : front(s, settled(s), id)))
}
/** A new tab after the one in front, on today unless told where. */
export function newTab(place?: Place) {
  update((s) => {
    if (s.tabs.length >= MAX_TABS) return {}
    const id = `tab-${Date.now().toString(36)}`
    const tabs = settled(s)
    const at = tabs.findIndex((t) => t.id === s.tab)
    return front(s, [...tabs.slice(0, at + 1), { id, place: place ?? today(s) }, ...tabs.slice(at + 1)], id)
  })
}
/** The only tab left has nothing to close but what's in it. */
export const canClose = (s: State) => s.tabs.length > 1 || !samePlace(placeOf(s), today(s))
/** Closing the tab in front shows its neighbour: the one after, else the one before. The last tab stays, and goes back to today. */
export function closeTab(id: string) {
  update((s) => {
    const at = s.tabs.findIndex((t) => t.id === id)
    if (at < 0) return {}
    if (s.tabs.length < 2) return toPlace(s, today(s))
    const tabs = settled(s).filter((t) => t.id !== id)
    return id === s.tab ? front(s, tabs, tabs[Math.min(at, tabs.length - 1)].id) : { tabs }
  })
}
/** Opens something in a tab of its own: `open` goes there as it would in this one. */
export function inNewTab(open: () => void, after?: () => void) {
  if (getState().tabs.length >= MAX_TABS) return open()
  newTab()
  open()
  after?.()
}
