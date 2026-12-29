import { tidyNotes, type Notes } from './notes'
import { get, set } from 'idb-keyval'
import { toast } from 'sonner'
import { useSyncExternalStore } from 'react'
import type { Drawing } from './drawing'
import { desktop, type Changes, type Loaded } from './desktop'
import { fromMarkdown, keptWhole, toMarkdown } from './markdown'
import { seed } from './seed'
import { branches, isWork, parentOf, plansOf, unfold, workOf } from './tree'
import { dayKey, uid } from './utils'

/** 'board' is Inspiration, everything you've kept. 'refs' is the board of one piece of work. */
export type View = 'today' | 'pages' | 'plans' | 'board' | 'refs' | 'drawing' | 'tasks'
const VIEWS: readonly string[] = ['today', 'pages', 'plans', 'board', 'refs', 'drawing', 'tasks'] satisfies View[]
/** Views of the piece of work opened last, which have no page of their own. */
export const ofWork = (v: View) => v === 'refs' || v === 'drawing'
export type Status = 'idea' | 'next' | 'doing' | 'done'
export type Source = { docId: string; traceId: string; quote: string }
export type Doc = {
  id: string
  kind: 'day' | 'page' | 'plan'
  title: string
  html: string
  updated: number
  mono?: boolean
  small?: boolean
  wide?: boolean
  /** The page it sits in. */
  parent?: string
  /** An emoji. */
  icon?: string
  /** A piece of work, with its own board and drawing. Unset, a page with a plan in it counts as one. */
  work?: boolean
  /** The task this page belongs to, when it is a task's own page. */
  ticket?: string
  finished?: boolean
  /** On hold, or dropped. Finished and active are told from `finished`. */
  status?: 'hold' | 'dropped'
  /** Who wrote it, when it wasn't you: an agent of yours working outside Blot. */
  by?: string
}
export type Task = {
  id: string
  title: string
  status: Status
  source?: Source
  /** Its ticket number, which it keeps for good. */
  n?: number
  priority?: 'urgent' | 'high' | 'medium' | 'low'
  /** The note that is this task's own page, once it has been opened. */
  page?: string
  /** A plain task unless said otherwise. */
  kind?: 'task' | 'bug' | 'feature'
  /** Who added it, when it wasn't you. */
  by?: string
}
export type Decision = { id: string; title: string; why: string; rejected: string; source?: Source; by?: string }
export type SketchKind = 'thread' | 'cards' | 'form' | 'halftone' | 'rings' | 'waves' | 'poster' | 'stairs' | 'letters' | 'faces'
export type Folder = { id: string; name: string; about?: string; pinned?: boolean }
export type BoardLook = 'small' | 'medium' | 'large' | 'free'
export type BoardSort = 'newest' | 'oldest' | 'name'
export type BoardItem = {
  id: string
  /** Where it sits on the free canvas. The grid ignores these. */
  x: number
  y: number
  w: number
  text: string
  about?: string
  tags?: string[]
  folder?: string
  /** The pieces of work whose boards it's on. */
  on?: string[]
  /** Where it sits on each of those boards, if it was moved there. */
  at?: Record<string, { x: number; y: number }>
  added?: number
  colors?: string[]
  size?: [number, number]
} & (
  | { type: 'note' }
  | {
      type: 'link'
      url: string
      /** A picture of it. */ src?: string
      /** Its own words, written by whoever made it. */ said?: string
      by?: string
    }
  | { type: 'image'; src: string }
  | { type: 'sketch'; sketch: SketchKind }
)
export type Context = {
  id: string
  label: string
  source?: Source
  itemIds?: string[]
  /** A picture added from your computer. */ src?: string
  /** The words of a file. */ text?: string
}
/** Something Blot suggests. Nothing happens until you say so. */
export type Suggestion = { id: string; state: 'open' | 'done' | 'no'; kind: 'mobbin'; query: string; platform: 'web' | 'ios' }
export type Message = {
  id: string
  from: 'me' | 'blot'
  text: string
  context?: Context[]
  sources?: Source[]
  proposal?: { title: string; source?: Source; state: 'open' | 'added' | 'dismissed' }
  /** A clean up you used, with your note as it was, so you can always go back. */
  tidy?: { docId: string; before: string; at: number; back?: boolean }
  /** Points about a note. They stay here and never go into it. */
  points?: {
    docId: string
    list: { id: string; kind: 'question' | 'gap' | 'risk' | 'idea'; text: string; quote: string; done?: boolean }[]
    saved?: string
  }
  /** The piece of work whose chat it's in. Everything else shares one. */
  work?: string
  /** Left by a session, from when Blot ran them. Not shown. */
  run?: string
  suggest?: Suggestion[]
  /** What it changed in the drawing, in words. */
  drew?: string
  /** What a button asked for, so it can be asked again. */
  act?: { what: 'tidy' | 'feedback'; docId: string }
  failed?: boolean
}
/** Somewhere the main pane can be: a view, and the note, work or folder open in it. */
export type Place = { view: View; id: string }
/** A tab remembers where it was. The one in front follows the main pane, so its place is only read once you leave it. */
export type Tab = { id: string; place: Place }
export type State = {
  view: View
  split: View | null
  tabs: Tab[]
  /** The tab in front. */
  tab: string
  docId: string
  pageId: string
  planId: string
  /** The piece of work opened last. Its board can stay open beside something else. */
  workId: string
  docs: Record<string, Doc>
  board: BoardItem[]
  folders: Folder[]
  /** One for each piece of work, by its id. */
  drawings: Record<string, Drawing>
  boardFolder: string
  boardLook: BoardLook
  boardSort: BoardSort
  /** The reference open in the viewer. */
  boardOpen: string | null
  /** The task whose page is open in Tasks, or '' for the list. */
  taskOpen: string
  /** When notes last arrived from another tab, so open pages show them. */
  synced?: number
  /** Pages unfolded in the sidebar, and 'finished' when that list is. */
  treeOpen: string[]
  tasks: Task[]
  decisions: Decision[]
  messages: Message[]
  context: Context[]
  askOpen: boolean
  navOpen: boolean
  navWidth: number
  askWidth: number
  theme: 'light' | 'dark'
  notes: Notes
}

