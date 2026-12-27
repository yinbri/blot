/* Which panes are open beside a session, and which is in front. Kept apart from the panel so the thread can ask for one. */

export type PaneId = 'blot' | 'changes' | 'files' | 'details'
export type Tabs = { open: PaneId[]; at: PaneId | 'new' }
const KEY = 'blot.session.panes'
const KNOWN: PaneId[] = ['blot', 'changes', 'files', 'details']
const first: Tabs = { open: ['blot', 'changes'], at: 'blot' }

export const savedTabs = (): Tabs => {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? '') as Tabs
    const open = t.open.filter((id) => KNOWN.includes(id))
    return { open: open.includes('blot') ? open : ['blot', ...open], at: t.at === 'new' || open.includes(t.at) ? t.at : 'blot' }
  } catch {
    return first
  }
}
export const saveTabs = (tabs: Tabs) => localStorage.setItem(KEY, JSON.stringify(tabs))

/** Brings a pane to the front. It's saved first, so a panel that's only now opening starts on it too. */
export function showPane(id: PaneId) {
  const was = savedTabs()
  saveTabs({ open: was.open.includes(id) ? was.open : [...was.open, id], at: id })
  window.dispatchEvent(new Event('blot:pane'))
}
