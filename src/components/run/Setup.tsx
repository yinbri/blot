import type { Node as PMNode } from '@tiptap/pm/model'
import { Bug, FolderCode, Hammer, ImageIcon, Pencil, Plus, ScrollText, ShieldCheck, TriangleAlert, X } from 'lucide-react'
import { PageIcon } from '@/components/icons'
import { useEffect, useRef, useState } from 'react'
import { pictureOf, titleOf } from '@/board/find'
import { JOBS } from '@/components/run/jobs'
import { AccessItems, AccessMenu, ACCESS, JobMenu, PickMenu } from '@/components/run/menus'
import { RulesDialog } from '@/components/run/dialogs'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import {
  keepSetup,
  lastSetup,
  modelName,
  pickCode,
  usualJobs,
  useRuns,
  writersFor,
  type Access,
  type Job,
  type Jobs,
  type Kind,
  type RunAsk,
} from '@/lib/runs'
import { drawingOf } from '@/lib/drawing'
import { getState, useStore } from '@/lib/store'

const KINDS: { id: Kind; name: string; about: string; Icon: typeof Bug }[] = [
  { id: 'bug', name: 'Fix a bug', about: 'Shows the bug first, then fixes it. Another model tries to break the fix.', Icon: Bug },
  {
    id: 'feature',
    name: 'Build something',
    about: 'Writes a test for the goal, then builds it. Another model tries to break it.',
    Icon: Hammer,
  },
  { id: 'small', name: 'Small change', about: 'For text or styling. Runs your check, with no review.', Icon: Pencil },
]

/** A block's words, one line per paragraph, with bullets kept. */
function wordsOf(node: PMNode) {
  const lines: string[] = []
  node.descendants((n, _pos, parent) => {
    if (n.isTextblock && n.textContent.trim())
      lines.push(`${['taskItem', 'listItem'].includes(parent?.type.name ?? '') ? '- ' : ''}${n.textContent.trim()}`)
    return !n.isTextblock
  })
  return lines.join('\n')
}
function textOf(html: string) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  return [...body.querySelectorAll('p, h1, h2, h3, pre')]
    .map((el) => `${el.closest('li') ? '- ' : ''}${el.textContent?.trim()}`)
    .filter((t) => t.length > 2)
    .join('\n')
}

type Extra = {
  id: string
  name: string
  kind: 'note' | 'picture'
  body: string
  /** What a picture says, for agents that read better than they see. */ words?: string
}