/** What a drag from a board carries. */
export const CARDS = 'application/x-board-items'

const KEY = 'workspace/v1'
let state: State = seed()
const listeners = new Set<() => void>()
let saving = 0

/** Make sure today has a page, and open on it. */
function openToday(s: State): State {
  const id = dayKey()
  const docs = s.docs[id] ? s.docs : { ...s.docs, [id]: { id, kind: 'day' as const, title: '', html: '', updated: Date.now() } }
  // The page left open may not be in this project, or may have been deleted elsewhere.
  const open = (kind: Doc['kind'], wanted: string) =>
    docs[wanted]?.kind === kind
      ? wanted
      : (Object.values(docs)
          .filter((d) => d.kind === kind && !d.ticket)
          .sort((a, b) => b.updated - a.updated)[0]?.id ?? '')
  // Saved before tabs existed, or saved oddly: one tab, on today. A tab on a page the app no longer has is dropped.
  const saved = Array.isArray(s.tabs) ? s.tabs.filter((t) => VIEWS.includes(t?.place?.view)) : []
  const tabs = saved.length ? saved : [{ id: 'tab-1', place: { view: 'today' as const, id } }]
  return {
    ...s,
    docs,
    tabs,
    tab: tabs.some((t) => t.id === s.tab) ? s.tab : tabs[0].id,
    docId: id,
    pageId: open('page', s.pageId),
    planId: open('plan', s.planId),
    workId: isWork(docs, s.workId) ? s.workId : '',
    view: 'today',
    split: null,
    context: [],
    boardOpen: null,
    taskOpen: '',
  }
}

/** Boards saved before folders existed: file the examples, and leave anything else alone. */
function withFolders(saved: State): State {
  if (saved.folders) return saved
  const { board, folders } = seed()
  const example = new Map(board.map((b) => [b.id, b]))
  const mine = (saved.board ?? []).map((b) => (example.has(b.id) ? { ...example.get(b.id)!, ...b } : b) as BoardItem)
  const untouched = mine.length === 6 && mine.every((b) => example.has(b.id))
  return { ...saved, folders, board: untouched ? [...mine, ...board.filter((b) => !mine.some((m) => m.id === b.id))] : mine }
}

/** What you made, as opposed to how this window happens to be arranged. */
const CONTENT = ['docs', 'board', 'folders', 'drawings', 'tasks', 'decisions', 'messages'] as const
let stored: State | null = null
let unsaved = false
/** Set when saved notes exist but couldn't be read, so the examples never replace them. */
let unread = false
/** The project folder this window opened. Only in the desktop app. */
export let project: Loaded | null = null
const otherTabs = desktop || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(KEY)

