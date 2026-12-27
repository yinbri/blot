import { createLucideIcon, Target } from 'lucide-react'
import type { Doc } from '@/lib/store'

/** Our own drawings for the things you see all day: every corner is a curve. Lucide does the rest. */
export const PageIcon = createLucideIcon('page', [
  ['rect', { x: 4.5, y: 3, width: 15, height: 18, rx: 5, key: 'a' }],
  ['path', { d: 'M9 9h6M9 13h6M9 17h2.5', key: 'b' }],
])
export const JournalIcon = createLucideIcon('journal', [
  ['rect', { x: 5.5, y: 3, width: 14.5, height: 18, rx: 5, key: 'a' }],
  ['path', { d: 'M3.5 8.5h4M3.5 15.5h4M12 8.5h3.5M12 12.5h2', key: 'b' }],
])
const folder = 'M3 9a4 4 0 0 1 4-4h1.7a3.6 3.6 0 0 1 2.8 1.3 3.6 3.6 0 0 0 2.8 1.3H17a4 4 0 0 1 4 4V15a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z'
export const FolderIcon = createLucideIcon('folder-round', [['path', { d: folder, key: 'a' }]])
export const NewFolderIcon = createLucideIcon('folder-round-plus', [
  ['path', { d: folder, key: 'a' }],
  ['path', { d: 'M12 11v4.4M9.8 13.2h4.4', key: 'b' }],
])
export const BoardIcon = createLucideIcon('board', [
  ['rect', { x: 3.5, y: 3.5, width: 7, height: 9.5, rx: 2.6, key: 'a' }],
  ['rect', { x: 13.5, y: 3.5, width: 7, height: 5.5, rx: 2.6, key: 'b' }],
  ['rect', { x: 3.5, y: 16, width: 7, height: 4.5, rx: 2.2, key: 'c' }],
  ['rect', { x: 13.5, y: 12, width: 7, height: 8.5, rx: 2.6, key: 'd' }],
])
/** A pen stroke that loops into a box. */
export const DrawingIcon = createLucideIcon('drawing', [
  ['rect', { x: 3.5, y: 3.5, width: 9, height: 8, rx: 3, key: 'a' }],
  ['path', { d: 'M8 11.5c0 5 1.5 8.8 4.4 8.8 3 0 2.6-4.8 5.1-4.8 1.7 0 2 2 3 2', key: 'b' }],
])
/** A tray with things in it: the note, board and plan for one job. */
export const WorkIcon = createLucideIcon('work', [
  ['rect', { x: 3, y: 8.5, width: 18, height: 12, rx: 4.5, key: 'a' }],
  ['path', { d: 'M6 5.6h12M8.8 13.2a3.3 3.3 0 0 0 6.4 0', key: 'b' }],
])
export const TasksIcon = createLucideIcon('tasks', [
  ['circle', { cx: 12, cy: 12, r: 8.8, key: 'a' }],
  ['path', { d: 'm8.4 12.3 2.5 2.5 4.8-5.1', key: 'b' }],
])
/** A path that forks: two ways it could have gone. */
export const DecisionsIcon = createLucideIcon('decisions', [
  ['circle', { cx: 6, cy: 5.2, r: 2.2, key: 'a' }],
  ['circle', { cx: 18, cy: 5.2, r: 2.2, key: 'b' }],
  ['path', { d: 'M6 7.4c0 5 6 3.6 6 8.6M18 7.4c0 5-6 3.6-6 8.6v4.8', key: 'c' }],
])
/** A round table with three seats at it. */
export const CouncilIcon = createLucideIcon('council', [
  ['circle', { cx: 12, cy: 13, r: 4.2, key: 'a' }],
  ['circle', { cx: 12, cy: 4.4, r: 1.9, key: 'b' }],
  ['circle', { cx: 4.4, cy: 18.2, r: 1.9, key: 'c' }],
  ['circle', { cx: 19.6, cy: 18.2, r: 1.9, key: 'd' }],
])
export const WriteIcon = createLucideIcon('write', [
  ['path', { d: 'M12 4H9a5 5 0 0 0-5 5v6a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5v-3', key: 'a' }],
  ['path', { d: 'M17.3 4.1a1.9 1.9 0 0 1 2.7 2.7l-6.4 6.4-3.4.7.7-3.4Z', key: 'b' }],
])

/** A window with one side marked, for the two panels. */
export const Side = ({ right }: { right?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="3.5" />
    <path d={right ? 'M16.5 9v6' : 'M7.5 9v6'} />
  </svg>
)

/** The emoji you gave it, or a plain icon for its kind. */
export function DocIcon({ doc }: { doc?: Pick<Doc, 'kind' | 'icon'> }) {
  if (doc?.icon)
    return (
      <i className="emoji" aria-hidden="true">
        {doc.icon}
      </i>
    )
  if (doc?.kind === 'plan') return <Target data-tone="plan" />
  return doc?.kind === 'day' ? <JournalIcon data-tone="journal" /> : <PageIcon />
}
