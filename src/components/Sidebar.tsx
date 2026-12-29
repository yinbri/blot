import {
  ChevronRight,
  Check,
  Circle,
  CircleCheckBig,
  CirclePause,
  CircleSlash,
  CopyPlus,
  CornerLeftUp,
  Download,
  Ellipsis,
  FolderInput,
  Moon,
  Palette,
  Pencil,
  PenLine,
  ListChecks,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Smile,
  SquarePlus,
  Sun,
  Target,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { openAppearance } from '@/components/Appearance'
import { Brand } from '@/components/Brand'
import { pickIcon } from '@/components/IconPicker'
import { BoardIcon, DocIcon, JournalIcon, PageIcon, Side, TasksIcon, WorkIcon, WriteIcon } from '@/components/icons'
import { ProjectMenu } from '@/components/ProjectMenu'
import { showDashboard } from '@/components/Dashboard'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { saveCopy } from '@/lib/copy'
import { desktop, keys } from '@/lib/desktop'
import { openInTab } from '@/lib/history'
import { glide, leave, swap } from '@/lib/motion'
import { attempt } from '@/lib/agents'
import { useVisit } from '@/lib/outside'
import { openSpace, spaceOf, type Space } from '@/lib/spaces'
import { Blot } from '@/components/blot/Blot'
import { Arrows } from '@/components/Arrows'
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
  useStore,
  type Doc,
  type State,
  type View,
  ofWork,
} from '@/lib/store'
import { above, branches, canMove, fold, isWork, moveDoc, rename, unfold } from '@/lib/tree'
import { makeWork, newWork, openSide, plainNote, putOn, setStanding, standingOf, workHere, type Standing } from '@/lib/work'

export const VIEWS: { id: View; label: string; Icon: LucideIcon; tone?: string }[] = [
  { id: 'today', label: 'Today', Icon: JournalIcon, tone: 'journal' },
  { id: 'board', label: 'Inspiration', Icon: BoardIcon, tone: 'board' },
  { id: 'pages', label: 'Notes', Icon: PageIcon },
  { id: 'plans', label: 'Plans', Icon: Target, tone: 'plan' },
  { id: 'tasks', label: 'Tasks', Icon: TasksIcon, tone: 'tasks' },
]
/** A phone keeps these two as tabs. */
const PLACES = VIEWS.slice(0, 2)
const DOC = 'application/x-page'
/** With Ctrl or ⌘ held, or the middle button, a row opens in a tab of its own. */
const aside = (e: MouseEvent) => e.ctrlKey || e.metaKey || e.button === 1
const visit = (e: MouseEvent, open: () => void) => (aside(e) ? openInTab(open) : open())
/** The row that's lit. A piece of work stays lit on its board and drawing. */
const openRow = (s: State) => {
  const here = workHere(s)
  if (here && here.side !== 'note') return here.id
  return s.view === 'pages' ? s.pageId : s.view === 'plans' ? s.planId : ''
}

/** Today, then your work, then loose notes. Shut, it takes no room at all. */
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
  const tasks = useStore((s) => s.tasks.filter((t) => t.status !== 'done').length)
  const count: Partial<Record<View, number>> = { tasks }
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
              {space === 'track' ? (
                <ul className="views">{[VIEWS[4]].map(row)}</ul>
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
                  <Lists part="work" />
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
  { id: 'track', label: 'Track', Icon: ListChecks },
  { id: 'board', label: 'Inspiration', Icon: BoardIcon },
]
/** Writing, keeping track and the board, always in the same place. */
function Rail({ space, tasks, onSearch, onTheme }: { space: Space; tasks: number; onSearch: () => void; onTheme: () => void }) {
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
          {id === 'track' && tasks > 0 && <em aria-label={`${tasks} open tasks`}>{tasks}</em>}
        </button>
      ))}
      <span className="space-gap" />
      {desktop && (
        <button
          className="space-item"
          aria-label="Dashboard"
          title="Dashboard: every project on one page"
          onClick={() => showDashboard(true)}
        >
          <LayoutDashboard />
        </button>
      )}
      <button className="space-item" aria-label="Search" title={`Search  ${keys('⌘K')}`} onClick={onSearch}>
        <Search />
      </button>
      <SettingsMenu onTheme={onTheme} rail />
    </div>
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
  const folds = useMemo(() => treeOpen.filter((t) => FOLDS.includes(t)), [treeOpen])
  const tree = useMemo(() => branches(docs), [docs])
  const toWork = useDrop(makeWork)
  const toNotes = useDrop((id) => (isWork(getState().docs, id) ? plainNote(id) : moveDoc(id, '')))
  // However you reached a page, its place in the list is showing.
  useEffect(() => {
    const trail = above(getState().docs, current).map((d) => d.id)
    if (trail.length) unfold(...trail)
    const at = current && getState().docs[trail[0] ?? current]
    if (at && standingOf(at) !== 'active') unfold(foldOf(isWork(getState().docs, at.id) ? 'work' : 'notes', standingOf(at)))
  }, [current])
  const top = tree.get('') ?? []
  const work = top.filter((d) => isWork(docs, d.id))
  const open = work.filter((d) => standingOf(d) === 'active')
  // Put away, each kind under its own heading with how many there are.
  const rows = (list: Doc[]) => (
    <ul>
      {list.map((d) => (
        <Row key={d.id} doc={d} tree={tree} depth={0} current={current} />
      ))}
    </ul>
  )
  const notes = top.filter((d) => !work.includes(d))
  const list = part === 'notes' ? notes : work
  const away = (
    [
      ['hold', 'On hold'],
      ['done', 'Completed'],
      ['dropped', 'Dropped'],
    ] as const
  ).map(([key, name]) => ({ key, name, fold: foldOf(part, key), docs: list.filter((d) => standingOf(d) === key) }))
  const live = notes.filter((d) => standingOf(d) === 'active')
  const folded = away.map(
    ({ key, name, fold: at, docs: put }) =>
      put.length > 0 && (
        <Fragment key={key}>
          <button
            className="nav-item quiet"
            aria-expanded={folds.includes(at)}
            onClick={() => (folds.includes(at) ? fold(at) : unfold(at))}
          >
            <ChevronRight className="twist" /> <span>{name}</span> <em>{put.length}</em>
          </button>
          <Fold open={folds.includes(at)}>{rows(put)}</Fold>
        </Fragment>
      ),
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
        {live.length ? rows(live) : !notes.length && <p className="nav-empty">Loose ideas that aren’t work yet.</p>}
        {folded}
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
        {open.length ? rows(open) : <p className="nav-empty">Something you want to get done, with its own note, board and drawing.</p>}
        {folded}
      </section>
    </>
  )
}