const CHARCOAL = 'workspace/charcoal'
export async function load() {
  try {
    if (desktop) await loadProject(desktop.load)
    else {
      const saved = await get<State>(KEY)
      if (saved) state = openToday({ ...seed(), ...withFolders(saved) })
      stored = state
    }
  } catch (e) {
    unread = true
    if (desktop) state = openToday({ ...seed(), ...EMPTY, theme: project?.view.theme ?? 'dark' })
    const why = desktop ? String((e as Error).message).replace(/^.*?Error: /, '') + '. ' : ''
    setTimeout(
      () =>
        toast.error("Your notes couldn't be opened", {
          description: `${why}Nothing you write will be saved in this window.`,
          duration: Infinity,
        }),
      500,
    )
  }
  if (innerWidth < 1100) state = { ...state, askOpen: false }
  // The charcoal look arrived later, so everyone starts on it once. After that the theme is theirs to change.
  if (!localStorage.getItem(CHARCOAL)) {
    localStorage.setItem(CHARCOAL, '1')
    state = { ...state, theme: 'dark' }
  }
  // A project's numbers start from what it holds, not from the project that was open before.
  highest = 0
  state = { ...state, notes: tidyNotes(state.notes), tasks: numbered(taken(state.tasks)) }
  // The panels got slimmer. Only widths nobody had changed follow.
  if (state.askWidth === 372) state = { ...state, askWidth: 320 }
  if (state.navWidth === 272) state = { ...state, navWidth: 248 }
  // The sidebar gained a rail of spaces down its left.
  if (state.navWidth === 248) state = { ...state, navWidth: 304 }
  document.documentElement.classList.toggle('dark', state.theme === 'dark')
}

const EMPTY = { docs: {}, board: [], folders: [], drawings: {}, tasks: [], decisions: [], messages: [] }
async function loadProject(read: () => Promise<Loaded>) {
  project = await read()
  const { view, examples, missing, problem } = project
  if (problem) throw new Error(problem)
  // Notes kept as markdown become what the editor works in. A note left as HTML is untouched.
  const content = project.content && {
    ...project.content,
    docs: Object.fromEntries(
      Object.entries(project.content.docs).map(([id, d]) => {
        const { md, ...doc } = d as Doc & { md?: string }
        return [id, typeof md === 'string' ? { ...doc, html: fromMarkdown(md) } : doc]
      }),
    ),
  }
  // Only the first project ever starts with the examples.
  state = openToday({ ...seed(), ...(examples && !content ? {} : EMPTY), ...view, ...content })
  if (content) stored = state
  else unsaved = true
  if (missing)
    setTimeout(
      () =>
        toast.error(missing === 1 ? 'A picture is missing' : `${missing} pictures are missing`, {
          description: 'They’re no longer in this project’s Pictures folder.',
        }),
      500,
    )
}

/** Just what differs from the files, so saving a sentence doesn't rewrite the board. */
function changesFor(now: State): Changes {
  const changes: Changes = {
    docs: Object.values(now.docs)
      .filter((d) => stored?.docs[d.id] !== d)
      .map((d) => (project?.markdown ? { ...d, md: toMarkdown(d.html) } : d)),
    gone: Object.keys(stored?.docs ?? {}).filter((id) => !now.docs[id]),
    view: Object.fromEntries(Object.entries(now).filter(([k]) => !(CONTENT as readonly string[]).includes(k))),
  }
  // The board and its folders share a file.
  if (now.board !== stored?.board || now.folders !== stored?.folders) Object.assign(changes, { board: now.board, folders: now.folders })
  const drawn = Object.entries(now.drawings).filter(([id, d]) => stored?.drawings[id] !== d)
  if (drawn.length) changes.drawings = Object.fromEntries(drawn)
  for (const k of ['tasks', 'decisions', 'messages'] as const) if (now[k] !== stored?.[k]) Object.assign(changes, { [k]: now[k] })
  return changes
}

/**
 * Changes how this project's notes are kept on disk, and writes every note again that way. Going to markdown,
 * each note's HTML file is kept in "Before markdown". Gives how many notes had to stay as HTML inside their file.
 */
