import { toast } from 'sonner'
import { getState, openDoc, patchDoc, update, type Doc } from './store'

type Docs = Record<string, Doc>

/** The page a page sits in, or '' at the top. A missing page or a loop also counts as the top, so nothing can get lost. */
export function parentOf(docs: Docs, id: string): string {
  const parent = docs[id]?.parent
  if (!parent || !docs[parent] || docs[parent].kind === 'day') return ''
  const seen = new Set<string>()
  for (let at: string | undefined = parent; at && docs[at] && !seen.has(at); at = docs[at].parent) {
    if (at === id) return ''
    seen.add(at)
  }
  return parent
}

/** A piece of work is a page at the top of the list: one you made as work, or one with a plan in it. */
export function isWork(docs: Docs, id: string): boolean {
  const doc = docs[id]
  if (doc?.kind !== 'page' || parentOf(docs, id)) return false
  return doc.work ?? Object.values(docs).some((d) => d.kind === 'plan' && d.parent === id)
}
/** The piece of work a page or plan belongs to, or ''. */
export function workOf(docs: Docs, id: string): string {
  if (!docs[id] || docs[id].kind === 'day') return ''
  const top = above(docs, id)[0]?.id ?? id
  return isWork(docs, top) ? top : ''
}
/** Its plans, wherever they sit inside it. */
export const plansOf = (docs: Docs, work: string): Doc[] =>
  Object.values(docs)
    .filter((d) => d.kind === 'plan' && above(docs, d.id)[0]?.id === work)
    .sort((a, b) => a.id.localeCompare(b.id))

/** Every page and plan, by the page it sits in. New ones without a name come first. */
export function branches(docs: Docs): Map<string, Doc[]> {
  const map = new Map<string, Doc[]>()
  for (const doc of Object.values(docs)) {
    // A task's page is reached from its task, not from the list of notes.
    if (doc.kind === 'day' || doc.ticket) continue
    const parent = parentOf(docs, doc.id)
    map.set(parent, [...(map.get(parent) ?? []), doc])
  }
  for (const list of map.values())
    list.sort(
      (a, b) =>
        Number(!!a.title) - Number(!!b.title) || a.title.localeCompare(b.title, undefined, { numeric: true }) || a.id.localeCompare(b.id),
    )
  return map
}

/** The pages above this one, from the top down. */
export function above(docs: Docs, id: string): Doc[] {
  const trail: Doc[] = []
  for (let at = parentOf(docs, id); at && !trail.includes(docs[at]); at = parentOf(docs, at)) trail.unshift(docs[at])
  return trail
}

export const canMove = (docs: Docs, id: string, to: string) =>
  !!docs[id] &&
  docs[id].kind !== 'day' &&
  id !== to &&
  parentOf(docs, id) !== to &&
  (!to || (!!docs[to] && docs[to].kind !== 'day' && !above(docs, to).some((d) => d.id === id)))

export function moveDoc(id: string, to: string) {
  const { docs } = getState()
  if (!canMove(docs, id, to)) return
  const before = docs[id].parent
  const home = workOf(docs, id)
  if (home && home !== id) patchDoc(home, { work: true })
  patchDoc(id, { parent: to || undefined })
  if (to) unfold(to)
  toast(to ? `Moved into ${docs[to].title || 'Untitled'}` : 'Moved to the top', {
    action: { label: 'Undo', onClick: () => patchDoc(id, { parent: before }) },
  })
}

export const unfold = (...ids: string[]) =>
  update((s) => (ids.every((id) => s.treeOpen.includes(id)) ? {} : { treeOpen: [...new Set([...s.treeOpen, ...ids])] }))
export const fold = (id: string) => update((s) => ({ treeOpen: s.treeOpen.filter((x) => x !== id) }))

/** Opens a page's name for typing, once it's on screen. */
export function rename(id: string) {
  openDoc(id)
  setTimeout(() => document.querySelector<HTMLTextAreaElement>('.pane:first-child .note-title')?.select(), 120)
}
