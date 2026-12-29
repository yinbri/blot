import { Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { BoardIcon, DocIcon, FolderIcon, WorkIcon } from '@/components/icons'
import { VIEWS } from '@/components/Sidebar'
import { ofWork, useStore, type Doc, type Folder, type Place, type Task } from '@/lib/store'
import { canClose, closeTab, MAX_TABS, newTab, placeOf, switchTab } from '@/lib/tabs'
import { isWork } from '@/lib/tree'
import { fromDayKey } from '@/lib/utils'

const day = (id: string) => new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'short' }).format(fromDayKey(id))

/** What a tab says is in it: the page's own icon and name. */
function label({ view, id }: Place, docs: Record<string, Doc>, folders: Folder[], tasks: Task[]): { name: string; icon: ReactNode } {
  const place = VIEWS.find((v) => v.id === view) ?? VIEWS[2]
  if (view === 'board') {
    const folder = folders.find((f) => f.id === id)
    return folder
      ? { name: folder.name || 'Untitled folder', icon: <FolderIcon data-tone="board" /> }
      : { name: 'Inspiration', icon: <BoardIcon data-tone="board" /> }
  }
  const doc = docs[id]
  const task = view === 'tasks' && tasks.find((t) => t.id === id)
  if (task) return { name: task.title || 'Untitled task', icon: <place.Icon data-tone={place.tone} /> }
  if (view === 'tasks' || !doc) return { name: place.label, icon: <place.Icon data-tone={place.tone} /> }
  const name = doc.title || (doc.kind === 'day' ? day(doc.id) : 'Untitled')
  const work = ofWork(view) || isWork(docs, id)
  return { name, icon: work && !doc.icon ? <WorkIcon /> : <DocIcon doc={doc} /> }
}

/** The open pages, in the window's top row. The one in front joins the page below it. */
export function TabBar() {
  const tabs = useStore((s) => s.tabs)
  const front = useStore((s) => s.tab)
  const docs = useStore((s) => s.docs)
  const folders = useStore((s) => s.folders)
  const tasks = useStore((s) => s.tasks)
  const closable = useStore(canClose)
  // The tab in front follows the main pane, so it's read from there.
  const here = useStore((s) => {
    const p = placeOf(s)
    return `${p.view} ${p.id}`
  })
  const [view, id = ''] = here.split(' ')
  return (
    <div className="tabbar" role="tablist" aria-label="Open pages">
      {tabs.map((t) => {
        const on = t.id === front
        const { name, icon } = label(on ? { view: view as Place['view'], id } : t.place, docs, folders, tasks)
        return (
          <div key={t.id} className="tab" data-on={on || undefined}>
            <button
              role="tab"
              aria-selected={on}
              className="tab-go"
              title={name}
              onClick={() => switchTab(t.id)}
              onAuxClick={(e) => e.button === 1 && closeTab(t.id)}
            >
              {icon} <span>{name}</span>
            </button>
            {closable && (
              <button className="tab-x" aria-label={`Close ${name}`} title="Close tab" onClick={() => closeTab(t.id)}>
                <X />
              </button>
            )}
          </div>
        )
      })}
      {tabs.length < MAX_TABS && (
        <button className="tab-new" aria-label="New tab" title="New tab" onClick={() => newTab()}>
          <Plus />
        </button>
      )}
    </div>
  )
}
