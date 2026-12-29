import {
  ArrowLeft,
  Check,
  Circle,
  CircleCheckBig,
  CircleDashed,
  Ellipsis,
  FileText,
  Kanban,
  List,
  LoaderCircle,
  PanelRightOpen,
  Plus,
  Trash2,
} from 'lucide-react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useState, type DragEvent, type ReactNode } from 'react'
import { TasksIcon } from '@/components/icons'
import { SourceLink } from '@/components/SourceLink'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { glide, leave } from '@/lib/motion'
import { go, addTask, openTicket, patchIn, removeTask, renameTask, update, useStore, type Status, type Task } from '@/lib/store'
import { Page } from '@/views/DocView'
import { KIND, KINDS, keyOf, moveTicket, PRIORITIES, PRIORITY } from '@/lib/tickets'

const STATUS: Record<Status, { label: string; Icon: typeof Circle }> = {
  doing: { label: 'Doing', Icon: LoaderCircle },
  next: { label: 'Next', Icon: Circle },
  idea: { label: 'Ideas', Icon: CircleDashed },
  done: { label: 'Done', Icon: CircleCheckBig },
}
const ORDER: Status[] = ['doing', 'next', 'idea', 'done']
/** A board reads left to right, from a thought to a finished thing. */
const COLUMNS: Status[] = ['idea', 'next', 'doing', 'done']
const TICKET = 'application/x-ticket'
const save = (id: string, patch: Partial<Task>) =>
  patch.title !== undefined ? renameTask(id, patch.title) : update((s) => ({ tasks: patchIn(s.tasks, id, patch) }))

/** Everything you can do to a ticket, the same from its row and from its card. */
function TicketMenu({ task, children, label, open = true }: { task: Task; children: ReactNode; label: string; open?: boolean }) {
  const priority = task.priority ?? 'none'
  const kind = task.kind ?? 'task'
  return (
    <Menu>
      <MenuTrigger className="task-status press" aria-label={label}>
        {children}
      </MenuTrigger>
      <MenuContent align="start">
        <p className="menu-label">{keyOf(task)}</p>
        {open && (
          <>
            <MenuItem onSelect={() => openTicket(task.id)}>
              <PanelRightOpen /> Open its page
            </MenuItem>
            <hr />
          </>
        )}
        {ORDER.map((s) => {
          const { Icon, label: name } = STATUS[s]
          return (
            <MenuItem key={s} onSelect={() => save(task.id, { status: s })}>
              <Icon data-status={s} /> {name} {s === task.status && <Check className="menu-check" />}
            </MenuItem>
          )
        })}
        <hr />
        <MenuSub label="Priority" value={PRIORITY[priority].label} Icon={PRIORITY[priority].Icon}>
          {PRIORITIES.map((p) => {
            const { Icon, label: name, ink } = PRIORITY[p]
            return (
              <MenuItem key={p} onSelect={() => save(task.id, { priority: p === 'none' ? undefined : p })}>
                <Icon data-ink={ink} className="inked" /> {name} {p === priority && <Check className="menu-check" />}
              </MenuItem>
            )
          })}
        </MenuSub>
        <MenuSub label="Type" value={KIND[kind].label} Icon={KIND[kind].Icon}>
          {KINDS.map((k) => {
            const { Icon, label: name, ink } = KIND[k]
            return (
              <MenuItem key={k} onSelect={() => save(task.id, { kind: k === 'task' ? undefined : k })}>
                <Icon data-ink={ink} className="inked" /> {name} {k === kind && <Check className="menu-check" />}
              </MenuItem>
            )
          })}
        </MenuSub>
        <hr />
        <MenuItem danger onSelect={() => removeTask(task.id)}>
          <Trash2 /> Delete ticket
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/** Its key, and what kind of ticket and how pressing, when either has been said. */
function Marks({ task }: { task: Task }) {
  const kind = KIND[task.kind ?? 'task']
  const priority = task.priority && PRIORITY[task.priority]
  return (
    <span className="ticket-marks">
      <kind.Icon data-ink={kind.ink} className="inked" aria-label={kind.label} />
      <code>{keyOf(task)}</code>
      {priority && (
        <span className="ticket-priority inked" data-ink={priority.ink} title={`${priority.label} priority`}>
          <priority.Icon /> {priority.label}
        </span>
      )}
    </span>
  )
}

function Row({ task }: { task: Task }) {
  const { Icon, label } = STATUS[task.status]
  return (
    <motion.li
      layout
      layoutId={task.id}
      transition={glide}
      exit={{ opacity: 0, transition: leave }}
      className="task"
      data-status={task.status}
    >
      <TicketMenu task={task} label={`${keyOf(task)}, ${label}. Change`}>
        <Icon />
      </TicketMenu>
      <input
        aria-label="Task"
        value={task.title}
        onChange={(e) => save(task.id, { title: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <Marks task={task} />
      <button className="task-open press" aria-label={`Open ${keyOf(task)}`} title="Open its page" onClick={() => openTicket(task.id)}>
        {task.page ? <FileText /> : <PanelRightOpen />}
      </button>
      {task.by && (
        <em className="by" title={`Added by ${task.by}, from outside Blot`}>
          {task.by}
        </em>
      )}
      {task.source && <SourceLink source={task.source} />}
    </motion.li>
  )
}

/** A ticket on the board. It's picked up by its card and put down on a column or on another card. */
function Card({ task, onDrag }: { task: Task; onDrag: (id: string) => void }) {
  const [over, setOver] = useState(false)
  return (
    <li
      className="ticket"
      data-status={task.status}
      data-over={over || undefined}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TICKET, task.id)
        e.dataTransfer.effectAllowed = 'move'
        onDrag(task.id)
      }}
      onDragEnd={() => onDrag('')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(TICKET)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(TICKET)
        if (!id) return
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        moveTicket(id, task.status, task.id)
      }}
    >
      <header>
        <button className="ticket-open" title="Open its page" aria-label={`Open ${keyOf(task)}`} onClick={() => openTicket(task.id)}>
          <Marks task={task} />
        </button>
        <TicketMenu task={task} label={`${keyOf(task)}, options`}>
          <Ellipsis />
        </TicketMenu>
      </header>
      <textarea
        aria-label="Task"
        rows={1}
        value={task.title}
        onChange={(e) => save(task.id, { title: e.target.value.replace(/\n/g, ' ') })}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())}
      />
      {task.source && <SourceLink source={task.source} />}
    </li>
  )
}