export function Setup({
  step,
  doc,
  onStart,
  onCancel,
}: {
  step: PMNode | null
  doc: PMNode
  /** With more than one writer, each makes an attempt of its own. */
  onStart: (ask: Omit<RunAsk, 'plan' | 'step'>, writers: Job[]) => Promise<void>
  onCancel: () => void
}) {
  const agents = useRuns((s) => s.agents)
  const code = useRuns((s) => s.code)
  const docs = useStore((s) => s.docs)
  const board = useStore((s) => s.board)
  const work = useStore((s) => s.workId)
  const [last] = useState(lastSetup)
  const title = step?.child(0).textContent.trim() ?? ''
  const [goal, setGoal] = useState(() => (step ? wordsOf(step) : ''))
  const [kind, setKind] = useState<Kind>(() => (/\b(fix|bug|broken|wrong|crash|error)/i.test(title) ? 'bug' : 'feature'))
  const [access, setAccess] = useState<Access>(last.access ?? 'auto')
  const [risky, setRisky] = useState(false)
  const [picked, setPicked] = useState<Partial<Jobs>>(last.jobs ?? {})
  const [typed, setTyped] = useState<string | null>(null)
  const [shell, setShell] = useState(last.shell)
  const [busy, setBusy] = useState(false)
  const [rules, setRules] = useState(false)
  // Never remembered: each attempt uses your plan again, so it's a choice for this step.
  const [attempts, setAttempts] = useState(1)
  const [extras, setExtras] = useState<Extra[]>(() => {
    // The end goal and its pictures come along on their own.
    const found: Extra[] = []
    doc.forEach((n) => {
      if (n.type.name !== 'step' || n.attrs.kind !== 'goal') return
      const words = wordsOf(n)
      if (words.includes('\n')) found.push({ id: 'goal', name: 'End goal', kind: 'note', body: words })
      n.descendants((c) => {
        if (c.type.name !== 'pictures') return
        for (const id of c.attrs.ids as string[]) {
          const item = getState().board.find((b) => b.id === id)
          const src = item && pictureOf(item)
          if (src) found.push({ id, name: titleOf(item), kind: 'picture', body: src })
        }
      })
    })
    return found
  })
  const first = useRef<HTMLTextAreaElement>(null)
  useEffect(() => first.current?.focus({ preventScroll: true }), [])

  // A model you had last time may not be there today.
  const usual = usualJobs(agents ?? [])
  const has = (j?: Job) =>
    !!j && (!agents || agents.some((a) => a.id === j.provider && a.state === 'ready' && a.models.some(([m]) => m === j.model)))
  const jobs = {
    write: has(picked.write) ? picked.write! : usual.write,
    review: has(picked.review) ? picked.review! : usual.review,
    final: has(picked.final) ? picked.final! : usual.final,
    tests: has(picked.tests) ? picked.tests! : usual.tests,
  }
  /** Unless you turned it off last time. */
  const [tester, setTester] = useState(!last.jobs || !!last.jobs.tests)
  // The picture of the drawing takes a moment to make.
  useEffect(() => {
    let gone = false
    void drawingOf(work).then(
      (d) =>
        !gone &&
        d &&
        setExtras((l) => [
          ...l.filter((e) => e.id !== 'drawing'),
          { id: 'drawing', name: 'Drawing', kind: 'picture', body: d.src, words: d.words },
        ]),
      () => {},
    )
    return () => void (gone = true)
  }, [work])
  const setJob = (role: keyof typeof jobs) => (job: Job) => setPicked({ ...jobs, [role]: job })
  const check = typed ?? last.checks?.[code?.dir ?? ''] ?? code?.check ?? ''
  const reviewed = kind !== 'small'
  const none = agents && !agents.some((a) => a.state === 'ready')
  const same = reviewed && jobs.write.provider === jobs.review.provider && (jobs.write.model === jobs.review.model ? 'model' : 'company')
  const add = (e: Extra) => setExtras((list) => (list.some((x) => x.id === e.id) ? list : [...list, e]))
  const notes = Object.values(docs)
    .filter((d) => d.kind !== 'day' && d.html && d.html !== '<p></p>')
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 12)
  const pictures = board
    .flatMap((b) => (pictureOf(b) ? [{ ...b, src: pictureOf(b)! }] : []))
    .sort((a, b) => Number(!!b.on?.includes(work)) - Number(!!a.on?.includes(work)) || (b.added ?? 0) - (a.added ?? 0))
    .slice(0, 12)

  const begin = async () => {
    if (!goal.trim() || !code?.here || busy) return
    setBusy(true)
    const { tests, ...others } = jobs
    const chosen = reviewed && tester && check ? jobs : others
    keepSetup({
      jobs: tester ? { ...others, tests } : others,
      access,
      shell,
      ...(code.dir && { checks: { ...last.checks, [code.dir]: check } }),
    })
    await onStart(
      {
        title: title || goal.trim().split('\n')[0],
        goal,
        kind,
        access,
        jobs: chosen,
        risky,
        check,
        shell: shell ?? code.shells[0].id,
        notes: extras
          .flatMap((e) => (e.kind === 'note' ? [`${e.name}\n${e.body}`] : e.words ? [`What the drawing says\n${e.words}`] : []))
          .join('\n\n'),
        pictures: extras.filter((e) => e.kind === 'picture').map((e) => e.body),
      },
      writers,
    )
    setBusy(false)
  }

  const writers = writersFor(agents, jobs.write, attempts)
  const job = (role: keyof typeof jobs, name: string) => (
    <div className="setup-row">
      <JobMark stage={role} />
      <span>{name}</span>
      <JobMenu job={jobs[role]} label={name} onChange={setJob(role)} />
    </div>
  )
  return (
    <section className="run" aria-label="Set up this step">
      <div className="kinds" role="radiogroup" aria-label="What kind of step is this?">
        {KINDS.map(({ id, name, Icon }) => (
          <button key={id} type="button" role="radio" aria-checked={kind === id} className="press" onClick={() => setKind(id)}>
            <Icon /> {name}
          </button>
        ))}
      </div>
      <p className="run-quiet">{KINDS.find((k) => k.id === kind)!.about}</p>

      <div className="brief">
        <textarea
          ref={first}
          aria-label="What should be true when it’s done"
          rows={3}
          value={goal}
          placeholder="What should be true when it’s done?"
          onChange={(e) => setGoal(e.target.value)}
        />
        {extras.length > 0 && (
          <ul className="extras" aria-label="What the writer also gets">
            {extras.map((e) => (
              <li key={e.id}>
                {e.kind === 'picture' ? <img src={e.body} alt="" /> : <PageIcon />}
                <span>{e.name}</span>
                <button type="button" aria-label={`Leave out ${e.name}`} onClick={() => setExtras((l) => l.filter((x) => x.id !== e.id))}>
                  <X />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="brief-foot">
          <Menu>
            <MenuTrigger className="pill pill-icon press" aria-label="Add to this step">
              <Plus />
            </MenuTrigger>
            <MenuContent align="start">
              <MenuSub label="Add a note" Icon={PageIcon}>
                {!notes.length && <p className="menu-label">No pages yet</p>}
                {notes.map((d) => (
                  <MenuItem key={d.id} onSelect={() => add({ id: d.id, name: d.title || 'Untitled', kind: 'note', body: textOf(d.html) })}>
                    <span className="menu-name">{d.title || 'Untitled'}</span>
                  </MenuItem>
                ))}
              </MenuSub>
              <MenuSub label="Add from board" Icon={ImageIcon}>
                {!pictures.length && <p className="menu-label">No pictures on your board yet</p>}
                {pictures.map((b) => (
                  <MenuItem key={b.id} onSelect={() => add({ id: b.id, name: titleOf(b), kind: 'picture', body: b.src })}>
                    <img src={b.src} alt="" /> <span className="menu-name">{titleOf(b)}</span>
                  </MenuItem>
                ))}
              </MenuSub>
              <MenuItem onSelect={() => setRules(true)}>
                <ScrollText /> House rules
              </MenuItem>
              <hr />
              <MenuSub label="How agents work" value={ACCESS.find((a) => a.id === access)!.name} Icon={ShieldCheck}>
                <AccessItems access={access} onChange={setAccess} />
              </MenuSub>
            </MenuContent>
          </Menu>
          <AccessMenu access={access} onChange={setAccess} />
        </div>
      </div>

      <div className="setup-rows">
        {job('write', 'Writes')}
        <div className="setup-row">
          <span>
            Attempts
            <small>
              {attempts === 1
                ? 'More than one are made side by side, and you keep the one you like.'
                : `${writers.map((w) => modelName(agents, w)).join(', ')}. Each works in its own copy, and you keep one.`}
            </small>
          </span>
          <PickMenu label="Attempts" value={String(attempts)} options={ATTEMPTS} onChange={(id) => setAttempts(Number(id))} />
        </div>
        {reviewed && (
          <label className="setup-row">
            <JobMark stage="tests" />
            <span>
              A separate tester
              <small>Another model writes the unit tests, before and after the code.</small>
            </span>
            <input type="checkbox" role="switch" checked={tester} onChange={(e) => setTester(e.target.checked)} />
          </label>
        )}
        {reviewed && tester && job('tests', 'Writes the tests')}
        {reviewed && job('review', 'Reviews each round')}
        {reviewed && risky && job('final', 'Final check')}
        {reviewed && (
          <label className="setup-row">
            <JobMark stage="final" />
            <span>
              Risky step
              <small>Logins, payments, stored data. Adds a final check by a third model.</small>
            </span>
            <input type="checkbox" role="switch" checked={risky} onChange={(e) => setRisky(e.target.checked)} />
          </label>
        )}
        <div className="setup-row">
          <span>Code</span>
          <button type="button" className="pill press" title={code?.dir} onClick={() => void pickCode()}>
            <FolderCode /> {code?.here ? code.name : 'Pick a folder'}
          </button>
        </div>
        <div className="setup-row">
          <span>Check</span>
          <input
            type="text"
            aria-label="The command that checks the work"
            spellCheck={false}
            value={check}
            placeholder="npm test"
            onChange={(e) => setTyped(e.target.value)}
          />
          {code && code.shells.length > 1 && (
            <PickMenu label="Shell" value={shell ?? code.shells[0].id} options={code.shells} onChange={setShell} />
          )}
        </div>
      </div>

      {(attempts > 1 || none || same || access === 'full' || access === 'own' || (code?.here && !check) || (code && !code.boxed)) && (
        <ul className="run-warn">
          {attempts > 1 && <Warn>{`${attempts === 2 ? 'Two' : 'Three'} attempts use about that many times as much of your plans.`}</Warn>}
          {none && <Warn>None of your agents are ready. Open a model menu to see what’s missing.</Warn>}
          {same === 'model' && <Warn>The same model writes and reviews, so it may miss its own mistakes.</Warn>}
          {same === 'company' && <Warn>Both models come from the same company, so they may share blind spots.</Warn>}
          {access === 'full' && <Warn>With full access, nothing stops the writer changing files outside its copy.</Warn>}
          {access === 'own' && (
            <Warn>
              With your setup, a Claude writer loads your own settings, skills, hooks and tools. Whatever those allow or reach, it can too.
              Other agents work alone as usual.
            </Warn>
          )}
          {access === 'ask' && code && !code.boxed && (
            <Warn>A Claude writer asks before each command. One you allow runs without limits on what it can reach.</Warn>
          )}
          {code?.here && !check && <Warn>Without a check, nothing can be proven.</Warn>}
          {code && !code.boxed && (
            <Warn>
              On this system your check runs without limits on what it can reach. You’ll be asked before anything a reviewer wrote is run.
            </Warn>
          )}
        </ul>
      )}
      <div className="run-foot">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!goal.trim() || !code?.here || !!none || !agents || busy} onClick={() => void begin()}>
          {agents ? 'Start' : 'Finding your agents'}
        </Button>
      </div>
      <RulesDialog open={rules} onOpenChange={setRules} />
    </section>
  )
}
const ATTEMPTS = [
  { id: '1', name: 'One' },
  { id: '2', name: 'Two' },
  { id: '3', name: 'Three' },
]
const JobMark = ({ stage }: { stage: keyof typeof JOBS }) => {
  const { Icon, ink } = JOBS[stage]
  return (
    <span className="job-mark" data-ink={ink}>
      <Icon />
    </span>
  )
}
const Warn = ({ children }: { children: string }) => (
  <li>
    <TriangleAlert /> {children}
  </li>
)
