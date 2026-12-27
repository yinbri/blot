import { Check, ChevronDown, CornerUpRight, Folder, GitBranch, Laptop, MonitorDown, User, Users, Workflow } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/components/Brand'
import { FolderMenu } from '@/components/run/FolderMenu'
import { ACCESS, AccessMenu, JobMenu } from '@/components/run/menus'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { desktop } from '@/lib/desktop'
import { attempt, effortName, modelName, refreshCode, setInPlace, startFrom, useRuns, type Access, type Job, type Run } from '@/lib/runs'
import { isLive, quickSetup, startQuick, teamFor, usualJob } from '@/lib/sessions'

/*
 * The box you write to a session in. Its shape follows T3 Code's chat composer (apps/web/src/components/chat:
 * ChatComposer, ComposerPrimaryActions), MIT: a rounded surface, who and how along the bottom, and one round
 * button that sends, steers or stops depending on what the session is doing. See docs/credits.md.
 */

/** Where it works, under the box: which code folder, and which branch its own copy starts from. */
function Place({ run }: { run?: Run }) {
  const code = useRuns((s) => s.code)
  const from = useRuns((s) => s.from)
  const inplace = useRuns((s) => s.inplace)
  const [branches, setBranches] = useState<string[]>([])
  useEffect(refreshCode, [])
  if (!desktop)
    return (
      <p className="qs-place">
        <span>
          <MonitorDown /> Sessions run in the desktop app
        </span>
      </p>
    )
  // A session that's under way keeps the folder and branch it started with.
  if (run)
    return (
      <p className="qs-place">
        <span title={run.repo}>
          <Folder /> {run.repo?.split(/[\\/]/).filter(Boolean).at(-1) ?? code?.name}
        </span>
        {run.inplace ? (
          <span title="It works in your folder itself. Its changes are already there, and Undo takes the last one back.">
            <Laptop /> Your folder
          </span>
        ) : (
          <span title={`Its own copy, on ${run.branch}. Nothing reaches ${run.on || 'your code'} until you merge.`}>
            <Workflow /> Worktree
          </span>
        )}
        {run.on && (
          <span title={run.inplace ? 'The branch your folder was on' : 'The branch it started from and is merged into'}>
            <GitBranch /> {run.on}
          </span>
        )}
      </p>
    )
  const branch = from || code?.branch || ''
  return (
    <div className="qs-place">
      <FolderMenu className="qs-pick" />
      {code?.here && (
        <Menu onOpenChange={(open) => open && void desktop!.branches().then(setBranches, () => setBranches([]))}>
          <MenuTrigger
            className="qs-pick"
            title={
              inplace
                ? 'The session works in your folder itself, like a terminal agent. Undo takes back its last change.'
                : 'The session works in a copy of its own (a Git worktree). Nothing reaches your branch until you merge.'
            }
          >
            {inplace ? <Laptop /> : <Workflow />} {inplace ? 'Your folder' : 'Worktree'} <ChevronDown />
          </MenuTrigger>
          <MenuContent align="start" side="top">
            <p className="menu-label">Runs on</p>
            <MenuItem>
              <Laptop /> Local
              <Check className="menu-check" />
            </MenuItem>
            <hr />
            {inplace ? (
              // In your own folder it works on whatever branch the folder is on.
              <MenuItem disabled title="Turn Worktree on to start from another branch">
                <GitBranch /> Branch
                <span className="menu-value">{code.branch || 'none'}</span>
              </MenuItem>
            ) : (
              <MenuSub label="Branch" value={branch || 'none'} Icon={GitBranch}>
                {branches.length === 0 && <p className="menu-label">No branches yet</p>}
                {branches.map((b) => (
                  <MenuItem key={b} onSelect={() => startFrom(b)}>
                    <GitBranch /> {b}
                    {b === branch && <Check className="menu-check" />}
                  </MenuItem>
                ))}
              </MenuSub>
            )}
            <MenuItem
              role="menuitemcheckbox"
              aria-checked={!inplace}
              title={
                inplace
                  ? 'Off: it edits your folder itself. Turn on to work in a copy and merge when you’re happy'
                  : 'On: it works in a copy of its own. Turn off to edit your folder itself'
              }
              onSelect={(e) => {
                // The menu stays open, so the switch is seen to move.
                e.preventDefault()
                setInPlace(!inplace)
              }}
            >
              <Workflow /> Worktree
              <i className="menu-switch" data-on={!inplace || undefined} />
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
      {from && !inplace && (
        <span title={`It starts from ${from}. To merge it, your folder has to be on ${from}.`}>
          <GitBranch /> {from}
        </span>
      )}
    </div>
  )
}

/** Who would do what, said before you start. The others come from how your steps are set up. */
function Lineup({ job }: { job: Job }) {
  const agents = useRuns((s) => s.agents)
  const { jobs, check } = teamFor(job)
  const part = (does: string, j: Job) => (
    <span>
      <Brand id={j.provider} size={12} /> {modelName(agents, j)} {does}
    </span>
  )
  return (
    <p className="qs-place qs-lineup">
      {part('writes', jobs.write)}
      {jobs.tests && part('tests', jobs.tests)}
      {part('reviews', jobs.review)}
      <span>
        {check ? (
          <>
            Blot proves it with <code>{check}</code>
          </>
        ) : (
          'No check is set for this folder, so nothing is run to prove it'
        )}
      </span>
    </p>
  )
}

/** Without a session it starts one; with one, it writes to it. */
export function SessionComposer({ run, autoFocus }: { run?: Run; autoFocus?: boolean }) {
  const agents = useRuns((s) => s.agents)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Job | null>(null)
  const [access, setAccess] = useState<Access>(() => quickSetup().access ?? 'auto')
  const [wantsTeam, setTeam] = useState(() => !!quickSetup().team)
  // A team needs copies to test and review in, so in your own folder it's one agent.
  const inplace = useRuns((s) => s.inplace)
  const team = wantsTeam && !inplace
  const input = useRef<HTMLTextAreaElement>(null)
  // Read afresh each time, because the agents arrive a moment after the page does.
  const job = picked ?? usualJob()
  const working = !!run && isLive(run)
  const asked = run?.asking?.kind === 'question'
  const words = text.trim()
  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus, run?.id])
  // A message's own controls can put words here: its text to send again, or a quote to answer.
  useEffect(() => {
    const put = (e: Event) => {
      const { text: words, quote } = (e as CustomEvent<{ text: string; quote: boolean }>).detail
      const lines = words.trim().split('\n')
      const quoted = `${lines
        .slice(0, 6)
        .map((l) => `> ${l}`)
        .join('\n')}${lines.length > 6 ? '\n> …' : ''}\n\n`
      // What's already written stays: a quote goes above it, and words to send again go below.
      setText((was) => (quote ? quoted + was : was.trim() ? `${was.trimEnd()}\n\n${words}` : words))
      requestAnimationFrame(() => {
        const box = input.current
        if (!box) return
        box.focus()
        box.setSelectionRange(box.value.length, box.value.length)
      })
    }
    window.addEventListener('blot:compose', put)
    return () => window.removeEventListener('blot:compose', put)
  }, [])

  const send = async () => {
    if (!words || busy || !desktop) return
    setBusy(true)
    const sent = run
      ? await attempt('It wasn’t sent', async () => (await desktop!.run('tell', run.id, words), true))
      : !!job && (await startQuick(words, job, access, team))
    if (sent) setText('')
    setBusy(false)
  }
  const stop = () => run && void attempt('It couldn’t be stopped', () => desktop!.run('answer', run.id, { value: 'stop' }))
  const stopping = working && !words
  return (
    <div className="qs-composer-wrap">
      <form
        className="qs-composer"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea
          ref={input}
          rows={1}
          aria-label={run ? 'Message this session' : 'What should change'}
          value={text}
          disabled={!desktop}
          placeholder={
            !desktop
              ? 'Open Blot’s desktop app to start a session'
              : asked
                ? 'Answer its question'
                : working
                  ? 'Say something. It reads this at its next turn'
                  : run
                    ? 'Ask for a change, or why it did something'
                    : 'Ask for a change, or ask about your code'
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            void send()
          }}
        />
        <div className="qs-composer-foot">
          {run ? (
            <>
              {run.status === 'merged' || run.status === 'discarded' ? (
                <span className="qs-fixed" title="The agent this session used">
                  <Brand id={run.jobs.write.provider} /> <b>{modelName(agents, run.jobs.write)}</b>{' '}
                  <span>{effortName(run.jobs.write.effort)}</span>
                </span>
              ) : (
                // It stays with the agent it started with, and can move between that agent's models as it goes.
                <JobMenu
                  job={run.jobs.write}
                  label={working ? 'Model, from its next turn' : 'Model'}
                  only={[run.jobs.write.provider]}
                  align="start"
                  onChange={(job) => void attempt('The model wasn’t changed', () => desktop!.run('model', run.id, job))}
                />
              )}
              <span className="qs-fixed" title={ACCESS.find((a) => a.id === run.access)?.about}>
                {ACCESS.find((a) => a.id === run.access)?.name}
              </span>
            </>
          ) : job ? (
            <>
              <JobMenu job={job} label={team ? 'Who writes it' : 'Who does it'} align="start" onChange={setPicked} />
              <AccessMenu access={access} onChange={setAccess} />
              <button
                type="button"
                className="qs-team press"
                aria-pressed={team}
                disabled={inplace}
                title={
                  inplace
                    ? 'A team tests and reviews in copies of your code. Turn Worktree on to use one'
                    : team
                      ? 'Others test and review what it writes. Press for one agent alone'
                      : 'One agent alone. Press to have others test and review it'
                }
                onClick={() => setTeam(!wantsTeam)}
              >
                {team ? <Users /> : <User />} {team ? 'Team' : 'Alone'}
              </button>
            </>
          ) : (
            <span className="qs-fixed">{!desktop ? 'Desktop app only' : agents ? 'No agent is signed in' : 'Looking for your agents'}</span>
          )}
          {stopping ? (
            <button type="button" className="qs-send press" aria-label="Stop" title="Stop" onClick={stop}>
              <span className="qs-stop" />
            </button>
          ) : (
            <button
              type="submit"
              className="qs-send press"
              aria-label={working ? 'Send, for its next turn' : 'Send'}
              title={working ? 'Send. It reads this at its next turn' : 'Send'}
              disabled={!words || busy || !desktop || (!run && !job)}
            >
              {working ? (
                <CornerUpRight />
              ) : (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path
                    d="M7 11.5V2.5M7 2.5L3 6.5M7 2.5L11 6.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          )}
        </div>
      </form>
      {!run && team && job && <Lineup job={job} />}
      <Place run={run} />
    </div>
  )
}