function Column({ status, tasks, dragging, onDrag }: { status: Status; tasks: Task[]; dragging: string; onDrag: (id: string) => void }) {
  const { Icon, label } = STATUS[status]
  const [over, setOver] = useState(false)
  const [title, setTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const drop = (e: DragEvent) => {
    const id = e.dataTransfer.getData(TICKET)
    setOver(false)
    if (!id) return
    e.preventDefault()
    moveTicket(id, status)
  }
  const add = () => {
    if (title.trim()) addTask(title.trim(), undefined, status)
    setTitle('')
  }
  return (
    <section
      className="lane"
      data-status={status}
      data-over={(over && !!dragging) || undefined}
      aria-label={label}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(TICKET)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={drop}
    >
      <h2>
        <Icon /> {label} <span>{tasks.length}</span>
        <button className="lane-add press" aria-label={`Add a ticket to ${label}`} title="Add a ticket" onClick={() => setAdding(true)}>
          <Plus />
        </button>
      </h2>
      <ul>
        {adding && (
          <li className="ticket ticket-new">
            <textarea
              autoFocus
              rows={1}
              aria-label={`New ticket in ${label}`}
              placeholder="What needs doing?"
              value={title}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
              onBlur={() => (add(), setAdding(false))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  add()
                }
                if (e.key === 'Escape') {
                  setTitle('')
                  setAdding(false)
                }
              }}
            />
          </li>
        )}
        {tasks.map((t) => (
          <Card key={t.id} task={t} onDrag={onDrag} />
        ))}
        {!tasks.length && !adding && <li className="lane-empty">{dragging ? 'Drop it here' : 'Nothing here'}</li>}
      </ul>
    </section>
  )
}

