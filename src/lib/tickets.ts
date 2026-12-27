import { Bug, ChevronsUp, Minus, SignalHigh, SignalLow, SignalMedium, Sparkles, SquareCheck, type LucideIcon } from 'lucide-react'
import type { Ink } from '@/editor/colors'
import { project, update, type Status, type Task } from './store'

/**
 * Tasks as tickets: each has a number that never changes, so it can be named in a note, a plan or a commit. The key
 * in front of the number comes from the project's name, the way a tracker's does.
 */
export type Priority = 'urgent' | 'high' | 'medium' | 'low'
export type TicketKind = 'task' | 'bug' | 'feature'

export const PRIORITY: Record<Priority | 'none', { label: string; Icon: LucideIcon; ink?: Ink }> = {
  urgent: { label: 'Urgent', Icon: ChevronsUp, ink: 'red' },
  high: { label: 'High', Icon: SignalHigh, ink: 'orange' },
  medium: { label: 'Medium', Icon: SignalMedium, ink: 'yellow' },
  low: { label: 'Low', Icon: SignalLow, ink: 'gray' },
  none: { label: 'No priority', Icon: Minus },
}
export const PRIORITIES: (Priority | 'none')[] = ['urgent', 'high', 'medium', 'low', 'none']
export const KIND: Record<TicketKind, { label: string; Icon: LucideIcon; ink: Ink }> = {
  task: { label: 'Task', Icon: SquareCheck, ink: 'blue' },
  bug: { label: 'Bug', Icon: Bug, ink: 'red' },
  feature: { label: 'Feature', Icon: Sparkles, ink: 'purple' },
}
export const KINDS: TicketKind[] = ['task', 'feature', 'bug']

/** "First project" is FP, "blot" is BLOT. Letters only, four at most. */
export function prefixOf(name: string) {
  const words = name.match(/[a-z0-9]+/gi) ?? []
  const made = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '')
  return made.slice(0, 4).toUpperCase() || 'BLOT'
}
export const keyOf = (task: Task) => `${prefixOf(project?.name ?? 'Blot')}-${task.n ?? 0}`

/** Puts a ticket in a column, just above another ticket or at the column's end. */
export function moveTicket(id: string, status: Status, before?: string) {
  update((s) => {
    const task = s.tasks.find((t) => t.id === id)
    if (!task || id === before) return {}
    const rest = s.tasks.filter((t) => t.id !== id)
    const moved = { ...task, status }
    let at = before ? rest.findIndex((t) => t.id === before) : -1
    // The end of a column is after the last ticket already in it.
    if (at < 0) at = rest.findLastIndex((t) => t.status === status) + 1 || rest.length
    return { tasks: [...rest.slice(0, at), moved, ...rest.slice(at)] }
  })
}