export async function keepNotesAs(format: 'markdown' | 'html') {
  if (!desktop || !project || !(await saveBefore())) return null
  await desktop.project('format', format)
  project = { ...project, markdown: format === 'markdown' }
  // Every note counts as changed, so each is written again.
  if (stored) stored = { ...stored, docs: {} }
  unsaved = true
  await save()
  const notes = Object.values(state.docs)
  return { notes: notes.length, whole: format === 'markdown' ? notes.filter((d) => keptWhole(toMarkdown(d.html))).length : 0 }
}

/** Finishes saving before the window moves to another project. */
export async function saveBefore() {
  await save()
  return !unsaved || unread
}

export function update(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  unsaved = true
  listeners.forEach((l) => l())
  clearTimeout(saving)
  saving = window.setTimeout(save, 300)
}
async function save() {
  // Without the check, closing an old tab would put its old notes back over newer ones.
  if (!unsaved || unread) return
  unsaved = false
  const now = state
  try {
    if (desktop) await desktop.save(project!.token, changesFor(now))
    else await set(KEY, now)
    if (CONTENT.some((k) => now[k] !== stored?.[k])) otherTabs?.postMessage('saved')
    stored = now
  } catch (e) {
    unsaved = true
    const why = desktop ? String((e as Error).message).replace(/^.*?Error: /, '') : 'This browser may be out of space.'
    toast.error("Your last change wasn't saved", {
      id: 'save',
      description: `${why} Copy anything you need before closing.`,
      duration: Infinity,
    })
  }
}
addEventListener('pagehide', () => {
  if (!desktop) return void save()
  if (!unsaved || unread || !project) return
  unsaved = false
  desktop.saveNow(project.token, changesFor(state))
})

/** Another tab saved: take its notes, but leave this window arranged as it is. */
otherTabs?.addEventListener('message', async () => {
  if (unsaved) return
  const saved = await get<State>(KEY).catch(() => null)
  if (!saved || unsaved) return
  const content = Object.fromEntries(CONTENT.map((k) => [k, saved[k]])) as Pick<State, (typeof CONTENT)[number]>
  stored = state = { ...state, ...content, synced: Date.now() }
  taken(state.tasks)
  listeners.forEach((l) => l())
})

export const getState = () => state
export const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
/** Select stored values only; build derived ones in the component. */
export const useStore = <T>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state))

export const patchIn = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>) =>
  list.map((x) => (x.id === id ? { ...x, ...patch } : x))

export const go = (view: View) =>
  update((s) => ({ view, split: s.split === view ? null : s.split, ...(view === 'tasks' && s.view === 'tasks' && { taskOpen: '' }) }))

/** Where each kind of note opens, and which one is open there. */
export const PLACE = { day: ['today', 'docId'], page: ['pages', 'pageId'], plan: ['plans', 'planId'] } as const

/** Today's page. It's made when the app opens, but the app can stay open past midnight, so it's made here too. */
export function openDay() {
  const id = dayKey()
  if (!state.docs[id])
    update((s) => ({ docs: { ...s.docs, [id]: { id, kind: 'day' as const, title: '', html: '', updated: Date.now() } } }))
  openDoc(id)
}

export function openDoc(id: string) {
  const doc = state.docs[id]
  if (!doc) return
  // A task's page opens where its task is.
  if (doc.ticket && state.tasks.some((t) => t.id === doc.ticket)) return openTicket(doc.ticket)
  const [view, open] = PLACE[doc.kind]
  update((s) => {
    const work = workOf(s.docs, id)
    // Anything open beside it follows along to the same piece of work.
    const along = work && {
      workId: work,
      ...(doc.kind === 'page' && !(s.planId && workOf(s.docs, s.planId) === work) && { planId: plansOf(s.docs, work)[0]?.id ?? '' }),
    }
    return { ...along, [open]: id, view, split: s.split === view ? null : s.split }
  })
}

/** Adds a page without leaving the current one. */
export function createPage(from: Partial<Doc> = {}) {
  const kind = from.kind ?? 'page'
  const id = `${kind}-${uid()}`
  update((s) => ({ docs: { ...s.docs, [id]: { title: '', html: '', ...from, id, kind, updated: Date.now() } } }))
  return id
}
export const newPage = () => openDoc(createPage())
export function newInside(parent: string) {
  const id = createPage({ parent })
  unfold(parent)
  openDoc(id)
}