const LOOK = 'workspace/tickets-look'
type Look = 'list' | 'board'

/** One task as a page: what it is at the top, and a note of its own underneath for everything else. */
function TicketPage({ task }: { task: Task }) {
  const doc = useStore((s) => (task.page ? s.docs[task.page] : undefined))
  const synced = useStore((s) => s.synced)
  const width = useStore((s) => s.notes.width)
  const { Icon, label } = STATUS[task.status]
  const priority = PRIORITY[task.priority ?? 'none']
  const kind = KIND[task.kind ?? 'task']
  return (
    <div className="scroll" data-measure={width}>
      <div className="ticket-page">
        <nav className="ticket-top" aria-label="Task">
          <button className="ticket-back press" onClick={() => go('tasks')}>
            <ArrowLeft /> Tasks
          </button>
          <code>{keyOf(task)}</code>
          <TicketMenu task={task} label={`${label}. Change status, priority or type`} open={false}>
            <span className="ticket-chip" data-status={task.status}>
              <Icon /> {label}
            </span>
            <span className="ticket-chip inked" data-ink={priority.ink}>
              <priority.Icon /> {priority.label}
            </span>
            <span className="ticket-chip inked" data-ink={kind.ink}>
              <kind.Icon /> {kind.label}
            </span>
          </TicketMenu>
          {task.source && <SourceLink source={task.source} />}
        </nav>
        {doc && <Page key={`${doc.id} ${synced}`} doc={doc} />}
      </div>
    </div>
  )
}

export function TasksView() {
  const tasks = useStore((s) => s.tasks)
  const opened = useStore((s) => s.tasks.find((t) => t.id === s.taskOpen))
  const [title, setTitle] = useState('')
  const [look, setLook] = useState<Look>(() => (localStorage.getItem(LOOK) === 'board' ? 'board' : 'list'))
  const [dragging, setDragging] = useState('')
  const open = tasks.filter((t) => t.status !== 'done').length
  const show = (next: Look) => {
    setLook(next)
    localStorage.setItem(LOOK, next)
  }
  if (opened) return <TicketPage key={opened.id} task={opened} />
  return (
    <div className="scroll">
      <div className="page" data-wide={look === 'board' || undefined}>
        <header className="page-head">
          <h1>
            <TasksIcon data-tone="tasks" /> Tasks
          </h1>
          <p className="aside">
            {open} open, {tasks.length - open} done
          </p>
          <div className="seg" role="group" aria-label="Show tasks as">
            <button aria-pressed={look === 'list'} onClick={() => show('list')}>
              <List /> List
            </button>
            <button aria-pressed={look === 'board'} onClick={() => show('board')}>
              <Kanban /> Board
            </button>
          </div>
        </header>
        {look === 'board' ? (
          <div className="lanes">
            {COLUMNS.map((status) => (
              <Column
                key={status}
                status={status}
                tasks={tasks.filter((t) => t.status === status)}
                dragging={dragging}
                onDrag={setDragging}
              />
            ))}
          </div>
        ) : (
          <>
            <form
              className="add"
              onSubmit={(e) => {
                e.preventDefault()
                if (!title.trim()) return
                addTask(title.trim())
                setTitle('')
              }}
            >
              <Plus />
              <input aria-label="New task" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task" />
              {title.trim() && (
                <Button size="sm" type="submit">
                  Add
                </Button>
              )}
            </form>
            <LayoutGroup>
              {ORDER.map((status) => {
                const group = tasks.filter((t) => t.status === status)
                const Head = STATUS[status].Icon
                return (
                  <motion.section key={status} layout="position" transition={glide} className="group" data-status={status}>
                    <h2>
                      <Head /> {STATUS[status].label} <span>{group.length}</span>
                    </h2>
                    <ul>
                      <AnimatePresence initial={false} mode="popLayout">
                        {group.map((t) => (
                          <Row key={t.id} task={t} />
                        ))}
                      </AnimatePresence>
                    </ul>
                  </motion.section>
                )
              })}
            </LayoutGroup>
          </>
        )}
      </div>
    </div>
  )
}
