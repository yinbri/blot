import {
  ChevronRight,
  CircleAlert,
  CircleCheckBig,
  CirclePause,
  CircleSlash,
  CopyPlus,
  CornerLeftUp,
  Download,
  Ellipsis,
  FolderInput,
  LoaderCircle,
  Moon,
  Palette,
  Pencil,
  PenLine,
  ListChecks,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Smile,
  SquarePlus,
  Sun,
  Target,
  Trash2,
  type LucideIcon,
  SquareTerminal,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { openAppearance } from '@/components/Appearance'
import { Brand } from '@/components/Brand'
import { pickIcon } from '@/components/IconPicker'
import {
  BoardIcon,
  CouncilIcon,
  DecisionsIcon,
  DocIcon,
  JournalIcon,
  PageIcon,
  Side,
  TasksIcon,
  WorkIcon,
  WriteIcon,
} from '@/components/icons'
import { ProjectMenu } from '@/components/ProjectMenu'
import { canRemove, RemoveDialog } from '@/components/session/Remove'
import { RulesDialog } from '@/components/run/dialogs'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { saveCopy } from '@/lib/copy'
import { desktop, keys } from '@/lib/desktop'
import { openInTab } from '@/lib/history'
import { glide, leave, swap } from '@/lib/motion'
import { newPlanInside } from '@/lib/plan'
import { useVisit } from '@/lib/outside'
import { attempt, useRuns, type Run } from '@/lib/runs'
import { useWorkStatus } from '@/lib/status'
import { besideQuick, isLive, openQuick, quickRuns, quickStatus } from '@/lib/sessions'
import { openSpace, spaceOf, type Space } from '@/lib/spaces'
import { Blot } from '@/components/blot/Blot'
import { ANIMALS, animalOf, inkOf } from '@/components/blot/sprite'
import { Columns2 } from 'lucide-react'
import { Arrows } from '@/components/Arrows'
import { Status } from '@/components/Status'
import {
  CARDS,
  deletePage,
  duplicatePage,
  getState,
  go,
  newInside,
  newPage,
  openDay,
  openDoc,
  openFolder,
  update,
  useStore,
  type Doc,
  type State,
  type View,
  ofWork,
} from '@/lib/store'
import { above, branches, canMove, fold, isWork, moveDoc, parentOf, plansOf, rename, unfold } from '@/lib/tree'
import { makeWork, newWork, openSide, plainNote, putOn, setStanding, standingOf, workHere } from '@/lib/work'

export const VIEWS: { id: View; label: string; Icon: LucideIcon; tone?: string }[] = [
  { id: 'today', label: 'Today', Icon: JournalIcon, tone: 'journal' },
  { id: 'board', label: 'Inspiration', Icon: BoardIcon, tone: 'board' },
  { id: 'pages', label: 'Notes', Icon: PageIcon },
  { id: 'plans', label: 'Plans', Icon: Target, tone: 'plan' },
  { id: 'tasks', label: 'Tasks', Icon: TasksIcon, tone: 'tasks' },
  { id: 'decisions', label: 'Decisions', Icon: DecisionsIcon, tone: 'decisions' },
  { id: 'session', label: 'New session', Icon: SquareTerminal },
  // Kept last: the lists below are picked out by where they sit.
  { id: 'council', label: 'Council', Icon: CouncilIcon, tone: 'council' },
]
/** A phone keeps these two as tabs. */
const PLACES = VIEWS.slice(0, 2)
const DOC = 'application/x-page'
/** How many sessions the sidebar lists before you ask for the rest. */
const FEW = 6
/** With Ctrl or ⌘ held, or the middle button, a row opens in a tab of its own. */
const aside = (e: MouseEvent) => e.ctrlKey || e.metaKey || e.button === 1
const visit = (e: MouseEvent, open: () => void) => (aside(e) ? openInTab(open) : open())
/** The row that's lit. A piece of work stays lit on its plan, board and sessions. */
const openRow = (s: State) => {
  const here = workHere(s)
  if (here && here.side !== 'note') {
    // A plan further down has its own row.
    const deep = here.side === 'plan' && s.planId && parentOf(s.docs, s.planId) !== here.id
    return deep ? s.planId : here.id
  }
  return s.view === 'pages' ? s.pageId : s.view === 'plans' ? s.planId : ''
}

/** Two places you always have, then your work, then loose notes. Shut, it takes no room at all. */
export function Sidebar({
  shown,
  over,
  onPicked,
  onSearch,
  onHide,
  onTheme,
  children,
}: {
  shown: boolean
  over: boolean
  onPicked: () => void
  onSearch: () => void
  onHide: () => void
  onTheme: () => void
  children?: ReactNode
}) {
  const view = useStore((s) => s.view)
  const space = useStore(spaceOf)
  const newSession = useStore((s) => s.view === 'session' && !s.sessionId)
  const tasks = useStore((s) => s.tasks.filter((t) => t.status !== 'done').length)
  const decisions = useStore((s) => s.decisions.length)
  const count: Partial<Record<View, number>> = { tasks, decisions }
  const place = (id: View) => () => (id === 'board' ? openFolder('') : id === 'today' ? openDay() : go(id))
  const row = ({ id, label, Icon, tone }: (typeof VIEWS)[number]) => (
    <li key={id}>
      <button
        className="nav-item"
        aria-current={view === id ? 'page' : undefined}
        onClick={(e) => visit(e, place(id))}
        onAuxClick={(e) => aside(e) && openInTab(place(id))}
      >
        {view === id && <motion.span layoutId="nav" className="nav-pill" transition={glide} />}
        <Icon data-tone={tone} /> <span>{label}</span>
        {!!count[id] && <em>{count[id]}</em>}
      </button>
    </li>
  )
  return (
    <nav
      className="nav"
      aria-label="Main"
      data-over={over || undefined}
      data-shut={!shown || undefined}
      inert={!shown}
      onClick={(e) => (e.target as Element).closest('.nav-scroll .nav-item:not([aria-expanded])') && onPicked()}
    >
      <div className="nav-in">
        {/* The window's top row here: you can drag the window by it. */}
        <div className="nav-strip">
          <span className="nav-mark">
            <Blot size={22} />
          </span>
          <b className="nav-name">Blot</b>
          <span className="nav-gap" />
          {!over && <Arrows className="nav-tool nav-arrow" />}
          {!over && (
            <button className="nav-tool" aria-label="Hide sidebar" title={`Hide sidebar  ${keys('⌘\\')}`} onClick={onHide}>
              <Side />
            </button>
          )}
        </div>
        <div className="nav-cols">
          <Rail space={space} tasks={tasks} onSearch={onSearch} onTheme={onTheme} />
          <div className="nav-col">
            <div className="nav-head">
              {/* The app's name is above; here it's the project, or on the web the space you're in. */}
              {desktop ? (
                <ProjectMenu />
              ) : (
                <p className="project">
                  <span>{SPACES.find((x) => x.id === space)?.label}</span>
                </p>
              )}
              <button className="nav-tool" aria-label="Search" title={`Search  ${keys('⌘K')}`} onClick={onSearch}>
                <Search />
              </button>
            </div>
            <div className="nav-scroll">
              {space === 'build' ? (
                <>
                  <ul className="views">
                    <li>
                      <button
                        className="nav-item"
                        aria-current={newSession ? 'page' : undefined}
                        onClick={(e) => visit(e, () => openQuick())}
                        onAuxClick={(e) => aside(e) && openInTab(() => openQuick())}
                      >
                        {newSession && <motion.span layoutId="nav" className="nav-pill" transition={glide} />}
                        <SquareTerminal /> <span>New session</span>
                      </button>
                    </li>
                    <li>
                      <button
                        className="nav-item"
                        title="Blot leads your agents. Ask it what they're doing"
                        onClick={() => update({ askOpen: true })}
                      >
                        <Blot size={18} /> <span>Blot</span>
                        <em>Lead</em>
                      </button>
                    </li>
                  </ul>
                  <Sessions />
                  <Lists part="work" />
                </>
              ) : space === 'track' ? (
                <ul className="views">{[...VIEWS.slice(4, 6), VIEWS[7]].map(row)}</ul>
              ) : (
                <>
                  <ul className="views">
                    <li>
                      <button className="nav-item" onClick={newPage}>
                        <WriteIcon /> <span>New note</span>
                        {desktop && <kbd>{keys('⌘N')}</kbd>}
                      </button>
                    </li>
                    {row(VIEWS[0])}
                  </ul>
                  <Lists part="notes" />
                </>
              )}
            </div>
          </div>
        </div>
        <Visiting />
      </div>
      {children}
    </nav>
  )
}

const SPACES: { id: Space; label: string; Icon: LucideIcon }[] = [
  { id: 'write', label: 'Write', Icon: PenLine },
  { id: 'build', label: 'Build', Icon: SquareTerminal },
  { id: 'track', label: 'Track', Icon: ListChecks },
  { id: 'board', label: 'Inspiration', Icon: BoardIcon },
]
/** The three jobs and the board, always in the same place. A mark says when one of them wants you. */
function Rail({ space, tasks, onSearch, onTheme }: { space: Space; tasks: number; onSearch: () => void; onTheme: () => void }) {
  const waiting = useRuns((s) => s.runs.filter((r) => r.status === 'asking').length)
  const working = useRuns((s) => s.runs.some((r) => r.status === 'running'))
  return (
    <div className="spaces" role="group" aria-label="Spaces">
      {SPACES.map(({ id, label, Icon }) => (
        <button
          key={id}
          className="space-item"
          data-space={id}
          aria-label={label}
          title={label}
          aria-current={space === id ? 'page' : undefined}
          onClick={() => openSpace(id)}
        >
          {space === id && <motion.span layoutId="rail" className="space-pill" transition={glide} />}
          <Icon />
          {id === 'build' && waiting > 0 && (
            <em data-tone="needs" aria-label={`${waiting} waiting for you`}>
              {waiting}
            </em>
          )}
          {id === 'build' && !waiting && working && <em data-tone="working" aria-label="An agent is working" />}
          {id === 'track' && tasks > 0 && <em aria-label={`${tasks} open tasks`}>{tasks}</em>}
        </button>
      ))}
      <span className="space-gap" />
      <button className="space-item" aria-label="Search" title={`Search  ${keys('⌘K')}`} onClick={onSearch}>
        <Search />
      </button>
      <SettingsMenu onTheme={onTheme} rail />
    </div>
  )
}

/** Sessions started without a plan, newest first, each saying how it stands. */
function Sessions() {
  const runs = useRuns((s) => s.runs)
  const every = useMemo(() => quickRuns(runs), [runs])
  const [all, setAll] = useState(false)
  const [removing, setRemoving] = useState('')
  const gone = every.find((r) => r.id === removing)
  const here = useStore((s) => (s.view === 'session' ? s.sessionId : ''))
  if (!every.length) return null
  // The latest few, and always the one that's open.
  const list = all ? every : every.filter((r, i) => i < FEW || r.id === here)
  return (
    <section className="nav-pages" aria-label="Sessions">
      <div className="nav-line nav-title">
        <h2>Sessions</h2>
        <button className="nav-tool line-tool" aria-label="New session" title="New session" onClick={() => openQuick()}>
          <Plus />
        </button>
      </div>
      <ul>
        {list.map((r) => (
          <li key={r.id}>
            <div className="nav-line row">
              <button
                className="nav-item nav-session"
                title={r.title}
                aria-current={r.id === here ? 'page' : undefined}
                onClick={(e) => visit(e, () => openQuick(r.id))}
                onAuxClick={(e) => aside(e) && openInTab(() => openQuick(r.id))}
              >
                <Blot size={17} kind={animalOf(r.kind)} ink={inkOf(r.jobs?.write?.provider)} mood={isLive(r) ? 'thinking' : 'idle'} />{' '}
                <span>{r.title}</span>
                <Status status={quickStatus(r, true)} />
              </button>
              <div className="row-tools">
                <SessionMenu run={r} onRemove={() => setRemoving(r.id)} />
              </div>
            </div>
            {/* Who it has working for it right now. */}
            {isLive(r) && r.agents?.some((a) => a.status === 'working') && (
              <ul className="nav-subs" aria-label={`Subagents of ${r.title}`}>
                {r.agents
                  .filter((a) => a.status === 'working')
                  .slice(0, 4)
                  .map((a) => (
                    <li key={a.id}>
                      <button className="nav-item nav-sub" title={a.title} onClick={(e) => visit(e, () => openQuick(r.id))}>
                        <Blot
                          size={13}
                          kind={ANIMALS[[...a.id].reduce((n, c) => n + c.charCodeAt(0), 0) % ANIMALS.length]}
                          ink={inkOf(r.jobs?.write?.provider)}
                          mood="thinking"
                        />{' '}
                        <span>{a.title ?? 'Subagent'}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {every.length > list.length || (all && every.length > FEW) ? (
        <button className="nav-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${every.length - list.length} more`}
        </button>
      ) : null}
      {gone && <RemoveDialog run={gone} open onOpenChange={() => setRemoving('')} />}
    </section>
  )
}

function SessionMenu({ run, onRemove }: { run: Run; onRemove: () => void }) {
  return (
    <Menu>
      <MenuTrigger className="nav-tool" aria-label={`Options for ${run.title}`} title="Options">
        <Ellipsis />
      </MenuTrigger>
      <MenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <MenuItem onSelect={() => openInTab(() => openQuick(run.id))}>
          <SquarePlus /> Open in a new tab
        </MenuItem>
        <MenuItem onSelect={() => besideQuick(run.id)}>
          <Columns2 /> Open beside the page
        </MenuItem>
        {canRemove(run) && (
          <>
            <hr />
            <MenuItem danger onSelect={onRemove}>
              <Trash2 /> Remove session
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  )
}

/** Along the bottom of a phone. Work opens the same list the sidebar holds. */
export function PhoneTabs({ onWork }: { onWork: () => void }) {
  const view = useStore((s) => s.view)
  return (
    <nav className="tabs" aria-label="Main">
      {PLACES.map(({ id, label, Icon, tone }) => (
        <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>
          <Icon data-tone={tone} /> {label}
        </button>
      ))}
      <button aria-current={view === 'pages' || view === 'plans' || ofWork(view) ? 'page' : undefined} onClick={onWork}>
        <WorkIcon /> Work
      </button>
    </nav>
  )
}

function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className="branch"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1, transition: swap }}
          exit={{ height: 0, opacity: 0, transition: leave }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Lets a page be dropped on a row or a heading, and pictures on a piece of work. */
function useDrop(onPage: (id: string) => void, onCards?: (ids: string[]) => void) {
  const [over, setOver] = useState(false)
  return {
    over,
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DOC) && !(onCards && e.dataTransfer.types.includes(CARDS))) return
      e.preventDefault()
      e.stopPropagation()
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      setOver(false)
      const page = e.dataTransfer.getData(DOC)
      const cards = e.dataTransfer.getData(CARDS)
      if (!page && !(onCards && cards)) return
      e.preventDefault()
      e.stopPropagation()
      if (page) onPage(page)
      else onCards!(JSON.parse(cards) as string[])
    },
  }
}

function Lists({ part }: { part: 'work' | 'notes' }) {
  const docs = useStore((s) => s.docs)
  const current = useStore(openRow)
  const treeOpen = useStore((s) => s.treeOpen)
  const folds = useMemo(() => treeOpen.filter((t) => Object.values(FOLD).includes(t)), [treeOpen])
  const tree = useMemo(() => branches(docs), [docs])
  const toWork = useDrop(makeWork)
  const toNotes = useDrop((id) => (isWork(getState().docs, id) ? plainNote(id) : moveDoc(id, '')))
  // However you reached a page, its place in the list is showing.
  useEffect(() => {
    const trail = above(getState().docs, current).map((d) => d.id)
    if (trail.length) unfold(...trail)
    const at = current && getState().docs[trail[0] ?? current]
    if (at && standingOf(at) !== 'active') unfold(FOLD[standingOf(at)])
  }, [current])
  const top = tree.get('') ?? []
  const work = top.filter((d) => isWork(docs, d.id))
  const open = work.filter((d) => standingOf(d) === 'active')
  // Put away, each kind under its own heading with how many there are.
  const away = (
    [
      ['hold', 'On hold'],
      ['done', 'Finished'],
      ['dropped', 'Dropped'],
    ] as const
  ).map(([key, name]) => ({ key, name, docs: work.filter((d) => standingOf(d) === key) }))
  const notes = top.filter((d) => !work.includes(d))
  const rows = (list: Doc[]) => (
    <ul>
      {list.map((d) => (
        <Row key={d.id} doc={d} tree={tree} depth={0} current={current} />
      ))}
    </ul>
  )
  const { over: overWork, ...dropWork } = toWork
  const { over: overNotes, ...dropNotes } = toNotes
  if (part === 'notes')
    return (
      <section className="nav-pages" aria-label="Notes">
        <div className="nav-line nav-title" data-over={overNotes || undefined} {...dropNotes}>
          <h2>Notes</h2>
          <button className="nav-tool line-tool" aria-label="Add a note" title="New note" onClick={newPage}>
            <Plus />
          </button>
        </div>
        {notes.length ? rows(notes) : <p className="nav-empty">Loose ideas that aren’t work yet.</p>}
      </section>
    )
  return (
    <>
      <section className="nav-pages" aria-label="Work">
        <div className="nav-line nav-title" data-over={overWork || undefined} {...dropWork}>
          <h2>Work</h2>
          <button className="nav-tool line-tool" aria-label="New piece of work" title="New piece of work" onClick={newWork}>
            <Plus />
          </button>
        </div>
        {open.length ? rows(open) : <p className="nav-empty">Something you want to get done, with its own note, board and plan.</p>}
        {away.map(
          ({ key, name, docs: put }) =>
            put.length > 0 && (
              <Fragment key={key}>
                <button
                  className="nav-item quiet"
                  aria-expanded={folds.includes(FOLD[key])}
                  onClick={() => (folds.includes(FOLD[key]) ? fold(FOLD[key]) : unfold(FOLD[key]))}
                >
                  <ChevronRight className="twist" /> <span>{name}</span> <em>{put.length}</em>
                </button>
                <Fold open={folds.includes(FOLD[key])}>{rows(put)}</Fold>
              </Fragment>
            ),
        )}
      </section>
    </>
  )
}

function Row({ doc, tree, depth, current }: { doc: Doc; tree: Map<string, Doc[]>; depth: number; current: string }) {
  const open = useStore((s) => s.treeOpen.includes(doc.id))
  const docs = useStore((s) => s.docs)
  const work = isWork(docs, doc.id)
  const plans = work ? plansOf(docs, doc.id).map((p) => p.id) : [doc.id]
  const run = useRuns((s) => s.runs.findLast((r) => plans.includes(r.plan) && (r.status === 'running' || r.status === 'asking')))
  const status = useWorkStatus(work ? doc.id : '')
  // A piece of work shows its plans in a tab, so they aren't listed twice.
  const inside = (tree.get(doc.id) ?? []).filter((d) => !work || d.kind !== 'plan')
  const { over, ...drop } = useDrop((id) => moveDoc(id, doc.id), work ? (ids) => putOn(ids, doc.id) : undefined)
  const name = doc.title || 'Untitled'
  return (
    <li>
      <div
        className="nav-line row"
        style={{ '--in': `${Math.min(depth, 4) * 16}px` } as CSSProperties}
        data-over={over || undefined}
        {...drop}
      >
        {inside.length > 0 && (
          <button
            className="row-twist"
            aria-expanded={open}
            aria-label={`Pages inside ${name}`}
            onClick={() => (open ? fold(doc.id) : unfold(doc.id))}
          >
            <ChevronRight className="twist" />
          </button>
        )}
        <button
          className="nav-item"
          title={name}
          aria-current={doc.id === current ? 'page' : undefined}
          onClick={(e) => visit(e, () => (work ? openSide(doc.id, 'note') : openDoc(doc.id)))}
          onAuxClick={(e) => aside(e) && openInTab(() => (work ? openSide(doc.id, 'note') : openDoc(doc.id)))}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DOC, doc.id)
            e.dataTransfer.effectAllowed = 'move'
          }}
        >
          {work && !doc.icon ? <WorkIcon /> : <DocIcon doc={doc} />} <span>{name}</span>
          {status ? (
            <Status status={status} />
          ) : (
            <>
              {run?.status === 'running' && <LoaderCircle className="is-running" aria-label="Working" />}
              {run?.status === 'asking' && <CircleAlert aria-label="Waiting for you" />}
            </>
          )}
        </button>
        <div className="row-tools">
          <RowMenu doc={doc} />
          <button className="nav-tool" aria-label={`New page inside ${name}`} title="New page inside" onClick={() => newInside(doc.id)}>
            <Plus />
          </button>
        </div>
      </div>
      {inside.length > 0 && (
        <Fold open={open}>
          <ul>
            {inside.map((d) => (
              <Row key={d.id} doc={d} tree={tree} depth={depth + 1} current={current} />
            ))}
          </ul>
        </Fold>
      )}
    </li>
  )
}

function RowMenu({ doc }: { doc: Doc }) {
  return (
    <Menu>
      <MenuTrigger className="nav-tool" aria-label={`Options for ${doc.title || 'Untitled'}`} title="Options">
        <Ellipsis />
      </MenuTrigger>
      <MenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <MenuItem onSelect={() => openInTab(() => (isWork(getState().docs, doc.id) ? openSide(doc.id, 'note') : openDoc(doc.id)))}>
          <SquarePlus /> Open in a new tab
        </MenuItem>
        <MenuItem onSelect={() => rename(doc.id)}>
          <Pencil /> Rename
        </MenuItem>
        <MenuItem onSelect={() => pickIcon(doc.id)}>
          <Smile /> {doc.icon ? 'Change icon' : 'Add icon'}
        </MenuItem>
        <WorkItems doc={doc} />
        <MenuItem onSelect={() => newPlanInside(doc.id)}>
          <Target /> New plan inside
        </MenuItem>
        <MoveMenu doc={doc} />
        <MenuItem onSelect={() => duplicatePage(doc.id)}>
          <CopyPlus /> Duplicate
        </MenuItem>
        <hr />
        <MenuItem danger onSelect={() => deletePage(doc.id)}>
          <Trash2 /> Delete {doc.kind}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/** Turning notes into work and back, and putting finished work away. */
export function WorkItems({ doc }: { doc: Doc }) {
  const work = useStore((s) => isWork(s.docs, doc.id))
  const standing = standingOf(doc)
  if (!work)
    return (
      <MenuItem onSelect={() => makeWork(doc.id)}>
        <WorkIcon /> Make it a piece of work
      </MenuItem>
    )
  return (
    <>
      {standing !== 'active' && (
        <MenuItem onSelect={() => setStanding(doc.id, 'active')}>
          <RotateCcw /> {standing === 'hold' ? 'Pick it up again' : 'Open it again'}
        </MenuItem>
      )}
      {standing === 'active' && (
        <MenuItem onSelect={() => setStanding(doc.id, 'hold')}>
          <CirclePause /> Put on hold
        </MenuItem>
      )}
      {!doc.finished && (
        <>
          <MenuItem onSelect={() => setStanding(doc.id, 'done')}>
            <CircleCheckBig /> Mark as finished
          </MenuItem>
          <MenuItem onSelect={() => setStanding(doc.id, 'dropped')}>
            <CircleSlash /> Drop it
          </MenuItem>
        </>
      )}
      <MenuItem onSelect={() => plainNote(doc.id)}>
        <PageIcon /> Make it a plain note
      </MenuItem>
    </>
  )
}

/** Everywhere a page could go, in the same order as the sidebar. */
export function MoveMenu({ doc }: { doc: Doc }) {
  const docs = useStore((s) => s.docs)
  const spots = useMemo(() => {
    const tree = branches(docs)
    const walk = (id: string, depth: number): { doc: Doc; depth: number }[] =>
      (tree.get(id) ?? []).flatMap((d) => [{ doc: d, depth }, ...walk(d.id, depth + 1)])
    return walk('', 0).filter((x) => canMove(docs, doc.id, x.doc.id))
  }, [docs, doc.id])
  const up = canMove(docs, doc.id, '')
  if (!up && !spots.length) return null
  return (
    <MenuSub label="Move to" Icon={FolderInput}>
      <div role="group">
        {up && (
          <MenuItem onSelect={() => moveDoc(doc.id, '')}>
            <CornerLeftUp /> Top of the list
          </MenuItem>
        )}
        {spots.map(({ doc: d, depth }) => (
          <MenuItem key={d.id} style={{ paddingLeft: 10 + Math.min(depth, 4) * 14 }} onSelect={() => moveDoc(doc.id, d.id)}>
            <DocIcon doc={d} /> <span className="menu-name">{d.title || 'Untitled'}</span>
          </MenuItem>
        ))}
      </div>
    </MenuSub>
  )
}

/** Puts the command on the clipboard. Running it is yours to do: Blot doesn't touch another app's settings. */
async function copyConnect(who: 'claude' | 'codex') {
  const got = await attempt('The command couldn’t be made', () => desktop!.connect())
  if (!got) return
  await navigator.clipboard.writeText(got[who])
  toast('Command copied', {
    description: `Paste it in a terminal once. After that ${who === 'claude' ? 'Claude Code' : 'Codex'} can read this project’s notes, plans, board and tasks, and add to them while Blot is open.`,
    duration: 9000,
  })
}

/** The name each put-away kind folds under. `finished` is the one that was there first. */
const FOLD: Record<string, string> = { hold: 'on-hold', done: 'finished', dropped: 'dropped' }

/** Your own agent, working outside Blot, while it's reading or changing this project. */
function Visiting() {
  const visit = useVisit()
  if (!visit) return null
  return (
    <p className="nav-visit" role="status" title={`${visit.who} is connected to this project from outside Blot`}>
      <i aria-hidden /> <b>{visit.who}</b> <span>{visit.did}</span>
    </p>
  )
}

function SettingsMenu({ onTheme, rail }: { onTheme: () => void; rail?: boolean }) {
  const dark = useStore((s) => s.theme === 'dark')
  const [rules, setRules] = useState(false)
  return (
    <>
      <Menu>
        <MenuTrigger className={rail ? 'space-item theme-button' : 'nav-item theme-button'} aria-label="Settings" title="Settings">
          <Settings /> {!rail && <span>Settings</span>}
        </MenuTrigger>
        <MenuContent align="start" side={rail ? 'right' : 'top'}>
          <MenuItem onSelect={openAppearance}>
            <Palette /> Appearance
          </MenuItem>
          <MenuItem onSelect={onTheme}>
            {dark ? <Sun /> : <Moon />} {dark ? 'Light mode' : 'Dark mode'}
          </MenuItem>
          {desktop ? (
            <>
              <MenuItem onSelect={() => setRules(true)}>
                <ScrollText /> House rules
              </MenuItem>
              <hr />
              <p className="menu-label">Let your own agent read this project</p>
              <MenuItem onSelect={() => void copyConnect('claude')}>
                <Brand id="claude" size={15} /> Copy the command for Claude Code
              </MenuItem>
              <MenuItem onSelect={() => void copyConnect('codex')}>
                <Brand id="codex" size={15} /> Copy the command for Codex
              </MenuItem>
            </>
          ) : (
            <MenuItem onSelect={() => void saveCopy()}>
              <Download /> Save a copy for the desktop app
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      {desktop && <RulesDialog open={rules} onOpenChange={setRules} />}
    </>
  )
}
