import { useEffect, useState } from 'react'
import { JOBS } from '@/components/run/jobs'
import { Sheet } from '@/components/run/dialogs'
import { desktop } from '@/lib/desktop'
import type { Run } from '@/lib/runs'

function Shot({ id, shot }: { id: string; shot: NonNullable<Run['shots']>[number] }) {
  const [src, setSrc] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let made = ''
    let gone = false
    void desktop!.run('shot', id, shot.n).then(
      (bytes) => {
        if (!bytes || gone) return
        made = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
        setSrc(made)
      },
      () => {},
    )
    return () => {
      gone = true
      URL.revokeObjectURL(made)
    }
  }, [id, shot.n])
  if (!src) return null
  const name = shot.by === 'write' ? 'Seen by the writer' : shot.by === 'tests' ? 'Seen by the tester' : 'Seen by a reviewer'
  const look = JOBS[shot.by]
  return (
    <li>
      <button type="button" aria-label={`${name}: ${shot.url}`} title={name} onClick={() => setOpen(true)}>
        <img src={src} alt="" />
        <span className="job-mark" data-ink={look.ink}>
          <look.Icon />
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={name} about={shot.url} wide>
        <img className="shot-large" src={src} alt="" />
      </Sheet>
    </li>
  )
}
/** What the agents looked at while they worked. */
export const Shots = ({ run }: { run: Run }) =>
  run.shots?.length ? (
    <ul className="run-shots" aria-label="Screenshots">
      {run.shots.slice(-6).map((s) => (
        <Shot key={s.n} id={run.id} shot={s} />
      ))}
    </ul>
  ) : null
