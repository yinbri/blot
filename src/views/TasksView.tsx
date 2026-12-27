import { Check, Circle, CircleDashed, CircleCheckBig, LoaderCircle, Plus, Target, Trash2 } from 'lucide-react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useState } from 'react'
import { TasksIcon } from '@/components/icons'
import { SourceLink } from '@/components/SourceLink'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { glide, leave } from '@/lib/motion'
import { taskToStep } from '@/lib/plan'
import { addTask, patchIn, update, useStore, type Status, type Task } from '@/lib/store'

const STATUS: Record<Status, { label: string; Icon: typeof Circle }> = {
  doing: { label: 'Doing', Icon: LoaderCircle },
  next: { label: 'Next', Icon: Circle },
  idea: { label: 'Ideas', Icon: CircleDashed },
  done: { label: 'Done', Icon: CircleCheckBig },
}
const ORDER: Status[] = ['doing', 'next', 'idea', 'done']

function Row({ task }: { task: Task }) {
  const { Icon, label } = STATUS[task.status]
  const docs = useStore((s) => s.docs)
  const plans = Object.values(docs)
    .filter((d) => d.kind === 'plan')
    .sort((a, b) => b.updated - a.updated)
  const save = (patch: Partial<Task>) => update((s) => ({ tasks: patchIn(s.tasks, task.id, patch) }))
  return (
    <motion.li
      layout
      layoutId={task.id}
      transition={glide}
      exit={{ opacity: 0, transition: leave }}
      className="task"
      data-status={task.status}
    >
      <Menu>
        <MenuTrigger className="task-status press" aria-label={`Status: ${label}. Change`}>
          <Icon />
        </MenuTrigger>
        <MenuContent align="start">
          {ORDER.map((s) => {
            const { Icon: I, label: l } = STATUS[s]
            return (
              <MenuItem key={s} onSelect={() => save({ status: s })}>
                <I /> {l} {s === task.status && <Check className="ml-auto" />}
              </MenuItem>
            )
          })}
          <hr />
          <MenuSub label="Move to a plan" Icon={Target}>
            {plans.map((p) => (
              <MenuItem key={p.id} onSelect={() => taskToStep(task, p.id)}>
                {p.title || 'Untitled'}
              </MenuItem>
            ))}
            {plans.length > 0 && <hr />}
            <MenuItem onSelect={() => taskToStep(task)}>
              <Plus /> New plan
            </MenuItem>
          </MenuSub>
          <MenuItem onSelect={() => update((s) => ({ tasks: s.tasks.filter((t) => t.id !== task.id) }))}>
            <Trash2 /> Delete task
          </MenuItem>
        </MenuContent>
      </Menu>
      <input
        aria-label="Task"
        value={task.title}
        onChange={(e) => save({ title: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {task.by && (
        <em className="by" title={`Added by ${task.by}, from outside Blot`}>
          {task.by}
        </em>
      )}
      {task.source && <SourceLink source={task.source} />}
    </motion.li>
  )
}

export function TasksView() {
  const tasks = useStore((s) => s.tasks)
  const [title, setTitle] = useState('')
  const open = tasks.filter((t) => t.status !== 'done').length
  return (
    <div className="scroll">
      <div className="page">
        <header className="page-head">
          <h1>
            <TasksIcon data-tone="tasks" /> Tasks
          </h1>
          <p className="aside">
            {open} open, {tasks.length - open} done
          </p>
        </header>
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
            return (
              <motion.section key={status} layout="position" transition={glide} className="group">
                <h2>
                  {STATUS[status].label} <span>{group.length}</span>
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
      </div>
    </div>
  )
}