export function duplicatePage(id: string) {
  const doc = state.docs[id]
  if (doc)
    openDoc(
      createPage({ ...doc, work: isWork(state.docs, id) || undefined, finished: undefined, title: `${doc.title || 'Untitled'} copy` }),
    )
}

/** The page goes; pages inside it move up a level. */
export function deletePage(id: string) {
  const { [id]: gone, ...docs } = state.docs
  if (!gone) return
  const up = parentOf(state.docs, id) || undefined
  const inside = (branches(state.docs).get(id) ?? []).map((d) => d.id)
  const work = workOf(state.docs, id)
  for (const child of inside) docs[child] = { ...docs[child], parent: up }
  // Losing its only plan doesn't stop something being a piece of work.
  if (work && work !== id) docs[work] = { ...docs[work], work: true }
  const [view, current] = PLACE[gone.kind]
  const wasOpen = state[current] === id
  const unfolded = state.treeOpen.includes(id)
  update((s) => ({ docs, treeOpen: s.treeOpen.filter((x) => x !== id) }))
  if (wasOpen) {
    update({
      [current]:
        gone.kind === 'plan' && work
          ? (plansOf(docs, work)[0]?.id ?? '')
          : (Object.values(docs)
              .filter((d) => d.kind === gone.kind && !d.ticket)
              .sort((a, b) => b.updated - a.updated)[0]?.id ?? ''),
    })
    if (up && state.view === view) openDoc(up)
  }
  // Its board has nothing left to belong to.
  if (work === id)
    update((s) => ({ workId: '', view: ofWork(s.view) ? 'today' : s.view, split: s.split && ofWork(s.split) ? null : s.split }))
  toast(gone.kind === 'plan' ? 'Plan deleted' : 'Page deleted', {
    description: inside.length ? `${inside.length === 1 ? 'The page' : `The ${inside.length} pages`} inside moved up a level.` : undefined,
    action: {
      label: 'Undo',
      onClick: () => {
        update((s) => {
          const back = { ...s.docs, [id]: gone }
          for (const child of inside) if (back[child] && back[child].parent === up) back[child] = { ...back[child], parent: id }
          return { docs: back }
        })
        if (unfolded) unfold(id)
        openDoc(id)
      },
    },
  })
}

/** For how a page looks; doesn't count as an edit. */
export const patchDoc = (id: string, patch: Partial<Doc>) =>
  update((s) => (s.docs[id] ? { docs: { ...s.docs, [id]: { ...s.docs[id], ...patch } } } : {}))

export const addWhere = (on: string[] | undefined, work: string) => [...new Set([...(on ?? []), work])]

type NewItem = BoardItem extends infer I
  ? I extends BoardItem
    ? Omit<I, 'id' | 'x' | 'y' | 'added'> & { x?: number; y?: number }
    : never
  : never
export function addToBoard(items: NewItem[]) {
  const now = Date.now()
  const made = items.map((item, i) => {
    const n = state.board.length + i
    return { x: 640 + (n % 4) * 270, y: 800 + (Math.floor(n / 4) % 3) * 110, ...item, id: uid(), added: now + i } as BoardItem
  })
  update((s) => ({ board: [...s.board, ...made] }))
  return made.map((m) => m.id)
}

export function removeFromBoard(ids: string[]) {
  const gone = state.board.filter((b) => ids.includes(b.id))
  if (!gone.length) return
  update((s) => ({
    board: s.board.filter((b) => !ids.includes(b.id)),
    boardOpen: s.boardOpen && ids.includes(s.boardOpen) ? null : s.boardOpen,
  }))
  toast(gone.length === 1 ? 'Item removed' : `${gone.length} items removed`, {
    action: { label: 'Undo', onClick: () => update((s) => ({ board: [...s.board, ...gone] })) },
  })
}

export function fileInto(ids: string[], folder: string) {
  const before = new Map(state.board.map((b) => [b.id, b.folder]))
  update((s) => ({ board: s.board.map((b) => (ids.includes(b.id) ? { ...b, folder: folder || undefined } : b)) }))
  const name = state.folders.find((f) => f.id === folder)?.name
  toast(name ? `Moved to ${name}` : 'Taken out of its folder', {
    action: {
      label: 'Undo',
      onClick: () => update((s) => ({ board: s.board.map((b) => (ids.includes(b.id) ? { ...b, folder: before.get(b.id) } : b)) })),
    },
  })
}

export function newFolder(name = '') {
  const id = `folder-${uid()}`
  update((s) => ({ folders: [...s.folders, { id, name }], boardFolder: id }))
  return id
}

