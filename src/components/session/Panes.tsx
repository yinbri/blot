import { ArrowLeft, Bot, Check, FileDiff, Folder, FolderGit2, GitBranch, Info, LoaderCircle, Plus, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AskPanel } from '@/components/AskPanel'
import { Blot } from '@/components/blot/Blot'
import { Brand } from '@/components/Brand'
import { Diff, readDiff } from '@/components/run/Diff'
import { canRemove, RemoveDialog } from '@/components/session/Remove'
import { desktop } from '@/lib/desktop'
import { modelName, useRuns, type Role, type Run, type StageName } from '@/lib/runs'
import { isLive, tokens, usedBy } from '@/lib/sessions'
import { savedTabs, saveTabs, type PaneId, type Tabs } from '@/lib/panes'
import { getState, update, useStore } from '@/lib/store'

/* Beside a session, the panel on the right holds more than Blot: what the session changed, its files, and where it's working.
   The tabs and the list you pick a pane from follow the side panels of T3 Code and Claude Code. */

const PANES: { id: PaneId; name: string; Icon: typeof Info }[] = [
  { id: 'changes', name: 'Changes', Icon: FileDiff },
  { id: 'files', name: 'Files', Icon: Folder },
  { id: 'details', name: 'Details', Icon: Info },
]
/** Code needs more room than a chat does. */
const ROOMY = 560

const counts = (run: Run) => ({
  added: run.files.reduce((n, f) => n + f.added, 0),
  removed: run.files.reduce((n, f) => n + f.removed, 0),
})
const Count = ({ added, removed }: { added: number; removed: number }) => (
  <span className="qs-count">
    <ins>+{added}</ins> <del>−{removed}</del>
  </span>
)
/** Whether its code is still kept apart, so there's something to read. */
const kept = (run: Run) => run.status !== 'merged' && run.status !== 'discarded'

