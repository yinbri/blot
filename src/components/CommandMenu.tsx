import { openAppearance } from '@/components/Appearance'
import { Command } from 'cmdk'
import { Palette, Download, Columns2, ImageIcon, Link2, StickyNote, Moon, Plus, Sun } from 'lucide-react'
import { BoardIcon, DecisionsIcon, JournalIcon, DocIcon, TasksIcon, WorkIcon } from '@/components/icons'
import { Dialog } from 'radix-ui'
import { kindOf, titleOf } from '@/board/find'
import { newPlan } from '@/lib/plan'
import { desktop } from '@/lib/desktop'
import { saveCopy } from '@/lib/copy'
import { getState, go, newPage, openDoc, showSource, update, useStore } from '@/lib/store'
import { dayKey } from '@/lib/utils'
import { besideWork, newWork, workHere } from '@/lib/work'

/** Opens instantly on purpose: it is used too often to make anyone wait for it. */
export function CommandMenu({ open, onOpenChange, onTheme }: { open: boolean; onOpenChange: (o: boolean) => void; onTheme: () => void }) {
  const docs = useStore((s) => s.docs)
  const tasks = useStore((s) => s.tasks)
  const board = useStore((s) => s.board)
  const dark = useStore((s) => s.theme === 'dark')
  const run = (fn: () => void) => () => {
    onOpenChange(false)
    fn()
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="command" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Command loop>
            <Command.Input placeholder="Search work, notes, inspiration and tasks" />
            <Command.List>
              <Command.Empty>Nothing matches that.</Command.Empty>
              <Command.Group heading="Go to">
                <Command.Item onSelect={run(() => openDoc(dayKey()))}>
                  <JournalIcon data-tone="journal" /> Today
                </Command.Item>
                <Command.Item onSelect={run(() => go('board'))}>
                  <BoardIcon data-tone="board" /> Inspiration
                </Command.Item>
                <Command.Item onSelect={run(() => go('tasks'))}>
                  <TasksIcon data-tone="tasks" /> Tasks
                </Command.Item>
                <Command.Item onSelect={run(() => go('decisions'))}>
                  <DecisionsIcon data-tone="decisions" /> Decisions
                </Command.Item>
              </Command.Group>
              <Command.Group heading="Do">
                <Command.Item onSelect={run(newWork)}>
                  <WorkIcon /> New piece of work
                </Command.Item>
                <Command.Item onSelect={run(newPage)}>
                  <Plus /> New note
                </Command.Item>
                <Command.Item onSelect={run(newPlan)}>
                  <Plus /> New plan
                </Command.Item>
                <Command.Item
                  onSelect={run(() => {
                    const s = getState(),
                      here = workHere(s)
                    if (s.split) update({ split: null })
                    else if (here) besideWork(here.id, here.side === 'refs' ? 'note' : 'refs')
                    else update({ split: s.view === 'board' ? 'today' : 'board' })
                  })}
                >
                  <Columns2 /> Split the view
                </Command.Item>
                <Command.Item value="Appearance look font theme size width notes" onSelect={run(openAppearance)}>
                  <Palette /> Appearance
                </Command.Item>
                <Command.Item onSelect={run(onTheme)}>
                  {dark ? <Sun /> : <Moon />} {dark ? 'Light mode' : 'Dark mode'}
                </Command.Item>
                {!desktop && (
                  <Command.Item value="Save a copy export download backup desktop app" onSelect={run(saveCopy)}>
                    <Download /> Save a copy for the desktop app
                  </Command.Item>
                )}
              </Command.Group>
              <Command.Group heading="Work, notes and plans">
                {Object.values(docs).map((d) => (
                  <Command.Item key={d.id} value={`${d.title} ${d.id}`} onSelect={run(() => openDoc(d.id))}>
                    <DocIcon doc={d} /> <span>{d.title || (d.kind === 'day' ? d.id : 'Untitled')}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Tasks">
                {tasks.map((t) => (
                  <Command.Item
                    key={t.id}
                    value={`${t.title} ${t.id}`}
                    onSelect={run(() => (t.source ? showSource(t.source) : go('tasks')))}
                  >
                    <TasksIcon data-tone="tasks" /> <span>{t.title}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Inspiration">
                {board.map((b) => (
                  <Command.Item
                    key={b.id}
                    value={`${titleOf(b)} ${(b.tags ?? []).join(' ')} ${kindOf(b)} ${b.id}`}
                    onSelect={run(() => update({ view: 'board', boardFolder: '', boardOpen: b.id }))}
                  >
                    {b.type === 'link' ? <Link2 /> : b.type === 'note' ? <StickyNote /> : <ImageIcon />} <span>{titleOf(b)}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
