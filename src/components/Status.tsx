import { CircleAlert, CircleX, GitMerge, LoaderCircle, type LucideIcon } from 'lucide-react'
import type { Tone, WorkStatus } from '@/lib/status'

const ICON: Partial<Record<Tone, LucideIcon>> = { working: LoaderCircle, needs: CircleAlert, ready: GitMerge, failed: CircleX }
/** How a piece of work stands: a mark, and the words beside it unless there's only room for the mark. */
export function Status({ status, bare }: { status: Pick<WorkStatus, 'tone' | 'label'>; bare?: boolean }) {
  const Icon = ICON[status.tone]
  return (
    <span className="status" data-status={status.tone} title={bare ? status.label : undefined}>
      {Icon && (
        <Icon
          className={status.tone === 'working' ? 'is-turning' : undefined}
          aria-hidden={!bare}
          aria-label={bare ? status.label : undefined}
        />
      )}
      {!bare && <span>{status.label}</span>}
    </span>
  )
}