/** Asks the desktop side for something about a session, again whenever `when` changes. */
function useAsked<T>(ask: () => Promise<T> | undefined, when: string) {
  const [got, setGot] = useState<{ when: string; value?: T; problem?: string }>({ when: '' })
  useEffect(() => {
    let on = true
    Promise.resolve(ask())
      .then((value) => on && setGot({ when, value }))
      .catch((e: Error) => on && setGot({ when, problem: e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') }))
    return () => void (on = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when])
  return got.when === when ? got : { when, value: undefined, problem: undefined }
}

function ChangesPane({ run }: { run: Run }) {
  const when = `${run.id} ${run.status} ${run.head ?? ''} ${run.files.map((f) => `${f.path}${f.added}${f.removed}`).join()}`
  const asked = useAsked(() => (kept(run) && run.files.length ? desktop?.run('diff', run.id) : undefined), when)
  const files = useMemo(() => readDiff(asked.value ?? ''), [asked.value])
  return (
    <div className="spane">
      <header className="spane-head">
        <span className="spane-route">
          {run.on ?? 'your code'} <i>→</i> <code title={run.branch}>{run.branch}</code>
        </span>
        {run.files.length > 0 && <Count {...counts(run)} />}
      </header>
      <div className="spane-body">
        {!run.files.length ? (
          <p className="spane-empty">{isLive(run) ? 'Nothing is changed yet.' : 'Nothing was changed.'}</p>
        ) : !kept(run) ? (
          <>
            <p className="spane-empty">
              {run.status === 'merged' ? `Merged into ${run.on}. These are part of your code now.` : 'This session was removed.'}
            </p>
            <ul className="spane-list">
              {run.files.map((f) => (
                <li key={f.path}>
                  <code>{f.path}</code> <Count added={f.added} removed={f.removed} />
                </li>
              ))}
            </ul>
          </>
        ) : asked.problem ? (
          <p className="spane-empty">{asked.problem}</p>
        ) : asked.value === undefined ? (
          <p className="spane-empty">Reading the changes…</p>
        ) : (
          <>
            <Diff files={files} />
            {asked.value.length >= 400_000 && <p className="spane-empty">It’s too long to show all of it. The rest is in the copy.</p>}
          </>
        )}
      </div>
    </div>
  )
}

function FilesPane({ run }: { run: Run }) {
  const [find, setFind] = useState('')
  const [reading, setReading] = useState('')
  const when = `${run.id} ${run.status} ${run.head ?? ''} ${run.files.length}`
  const tree = useAsked(() => (kept(run) ? desktop?.run('tree', run.id) : undefined), when)
  const file = useAsked(() => (reading ? desktop?.run('file', run.id, reading) : undefined), `${when} ${reading}`)
  const changed = useMemo(() => new Map(run.files.map((f) => [f.path, f])), [run.files])
  const shown = useMemo(() => {
    const all = tree.value ?? []
    const q = find.trim().toLowerCase()
    const hits = q ? all.filter((p) => p.toLowerCase().includes(q)) : all
    // What it touched comes first: that's usually what you came to read.
    return [...hits.filter((p) => changed.has(p)), ...hits.filter((p) => !changed.has(p))]
  }, [tree.value, find, changed])
  if (reading)
    return (
      <div className="spane">
        <header className="spane-head">
          <button className="spane-back" onClick={() => setReading('')} aria-label="Back to the files">
            <ArrowLeft />
          </button>
          <code className="spane-path" title={reading}>
            {reading}
          </code>
        </header>
        <div className="spane-body">
          {file.problem ? (
            <p className="spane-empty">{file.problem}</p>
          ) : !file.value ? (
            <p className="spane-empty">Reading…</p>
          ) : file.value.binary ? (
            <p className="spane-empty">Not a text file</p>
          ) : (
            <>
              <div className="diff-rows spane-file">
                {file.value.text
                  .replace(/\r?\n$/, '')
                  .split(/\r?\n/)
                  .map((line, n) => (
                    <div key={n}>
                      <i>{n + 1}</i>
                      <i />
                      <b />
                      <code>{line || ' '}</code>
                    </div>
                  ))}
              </div>
              {file.value.cut && <p className="spane-empty">It’s too long to show all of it.</p>}
            </>
          )}
        </div>
      </div>
    )
  return (
    <div className="spane">
      <header className="spane-head">
        <label className="spane-find">
          <Search />
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a file" aria-label="Find a file" />
        </label>
      </header>
      <div className="spane-body">
        {!kept(run) ? (
          <p className="spane-empty">This session’s code is no longer kept apart.</p>
        ) : tree.problem ? (
          <p className="spane-empty">{tree.problem}</p>
        ) : !tree.value ? (
          <p className="spane-empty">Reading the files…</p>
        ) : !shown.length ? (
          <p className="spane-empty">No file by that name.</p>
        ) : (
          <ul className="spane-list spane-files">
            {shown.slice(0, 400).map((p) => {
              const cut = p.lastIndexOf('/') + 1
              const f = changed.get(p)
              return (
                <li key={p}>
                  <button onClick={() => setReading(p)} title={p}>
                    <code>
                      <span>{p.slice(0, cut)}</span>
                      {p.slice(cut)}
                    </code>
                    {f && <Count added={f.added} removed={f.removed} />}
                  </button>
                </li>
              )
            })}
            {shown.length > 400 && <li className="spane-empty">and {shown.length - 400} more. Type to find one.</li>}
          </ul>
        )}
      </div>
    </div>
  )
}

const ROLES: [Role, string, StageName][] = [
  ['write', 'Writer', 'write'],
  ['tests', 'Tester', 'tests'],
  ['review', 'Reviewer', 'review'],
]
const MARK = { working: LoaderCircle, done: Check, failed: X, stopped: X } as const
const ACCESS: Record<string, string> = {
  ask: 'Stops after each change for you to look',
  auto: 'Works alone, in its own copy',
  full: 'Full access',
}
const Row = ({ Icon, children, note }: { Icon: typeof Info; children: ReactNode; note?: ReactNode }) => (
  <li>
    <Icon /> <span>{children}</span> {note && <i>{note}</i>}
  </li>
)

/** Where it's working, who is on it, and what it has used and changed. */
function DetailsPane({ run, onPane }: { run: Run; onPane: (id: PaneId) => void }) {
  const known = useRuns((s) => s.agents)
  const code = useRuns((s) => s.code)
  const live = isLive(run)
  const used = usedBy(run)
  const subs = run.agents ?? []
  const [removing, setRemoving] = useState(false)
  const roles = ROLES.filter(([role]) =>
    role === 'write' ? true : run.kind !== 'small' && (role !== 'tests' || (run.check && run.jobs.tests)),
  )
  return (
    <div className="spane">
      <div className="spane-body spane-details">
        <h3>Where it works</h3>
        <ul>
          <Row Icon={FolderGit2} note={run.inplace ? 'Your folder itself' : kept(run) ? 'A copy of its own' : undefined}>
            {code?.name ?? 'Your code'}
          </Row>
          {run.inplace ? (
            <Row Icon={GitBranch} note="not committed">
              <code>{run.on || 'no branch'}</code>
            </Row>
          ) : (
            <Row Icon={GitBranch} note={run.status === 'merged' ? 'Merged' : `from ${run.on ?? 'your code'}`}>
              <code title={run.branch}>{run.branch}</code>
            </Row>
          )}
          <Row Icon={Info}>
            {run.inplace && run.access === 'auto' ? 'Works alone, in your folder' : (ACCESS[run.access ?? ''] ?? 'Works alone')}
          </Row>
          {run.check && (
            <Row Icon={Check} note="check">
              <code>{run.check}</code>
            </Row>
          )}
        </ul>
        <h3>Agents</h3>
        <ul className="spane-agents">
          {roles.map(([role, name, stage]) => {
            const job = run.jobs[role] ?? run.jobs.write
            const state = run.stages[stage]?.state
            const mine = run.usage?.[role]
            return (
              <li key={role} data-state={state === 'working' && live ? 'working' : state}>
                <p>
                  <Brand id={job.provider} size={14} /> <b>{name}</b> <span>{modelName(known, job)}</span>
                  <i>
                    {state === 'working' && live
                      ? 'Working'
                      : state === 'done'
                        ? 'Done'
                        : state === 'failed'
                          ? 'Couldn’t finish'
                          : state
                            ? 'Stopped'
                            : 'Waiting'}
                    {mine && ` · ${tokens(mine.in + mine.out)}`}
                  </i>
                </p>
                {subs
                  .filter((a) => a.role === role)
                  .map((a) => {
                    const status = a.status === 'working' && !live ? 'stopped' : a.status
                    const Mark = MARK[status]
                    return (
                      <button
                        key={a.id}
                        data-status={status}
                        title={a.prompt?.slice(0, 400)}
                        onClick={() => window.dispatchEvent(new CustomEvent('blot:agent', { detail: a.id }))}
                      >
                        <Bot /> <span>{a.title ?? 'Subagent'}</span> <Mark aria-label={status} />
                      </button>
                    )
                  })}
              </li>
            )
          })}
        </ul>
        {used && (
          <>
            <h3>Usage</h3>
            <ul>
              <li>
                <span>Read</span> <i>{tokens(used.in)} tokens</i>
              </li>
              <li>
                <span>Read again from its cache</span> <i>{tokens(used.cached)}</i>
              </li>
              <li>
                <span>Written</span> <i>{tokens(used.out)}</i>
              </li>
              {used.cost > 0 && (
                <li>
                  <span>Cost at list prices</span> <i>${used.cost.toFixed(2)}</i>
                </li>
              )}
            </ul>
          </>
        )}
        <h3>Changes</h3>
        <ul>
          <li>
            <button className="spane-link" onClick={() => onPane('changes')}>
              <FileDiff />
              <span>{run.files.length === 1 ? '1 file' : `${run.files.length} files`}</span>
              <Count {...counts(run)} />
            </button>
          </li>
        </ul>
        {canRemove(run) && (
          <>
            <h3>Session</h3>
            <ul>
              <li>
                <button className="spane-link" data-danger onClick={() => setRemoving(true)}>
                  <Trash2 />
                  <span>Remove this session</span>
                </button>
              </li>
            </ul>
          </>
        )}
      </div>
      {removing && <RemoveDialog run={run} open onOpenChange={setRemoving} />}
    </div>
  )
}

/** The open session, when a session is the page in front. */
const useSession = () => {
  const id = useStore((s) => (s.view === 'session' ? s.sessionId : ''))
  return useRuns((s) => (id ? s.runs.find((r) => r.id === id && r.quick && r.status !== 'discarded') : undefined))
}

/** The panel on the right. It's Blot alone, until a session is in front: then Blot is one tab among the session's panes. */
export function SidePanel() {
  const run = useSession()
  const [tabs, setTabs] = useState(savedTabs)
  const set = (next: Tabs) => {
    setTabs(next)
    saveTabs(next)
  }
  const show = (id: PaneId) => set({ open: tabs.open.includes(id) ? tabs.open : [...tabs.open, id], at: id })
  // The thread's own "Read the changes" asks for a pane by saving it.
  useEffect(() => {
    const read = () => setTabs(savedTabs())
    window.addEventListener('blot:pane', read)
    return () => window.removeEventListener('blot:pane', read)
  }, [])
  const shut = (id: PaneId) => {
    const open = tabs.open.filter((x) => x !== id)
    set({ open, at: tabs.at === id ? (open.at(-1) ?? 'blot') : tabs.at })
  }
  const at = run ? tabs.at : 'blot'
  // The panel widens for code, and goes back to the width Blot had once the code is put away.
  const code = at === 'changes' || at === 'files'
  useEffect(() => {
    const was = getState().askWidth
    if (!code || was >= ROOMY) return
    update({ askWidth: ROOMY })
    return () => void (getState().askWidth === ROOMY && update({ askWidth: was }))
  }, [code])
  const rest = PANES.filter((p) => !tabs.open.includes(p.id))
  return (
    <div className="side" data-tabs={run ? '' : undefined}>
      {run && (
        <div className="side-tabs" role="tablist" aria-label="Session panes">
          {tabs.open.map((id) => {
            const pane = PANES.find((p) => p.id === id)
            return (
              <span key={id} className="side-tab" data-on={at === id || undefined}>
                <button role="tab" aria-selected={at === id} onClick={() => set({ ...tabs, at: id })}>
                  {pane ? <pane.Icon /> : <Blot size={15} />}
                  {pane?.name ?? 'Blot'}
                  {id === 'changes' && run.files.length > 0 && <Count {...counts(run)} />}
                </button>
                {pane && (
                  <button className="side-shut" aria-label={`Close ${pane.name}`} onClick={() => shut(id)}>
                    <X />
                  </button>
                )}
              </span>
            )
          })}
          {rest.length > 0 && (
            <button
              className="side-add"
              aria-label="Open a pane"
              data-on={at === 'new' || undefined}
              onClick={() => set({ ...tabs, at: 'new' })}
            >
              <Plus />
            </button>
          )}
        </div>
      )}
      <div className="side-blot" hidden={at !== 'blot'}>
        <AskPanel />
      </div>
      {run && at === 'changes' && <ChangesPane run={run} />}
      {run && at === 'files' && <FilesPane key={run.id} run={run} />}
      {run && at === 'details' && <DetailsPane run={run} onPane={show} />}
      {run && at === 'new' && (
        <div className="spane spane-pick">
          <ul>
            {PANES.map((p) => (
              <li key={p.id}>
                <button onClick={() => show(p.id)}>
                  <p.Icon /> <span>{p.name}</span>
                  {p.id === 'changes' && run.files.length > 0 && <Count {...counts(run)} />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
