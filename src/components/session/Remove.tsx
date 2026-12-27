import { useState } from 'react'
import { Sheet } from '@/components/run/dialogs'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { attempt, type Run } from '@/lib/runs'
import { isLive, showQuick } from '@/lib/sessions'
import { getState } from '@/lib/store'

/** A session can go once it has stopped, unless it was merged: that one is the record of what reached your code. */
export const canRemove = (run: Run) => Boolean(desktop) && !isLive(run) && run.status !== 'merged'

/** Asks first: what a session wrote goes with it, and can't be brought back. */
export function RemoveDialog({ run, open, onOpenChange }: { run: Run; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const remove = async () => {
    setBusy(true)
    const done = await attempt('It wasn’t removed', async () => (await desktop!.run('discard', run.id), true))
    setBusy(false)
    if (!done) return
    onOpenChange(false)
    // Back to a new one, if this was the session on screen.
    if (getState().view === 'session' && getState().sessionId === run.id) showQuick()
  }
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Remove this session?"
      about={
        run.inplace
          ? `“${run.title}” and its undo points are removed. This can’t be undone. Your folder stays exactly as it is now, with what it changed still in it.`
          : run.files.length
            ? `“${run.title}” and what it wrote are discarded. This can’t be undone. Your own code stays as it is.`
            : `“${run.title}” is removed. This can’t be undone.`
      }
    >
      <footer>
        <Button variant="outline" autoFocus onClick={() => onOpenChange(false)}>
          Keep it
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => void remove()}>
          Remove
        </Button>
      </footer>
    </Sheet>
  )
}
