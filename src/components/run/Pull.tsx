import { Download, RefreshCw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Brand } from '@/components/Brand'
import { JobMenu } from '@/components/run/menus'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { tellSession } from '@/lib/lead'
import { attempt, keepSetup, lastSetup, usualJobs, useRuns, type Job, type Run } from '@/lib/runs'

/** Who gives it a last look. Nothing is sent by this. */
export function PreparePull({ run, onDone }: { run: Run; onDone: () => void }) {
  const agents = useRuns((s) => s.agents)
  const [picked, setPicked] = useState<Job | undefined>(run.jobs.pull ?? lastSetup().pull)
  const there =
    picked && (!agents || agents.some((a) => a.id === picked.provider && a.state === 'ready' && a.models.some(([m]) => m === picked.model)))
  const job = there ? picked : usualJobs(agents ?? []).pull!
  return (
    <div className="needs-you">
      <p>
        One more model checks the change against what’s on GitHub now, and writes the pull request for you to read. Nothing is sent until
        you press Open pull request.
      </p>
      <div>
        <JobMenu label="Checks it" job={job} onChange={setPicked} />
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!agents}
          onClick={() => {
            keepSetup({ pull: job })
            onDone()
            void attempt('It couldn’t be prepared', () => desktop!.run('draft', run.id, job))
          }}
        >
          {agents ? 'Prepare it' : 'Finding your agents'}
        </Button>
      </div>
    </div>
  )
}

/** The pull request, to read and change before it goes anywhere. */
export function Pull({ run, onAgain }: { run: Run; onAgain: () => void }) {
  const pull = run.pull!
  const [title, setTitle] = useState(pull.title)
  const [body, setBody] = useState(pull.body)
  const [busy, setBusy] = useState('')
  const act = async (doing: string, problem: string, work: () => Promise<unknown>) => {
    setBusy(doing)
    const done = await attempt(problem, async () => (await work(), true))
    setBusy('')
    return !!done
  }
  const { id } = run
  // You may have merged it on GitHub since.
  useEffect(() => {
    if (pull.url) void desktop!.run('pull-news', id).catch(() => {})
  }, [id, pull.url])
  const changed = !!run.head && run.head !== pull.commit
  const link = (
    <a href={pull.url} target="_blank" rel="noopener noreferrer">
      <Brand id="github" /> See it on GitHub
    </a>
  )

  if (pull.url)
    return (
      <section className="pull" aria-label="Pull request">
        <h4>
          <Brand id="github" /> {pull.title}
        </h4>
        <p className="run-quiet">
          {pull.closed ? 'Closed on GitHub without being merged.' : `Open in ${pull.repo}. Merge it there when you’re happy with it.`}
        </p>
        <div className="pull-foot">
          {changed && !pull.closed && (
            <Button size="sm" disabled={!!busy} onClick={() => void act('Sending', 'It wasn’t sent', () => desktop!.run('push', id))}>
              {busy === 'Sending' ? busy : 'Send the new changes'}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={() => void act('Checking', 'GitHub couldn’t be asked', () => desktop!.run('pull-news', id))}
          >
            <RefreshCw /> {busy === 'Checking' ? busy : 'Check if it’s merged'}
          </Button>
          <Button size="sm" variant="outline" asChild>
            {link}
          </Button>
        </div>
      </section>
    )

  const watch = [
    changed && 'The work has changed since this was written. Prepare it again.',
    !pull.fits &&
      `It clashes with what’s on ${pull.base} on GitHub now. Bring those changes into your code and start the step again, or sort it out on GitHub.`,
    pull.check === 'fails' && `Your check fails once this is put together with the latest ${pull.base}.`,
    pull.secrets.length > 0 && `This may contain a key or password: ${pull.secrets.join(', ')}. Once it’s on GitHub, treat it as seen.`,
    pull.extra.length > 0 &&
      `${pull.extra.length === 1 ? 'One commit' : `${pull.extra.length} commits`} of yours on ${pull.base} ${pull.extra.length === 1 ? 'isn’t' : 'aren’t'} on GitHub yet and would come along: ${pull.extra.slice(0, 4).join('; ')}${pull.extra.length > 4 ? '…' : ''}`,
  ].filter((w): w is string => !!w)
  return (
    <section className="pull" aria-label="Pull request">
      <h4>
        <Brand id="github" /> Pull request, not sent yet
      </h4>
      <input aria-label="Pull request title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      <textarea aria-label="Pull request description" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
      {watch.length > 0 && (
        <ul className="run-warn">
          {watch.map((w) => (
            <li key={w}>
              <TriangleAlert /> {w}
            </li>
          ))}
        </ul>
      )}
      {pull.concerns.length > 0 && (
        <div className="pull-concerns">
          <p>Worth putting right first:</p>
          <ul>
            {pull.concerns.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={() =>
              void act('Asking', 'It wasn’t sent', () =>
                tellSession(run, `Please put these right:\n${pull.concerns.map((c) => `- ${c}`).join('\n')}`),
              )
            }
          >
            Ask the writer to fix them
          </Button>
        </div>
      )}
      <div className="pull-foot">
        <span className="run-quiet">
          {pull.repo}, into {pull.base}
        </span>
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={onAgain}>
          Prepare again
        </Button>
        <Button
          size="sm"
          variant={watch.length ? 'outline' : 'default'}
          disabled={!!busy || changed || !title.trim()}
          onClick={() =>
            void act('Opening', 'The pull request wasn’t opened', () => desktop!.run('open-pull', id, { title, body })).then(
              (ok) => ok && toast('Pull request opened'),
            )
          }
        >
          <Brand id="github" /> {busy === 'Opening' ? 'Opening' : watch.length ? 'Open pull request anyway' : 'Open pull request'}
        </Button>
      </div>
    </section>
  )
}

/** Work merged on GitHub isn't in your own folder until you bring it in. */
export function Bring({ run }: { run: Run }) {
  const [busy, setBusy] = useState(false)
  if (!run.pull?.url || run.pull.here) return null
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void attempt('It wasn’t brought in', async () => (await desktop!.run('bring', run.id), true)).then((ok) => {
          setBusy(false)
          if (ok) toast(`Your ${run.pull!.base} is up to date`)
        })
      }}
    >
      <Download /> Bring it into my code
    </Button>
  )
}