function Row({ doc, tree, depth, current }: { doc: Doc; tree: Map<string, Doc[]>; depth: number; current: string }) {
  const open = useStore((s) => s.treeOpen.includes(doc.id))
  const docs = useStore((s) => s.docs)
  const work = isWork(docs, doc.id)
  const inside = tree.get(doc.id) ?? []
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
          data-standing={depth > 0 && standingOf(doc) !== 'active' ? standingOf(doc) : undefined}
          onClick={(e) => visit(e, () => (work ? openSide(doc.id, 'note') : openDoc(doc.id)))}
          onAuxClick={(e) => aside(e) && openInTab(() => (work ? openSide(doc.id, 'note') : openDoc(doc.id)))}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DOC, doc.id)
            e.dataTransfer.effectAllowed = 'move'
          }}
        >
          {work && !doc.icon ? <WorkIcon /> : <DocIcon doc={doc} />} <span>{name}</span>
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
  if (!work)
    return (
      <>
        {doc.kind === 'page' && <StatusItems doc={doc} />}
        <MenuItem onSelect={() => makeWork(doc.id)}>
          <WorkIcon /> Make it a piece of work
        </MenuItem>
      </>
    )
  return (
    <>
      <StatusItems doc={doc} />
      <MenuItem onSelect={() => plainNote(doc.id)}>
        <PageIcon /> Make it a plain note
      </MenuItem>
    </>
  )
}

const STATUS: { key: Standing; label: string; Icon: typeof Circle }[] = [
  { key: 'active', label: 'Active', Icon: Circle },
  { key: 'hold', label: 'On hold', Icon: CirclePause },
  { key: 'done', label: 'Completed', Icon: CircleCheckBig },
  { key: 'dropped', label: 'Dropped', Icon: CircleSlash },
]
/** Where a note or a piece of work stands. Completed and dropped ones are folded away in the sidebar. */
export function StatusItems({ doc }: { doc: Doc }) {
  const standing = standingOf(doc)
  return (
    <MenuSub label="Status" value={STATUS.find((x) => x.key === standing)!.label} Icon={STATUS.find((x) => x.key === standing)!.Icon}>
      {STATUS.map(({ key, label, Icon }) => (
        <MenuItem key={key} onSelect={() => key !== standing && setStanding(doc.id, key)}>
          <Icon /> {label} {key === standing && <Check className="menu-tick" />}
        </MenuItem>
      ))}
    </MenuSub>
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
    description: `Paste it in a terminal once. After that ${who === 'claude' ? 'Claude Code' : 'Codex'} can read this project’s notes, board and tasks, and add to them while Blot is open.`,
    duration: 9000,
  })
}

/** The name each put-away kind folds under. `finished` is the one that was there first. */
const FOLD: Record<string, string> = { hold: 'on-hold', done: 'finished', dropped: 'dropped' }
/** Work and notes each fold their own put-away lists. */
const foldOf = (part: 'work' | 'notes', key: string) => (part === 'work' ? FOLD[key] : `notes-${FOLD[key]}`)
const FOLDS = Object.values(FOLD).flatMap((f) => [f, `notes-${f}`])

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
    </>
  )
}