/** The folder goes; what was in it stays on the board. */
export function deleteFolder(id: string) {
  const { folders, board } = state
  const inside = new Set(board.filter((b) => b.folder === id).map((b) => b.id))
  const folder = folders.find((f) => f.id === id)
  if (!folder) return
  update({
    folders: folders.filter((f) => f.id !== id),
    boardFolder: '',
    board: board.map((b) => (inside.has(b.id) ? { ...b, folder: undefined } : b)),
  })
  toast('Folder deleted', {
    description: inside.size ? 'Everything in it is still on the board.' : undefined,
    action: {
      label: 'Undo',
      onClick: () =>
        update((s) => ({
          folders: [...s.folders, folder],
          boardFolder: id,
          board: s.board.map((b) => (inside.has(b.id) ? { ...b, folder: id } : b)),
        })),
    },
  })
}

export const openFolder = (id: string) => {
  update({ boardFolder: id })
  if (state.split !== 'board') go('board')
}

/**
 * The highest ticket number this window has seen, in the list or given out. A ticket that was moved or removed can
 * still be put back with Undo, so its number stays taken even while it's missing from the list.
 */
let highest = 0
/** Notes the numbers in a list as taken, whether they were given out here or came with the project. */
function taken(tasks: Task[]) {
  highest = tasks.reduce((most, t) => Math.max(most, t.n ?? 0), highest)
  return tasks
}
/** The next ticket number: one more than any this window has seen. */
const nextNumber = (tasks: Task[]) => (taken(tasks), ++highest)
/** Tasks made before tickets had numbers get them, oldest first. The list keeps the newest on top. */
function numbered(tasks: Task[]): Task[] {
  if (tasks.every((t) => t.n)) return tasks
  const given = new Map<string, number>()
  for (const t of [...tasks].reverse()) if (!t.n) given.set(t.id, nextNumber(tasks))
  return tasks.map((t) => (given.has(t.id) ? { ...t, n: given.get(t.id) } : t))
}

/** Every new task comes through here, so each gets its number as it's made. `by` is who added it, when it wasn't you. */
export function addTask(title: string, source?: Source, status: Status = 'next', by?: string) {
  const id = uid()
  update((s) => ({ tasks: [{ id, title, status, source, n: nextNumber(s.tasks), ...(by && { by }) }, ...s.tasks] }))
  return id
}

/** Opens a task as a page of its own. The page is a note, made the first time the task is opened. */
export function openTicket(id: string) {
  const task = state.tasks.find((t) => t.id === id)
  if (!task) return
  if (!task.page || !state.docs[task.page]) {
    const page = createPage({ ticket: id, title: task.title })
    update((s) => ({ tasks: patchIn(s.tasks, id, { page }) }))
  }
  update((s) => ({ view: 'tasks', taskOpen: id, split: s.split === 'tasks' ? null : s.split }))
}
/** A task and its page share one name. */
export const renameTask = (id: string, title: string) =>
  update((s) => {
    const page = s.tasks.find((t) => t.id === id)?.page
    return {
      tasks: patchIn(s.tasks, id, { title }),
      ...(page && s.docs[page] && { docs: { ...s.docs, [page]: { ...s.docs[page], title, updated: Date.now() } } }),
    }
  })
/** The task goes, and its page with it. */
export const removeTask = (id: string) =>
  update((s) => {
    const page = s.tasks.find((t) => t.id === id)?.page
    const { [page ?? '']: _gone, ...docs } = s.docs
    return { tasks: s.tasks.filter((t) => t.id !== id), docs, ...(s.taskOpen === id && { taskOpen: '' }) }
  })

export function addContext(c: Context) {
  update((s) => ({ askOpen: true, context: [...s.context.filter((x) => x.id !== c.id), c] }))
}

/** Open the page a thing came from and flash the exact words. */
export function showSource(source: Source) {
  openDoc(source.docId)
  if (innerWidth < 1100) update({ askOpen: false })
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-trace="${CSS.escape(source.traceId)}"]`)
    if (!el) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    // Animated rather than classed: the editor undoes any change to its own markup.
    const lit = { backgroundColor: 'var(--foreground)', color: 'var(--background)' }
    el.animate([lit, { ...lit, offset: 0.7 }, {}], { duration: 1800, easing: 'ease', id: 'found' })
  }, 180)
}
