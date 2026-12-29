import { ArrowRight, CircleDashed, FileText, Image, Link2, LoaderCircle, StickyNote, X, Circle } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { TasksIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { desktop, type Overview } from '@/lib/desktop'
import { go, openDoc, openTicket, saveBefore, update } from '@/lib/store'
import { prefixOf } from '@/lib/tickets'
import { fromDayKey } from '@/lib/utils'

/* Whether it's showing. Kept here so the rail, the search list and a menu can all open it. */
let shown = false
const watchers = new Set<() => void>()
export const showDashboard = (to: boolean) => {
  shown = to
  watchers.forEach((w) => w())
}
const watch = (w: () => void) => (watchers.add(w), () => void watchers.delete(w))

/** What to open once another project has loaded. It rides through the reload that switching projects is. */
const AFTER = 'workspace/open-after'
type Target = { kind: 'task' | 'note' | 'saved' | 'tasks'; id: string }
const show = ({ kind, id }: Target) => {
  if (kind === 'task') openTicket(id)
  else if (kind === 'note') openDoc(id)
  else if (kind === 'saved') (go('board'), update({ boardFolder: '', boardOpen: id }))
  else go('tasks')
}
/** Called once a project is on screen: finishes a jump that started in another project. */
export function openAfter(dir: string) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(AFTER) ?? 'null') as (Target & { dir: string }) | null
    sessionStorage.removeItem(AFTER)
    if (kept?.dir === dir) show(kept)
  } catch {
    // Nothing was waiting.
  }
}

const STATUS = { doing: LoaderCircle, next: Circle, idea: CircleDashed }
const SAVED = { link: Link2, image: Image, note: StickyNote }
const ago = (then: number) => {
  const days = Math.floor((Date.now() - then) / 86_400_000)
  return days <= 0
    ? 'Today'
    : days === 1
      ? 'Yesterday'
      : days < 7
        ? `${days} days ago`
        : new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(then)
}
const noteName = (n: Overview['notes'][number]) =>
  n.title ||
  (n.kind === 'day'
    ? new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'short' }).format(fromDayKey(n.id))
    : 'Untitled')

/** Every project on one page: what's open, what you wrote last and what you saved last. Reads only; a click goes there. */
export function Dashboard() {
  const open = useSyncExternalStore(watch, () => shown)
  const onOpenChange = showDashboard
  const [projects, setProjects] = useState<Overview[] | null>(null)
  useEffect(() => {
    if (!open || !desktop) return
    let live = true
    // What's on screen is saved first, so this project's part is as fresh as the others.
    void saveBefore()
      .then(() => desktop!.overview())
      .then(
        (got) => live && setProjects(got),
        (e: Error) => live && (setProjects([]), toast.error('Couldn’t read your projects', { description: e.message })),
      )
    return () => void (live = false)
  }, [open])

  const jump = async (p: Overview, target: Target) => {
    onOpenChange(false)
    if (p.current) return show(target)
    if (!(await saveBefore())) return
    sessionStorage.setItem(AFTER, JSON.stringify({ ...target, dir: p.dir }))
    try {
      await desktop!.project('switch', p.dir)
    } catch (e) {
      sessionStorage.removeItem(AFTER)
      toast.error('That didn’t work', { description: String((e as Error).message).replace(/^.*?Error: /, '') })
    }
  }
  const tasks = projects?.reduce((sum, p) => sum + p.counts.open, 0) ?? 0

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim scrim-blur" />
        <Dialog.Content className="dash" aria-describedby={undefined}>
          <header className="dash-head">
            <div>
              <Dialog.Title>Dashboard</Dialog.Title>
              <p>
                {projects
                  ? `${tasks} open ${tasks === 1 ? 'task' : 'tasks'} across ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`
                  : 'Reading your projects'}
              </p>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </header>
          <div className="dash-list">
            {projects?.map((p) => (
              <section key={p.dir} className="dash-project" aria-label={p.name}>
                <header>
                  <h2 title={p.dir}>{p.name}</h2>
                  {p.current && <em>Open now</em>}
                  <span>
                    {p.counts.open} open · {p.counts.notes} {p.counts.notes === 1 ? 'note' : 'notes'} · {p.counts.saved} saved
                  </span>
                  {!p.current && (
                    <Button size="sm" variant="outline" onClick={() => void jump(p, { kind: 'tasks', id: '' })}>
                      Focus on it <ArrowRight />
                    </Button>
                  )}
                </header>
                <div className="dash-cols">
                  <div>
                    <h3>
                      <TasksIcon data-tone="tasks" /> Open tasks
                    </h3>
                    {p.tasks.length ? (
                      <ul>
                        {p.tasks.map((t) => {
                          const Icon = STATUS[t.status]
                          return (
                            <li key={t.id}>
                              <button onClick={() => void jump(p, { kind: 'task', id: t.id })}>
                                <Icon data-status={t.status} /> <span>{t.title}</span>
                                {t.n !== undefined && (
                                  <code>
                                    {prefixOf(p.name)}-{t.n}
                                  </code>
                                )}
                              </button>
                            </li>
                          )
                        })}
                        {p.counts.open > p.tasks.length && <li className="dash-more">and {p.counts.open - p.tasks.length} more</li>}
                      </ul>
                    ) : (
                      <p className="dash-none">Nothing open.</p>
                    )}
                  </div>
                  <div>
                    <h3>
                      <FileText /> Notes you touched last
                    </h3>
                    {p.notes.length ? (
                      <ul>
                        {p.notes.map((n) => (
                          <li key={n.id}>
                            <button onClick={() => void jump(p, { kind: 'note', id: n.id })}>
                              <span>{noteName(n)}</span> <time>{ago(n.updated)}</time>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="dash-none">No notes yet.</p>
                    )}
                    <h3>
                      <Image /> Saved last
                    </h3>
                    {p.saved.length ? (
                      <ul className="dash-saved">
                        {p.saved.map((s) => {
                          const Icon = SAVED[s.type]
                          return (
                            <li key={s.id}>
                              <button title={s.title} onClick={() => void jump(p, { kind: 'saved', id: s.id })}>
                                {s.thumb ? <img src={s.thumb} alt="" /> : <Icon />}
                                <span>{s.title}</span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="dash-none">Nothing saved yet.</p>
                    )}
                  </div>
                </div>
              </section>
            ))}
            {projects?.length === 1 && (
              <p className="dash-none">
                This is your only project so far. Open another from the project’s name, top left, and it shows up here.
              </p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
