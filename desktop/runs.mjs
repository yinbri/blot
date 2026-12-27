import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { askAgent, runCommand, SHELLS } from './agents.mjs'
import { Copies, InPlace } from './copies.mjs'
import { reportOf, Run, savePictures, shotFile } from './loop.mjs'
import { createPull, pullState } from './pulls.mjs'

const KINDS = ['bug', 'feature', 'small']
const ACCESS = ['ask', 'auto', 'own', 'full']
const OVER = ['ready', 'stopped', 'failed', 'merged', 'discarded']
const MOST_TRIES = 3
const words = (x, most) => (typeof x === 'string' ? x : '').replaceAll('\0', '').trim().slice(0, most)

const save = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, text)
  renameSync(`${file}.tmp`, file)
}

function asJob(j) {
  if (!/^[a-z]+$/.test(j?.provider) || !/^[\w.-]{1,80}$/.test(j?.model) || !/^[a-z]+$/.test(j?.effort))
    throw new Error('Pick a model for each job')
  return { provider: j.provider, model: j.model, effort: j.effort }
}
/** One of a few attempts at the same thing, made side by side so you can pick one. */
function tryOf(from) {
  const { group, attempt, of } = from
  const whole = (n) => Number.isInteger(n) && n >= 1 && n <= MOST_TRIES
  if (!/^[\w-]{1,40}$/.test(group ?? '') || !whole(attempt) || !whole(of) || of < 2 || attempt > of) return {}
  return { group, attempt, of }
}
/** Checks everything the page sends before any of it reaches an agent or a shell. */
function toSpec(from) {
  const job = asJob
  // A session started without a plan has nothing to be a step of. Alone, one agent does it with no check. With a
  // reviewer named it's a team: someone else tries to break the change, and with a check, tests are written too.
  if (from.quick === true) {
    const goal = words(from.goal, 20_000)
    if (!goal) throw new Error('Write a message first')
    const write = job(from.jobs?.write)
    const team = !!from.jobs?.review
    const check = team ? words(from.check, 500).replace(/\s*\n\s*/g, ' ') : ''
    return {
      quick: true,
      plan: '',
      step: '',
      title: words(from.title, 120).replace(/\s+/g, ' ') || goal.replace(/\s+/g, ' ').slice(0, 60),
      goal,
      notes: '',
      check,
      kind: team ? 'feature' : 'small',
      access: ACCESS.includes(from.access) ? from.access : 'auto',
      shell: SHELLS[from.shell] ? from.shell : Object.keys(SHELLS)[0],
      risky: false,
      // In your own folder, not a copy. One agent only: a reviewer and a check each need a copy to work in.
      inplace: from.inplace === true && !team,
      // The branch to start from, when it isn't the one the folder is on. Git's own rules for a name, and no options.
      from: from.inplace !== true && /^(?!-)[\w./-]{1,200}$/.test(from.from ?? '') && !String(from.from).includes('..') ? from.from : '',
      jobs: team
        ? {
            write,
            review: job(from.jobs.review),
            final: job(from.jobs.final ?? from.jobs.review),
            ...(check && from.jobs.tests && { tests: job(from.jobs.tests) }),
          }
        : { write, review: write, final: write },
    }
  }
  const spec = {
    plan: words(from.plan, 80),
    step: words(from.step, 80),
    title: words(from.title, 120).replace(/\s+/g, ' ') || 'Untitled step',
    goal: words(from.goal, 20_000),
    notes: words(from.notes, 60_000),
    ...tryOf(from),
    check: words(from.check, 500).replace(/\s*\n\s*/g, ' '),
    kind: KINDS.includes(from.kind) ? from.kind : 'feature',
    access: ACCESS.includes(from.access) ? from.access : 'auto',
    shell: SHELLS[from.shell] ? from.shell : Object.keys(SHELLS)[0],
    risky: from.risky === true,
    jobs: {
      write: job(from.jobs?.write),
      review: job(from.jobs?.review),
      final: job(from.jobs?.final),
      ...(from.jobs?.tests && { tests: job(from.jobs.tests) }),
    },
  }
  if (!/^[\w-]+$/.test(spec.step) || !/^[\w-]+$/.test(spec.plan)) throw new Error('That step can’t be found')
  if (!spec.goal) throw new Error('Say what should be true when it’s done')
  return spec
}

/** The top of the Git folder a path is in, so a subfolder and its parent count as the same code. */
function codeOf(dir) {
  let at = path.resolve(dir || '.')
  for (let d = at; ; d = path.dirname(d)) {
    if (existsSync(path.join(d, '.git'))) {
      at = d
      break
    }
    if (path.dirname(d) === d) break
  }
  try {
    at = realpathSync(at)
  } catch {
    // A folder that has gone is still told apart by its name.
  }
  return process.platform === 'win32' ? at.toLowerCase() : at
}
const count = (n) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][n] ?? String(n)

/**
 * Every run in every open project. A few can work at once, each in a copy of its own. What they'd share is kept
 * in turn: one session at a time in your folder itself, one merge at a time, and one check command at a time.
 */
export class Runs {
  /** The sessions working now, by id. */
  #live = new Map()
  /** What takes turns, by code folder: a merge or a removal, and the commands Blot runs itself. */
  #turns = new Map()
  #known = new Map()
  /** How much of each run's log is on disk, and how much the page has been sent. */
  #saved = new Map()
  #shown = new Map()

  constructor({
    home,
    onChange,
    ask = askAgent,
    command = runCommand,
    eyes = null,
    github = { createPull, pullState },
    // Only macOS can box a reviewer's command in. Elsewhere each one waits for you.
    boxed = process.platform === 'darwin',
    // More than this and they mostly wait on each other, and on your plan's limits.
    most = 3,
  }) {
    Object.assign(this, { home, onChange, ask, command, eyes, github, boxed, most })
  }
  get busy() {
    return this.#live.size > 0
  }
  /** One thing at a time for each code folder and kind of work, in the order they were asked for. */
  #turn(key, work) {
    const next = (this.#turns.get(key) ?? Promise.resolve()).then(work, work)
    const quiet = next.catch(() => {})
    this.#turns.set(key, quiet)
    void quiet.then(() => this.#turns.get(key) === quiet && this.#turns.delete(key))
    return next
  }
  /** Whether one more may start working, and what would stop it. */
  #room({ id, repo, inplace, plan, step, quick, group }) {
    if (this.#live.has(id)) throw new Error('It’s already working')
    if (this.#live.size >= this.most)
      throw new Error(
        `${count(this.#live.size)} ${this.#live.size === 1 ? 'session is' : 'sessions are'} already working. Stop one or let one finish first`,
      )
    const others = [...this.#live.values()]
    const code = codeOf(repo)
    // Two agents editing the same real files would undo each other.
    if (inplace && others.some((o) => o.run.state.inplace && o.code === code))
      throw new Error('Another session is already working in this folder itself. Turn Worktree on for this one, or wait for that one')
    // A plan's steps build on each other, so each starts from what the last one finished.
    if (!quick && plan && others.some((o) => !o.run.state.quick && o.run.state.plan === plan && o.run.state.step !== step))
      throw new Error('Another step of this plan is still running. Steps go in order, so stop it or let it finish first')
    // The same step twice is only ever a set of attempts that were started together.
    if (
      !quick &&
      plan &&
      others.some(
        (o) => !o.run.state.quick && o.run.state.plan === plan && o.run.state.step === step && !(group && o.run.state.group === group),
      )
    )
      throw new Error('This step is already running')
    return code
  }
  rules(project, next) {
    const file = path.join(project, 'rules.md')
    if (next !== undefined) save(file, `${words(next, 20_000)}\n`)
    return existsSync(file) ? readFileSync(file, 'utf8').trim() : ''
  }

  #file = (project, id) => path.join(project, 'Runs', `${id}.json`)
  /** Everything a run did, one line each. It's only ever added to, so a long session doesn't rewrite it each time. */
  #logFile = (project, id) => path.join(project, 'Runs', `${id}.log.jsonl`)
  #readLog(project, id) {
    const file = this.#logFile(project, id)
    const log = []
    for (const line of existsSync(file) ? readFileSync(file, 'utf8').split('\n') : []) {
      try {
        if (line) log.push(JSON.parse(line))
      } catch {
        // A line cut short when Blot was closed.
      }
    }
    return log
  }
  /** The latest run of each step. */
  list(project) {
    if (!this.#known.has(project)) {
      const known = new Map()
      const folder = path.join(project, 'Runs')
      for (const name of existsSync(folder) ? readdirSync(folder) : []) {
        if (!name.endsWith('.json')) continue
        try {
          const state = JSON.parse(readFileSync(path.join(folder, name), 'utf8'))
          if (`${state.id}.json` !== name || !/^[\w-]+$/.test(state.id) || state.branch !== `workspace/${state.id}`) continue
          // Runs from before the log had its own file carry it inside; it moves out the next time they're saved.
          if (!Array.isArray(state.log)) {
            state.log = this.#readLog(project, state.id)
            this.#saved.set(state.id, state.log.length)
          }
          // Cut off while drafting a pull request: the work itself was finished.
          if (state.status === 'running' && state.stages.pull?.state === 'working')
            Object.assign(state, { status: 'ready', asking: null, doing: null })
          if (!OVER.includes(state.status))
            Object.assign(state, { status: 'stopped', asking: null, doing: null, problem: 'Blot was closed while this was running' })
          for (const s of Object.values(state.stages)) if (s.state === 'working') s.state = 'stopped'
          known.set(state.id, state)
        } catch {
          // One unreadable record shouldn't hide the others.
        }
      }
      this.#known.set(project, known)
    }
    return [...this.#known.get(project).values()].sort((a, b) => a.started - b.started)
  }
  #get(project, id) {
    this.list(project)
    const state = this.#known.get(project).get(id)
    if (!state) throw new Error('That run can’t be found')
    return state
  }
  #keep(project, state) {
    this.#known.get(project).set(state.id, state)
    const log = state.log ?? []
    const saved = this.#saved.get(state.id) ?? 0
    if (log.length > saved) {
      mkdirSync(path.join(project, 'Runs'), { recursive: true })
      appendFileSync(
        this.#logFile(project, state.id),
        log
          .slice(saved)
          .map((l) => `${JSON.stringify(l)}\n`)
          .join(''),
      )
      this.#saved.set(state.id, log.length)
    }
    save(this.#file(project, state.id), JSON.stringify({ ...state, log: undefined }, null, 2))
    this.#tell(project, state)
  }
  /** The page is sent the run with only the part of its log it hasn't had, and where that part starts. */
  #tell(project, state) {
    const from = Math.min(this.#shown.get(state.id) ?? 0, state.log?.length ?? 0)
    this.#shown.set(state.id, state.log?.length ?? 0)
    this.onChange(project, state, from)
  }
  #folder = (id) => path.join(this.home, 'copies', id)
  /**
   * A session carried on in the agent's own program may have changes there that nobody saved.
   * They're saved onto its branch first, so merging or pushing never leaves your work behind.
   */
  async #carried(state) {
    const { copies, inside = '', brought = [] } = state.saved ?? {}
    if (!state.handed || state.inplace || !copies?.write || !existsSync(copies.write.dir)) return
    const all = Object.assign(this.#copies(state), { copies, inside, brought })
    await all.commit('write', `Carried on in ${state.handed === 'claude' ? 'Claude Code' : 'Codex'}`)
  }
  #copies = (state) => {
    const made = { repo: state.repo, folder: this.#folder(state.id), branch: state.branch }
    return state.inplace ? Object.assign(new InPlace(made), { tip: state.head ?? state.base, steps: state.steps ?? [] }) : new Copies(made)
  }
  /** The newest code of a session: its branch, or in your own folder its last checkpoint. */
  #tip = (state) => (state.inplace ? (state.head ?? state.base) : state.branch)
  /** A turn in your own folder that was cut off: what it had changed by then is still there, so it's counted and can be undone. */
  async #partial(state) {
    if (!state.inplace || !state.open || !state.base) return
    const copies = this.#copies(state)
    await copies.commit()
    Object.assign(state, { head: copies.tip, steps: copies.steps, files: await copies.changed(), open: false })
  }
  /** Takes back the last turn of a session that worked in your own folder. */
  async undo(project, id) {
    const state = this.#get(project, id)
    if (!state.inplace || !state.base) throw new Error('Only a session that worked in your own folder can be undone')
    if (this.#live.has(id)) throw new Error('Stop it first')
    await this.#partial(state)
    const copies = this.#copies(state)
    await copies.undoLast()
    this.#keep(project, { ...state, head: copies.tip, steps: copies.steps, files: await copies.changed(), undone: true })
  }
  /** Runs one session to its end, saving it as it goes. */
  #begin(project, code, make, go) {
    let timer = 0
    const run = make({
      rules: this.rules(project),
      ask: this.ask,
      // Sessions on the same code often run the same check, and two at once would fight over its port and its files.
      // One that's stopped while it waits its turn gives up there and then.
      command: (command, more) =>
        new Promise((ok, no) => {
          const stop = () => no(new Error('Stopped'))
          more?.signal?.addEventListener('abort', stop, { once: true })
          this.#turn(`run ${code}`, () => (more?.signal?.aborted ? Promise.reject(new Error('Stopped')) : this.command(command, more)))
            .then(ok, no)
            .finally(() => more?.signal?.removeEventListener('abort', stop))
        }),
      eyes: this.eyes,
      boxed: this.boxed,
      // Agents report many times a second; the disk and the page don't need every one. Waiting for a quiet moment
      // would mean never saving while an agent is busy, so it's a steady beat.
      onChange: (state) => {
        this.#known.get(project).set(state.id, state)
        timer ||= setTimeout(() => {
          timer = 0
          this.#keep(project, state)
        }, 150)
      },
    })
    const { id } = run.state
    this.#live.set(id, { run, project, code })
    this.#keep(project, run.state)
    run.done = go(run)
      .then(async (out) => (await this.#partial(run.state).catch(() => {}), out))
      .finally(() => {
        clearTimeout(timer)
        // Only its own place: the others are still working.
        if (this.#live.get(id)?.run === run) this.#live.delete(id)
        this.#keep(project, run.state)
      })
    return { state: run.state, done: run.done }
  }

  /** The branches of a code folder, for choosing where a session starts. */
  async branches(repo) {
    if (!repo || !existsSync(repo)) return []
    return new Copies({ repo, folder: path.join(this.home, 'copies', '_look'), branch: '' }).branches()
  }

  start(project, repo, from) {
    if (!repo || !existsSync(repo)) throw new Error('Pick your code folder first')
    const spec = {
      ...toSpec(from),
      id: `${
        words(from.title, 40)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'step'
      }-${randomBytes(3).toString('hex')}`,
    }
    const code = this.#room({ ...spec, repo })
    const folder = this.#folder(spec.id)
    mkdirSync(folder, { recursive: true })
    spec.pictures = savePictures(
      folder,
      (Array.isArray(from.pictures) ? from.pictures : []).filter((p) => typeof p === 'string'),
    )
    spec.earlier = this.list(project)
      .filter((r) => !spec.quick && r.plan === spec.plan && r.step !== spec.step && r.status === 'merged')
      .slice(-12)
      .map(reportOf)
      .join('\n\n')
    return this.#begin(
      project,
      code,
      (more) => new Run({ ...more, spec, repo, folder }),
      (run) => run.go(),
    )
  }

  /** Says something to a session. One that had ended picks up where it left off. */
  tell(project, id, from) {
    const text = words(from, 20_000)
    if (!text) throw new Error('Write a message first')
    if (this.#live.has(id)) return this.#live.get(id).run.tell(text)
    const state = this.#get(project, id)
    if (['merged', 'discarded'].includes(state.status))
      throw new Error(
        state.quick
          ? 'This session is finished. Start a new one for this'
          : 'This step is finished. Start it again, or add a new step for this',
      )
    // A turn that Blot was closed in the middle of is settled first, so what it left is counted as its own.
    if (state.inplace && state.open)
      return this.#partial(state).then(() =>
        // Sent twice in a hurry: the second one goes to the session the first one woke.
        this.#live.has(id) ? this.#live.get(id).run.tell(text) : void this.#again(project, state, (run) => run.resume(text)),
      )
    this.#again(project, state, (run) => run.resume(text))
  }
  /** Picks up a session that had ended, for one more thing. */
  #again(project, state, go) {
    const { copies } = state.saved ?? {}
    if (!copies?.write || !state.base || !Object.values(copies).every((c) => existsSync(c.dir)))
      throw new Error('This session can’t be picked up again. Start the step again instead')
    const code = this.#room(state)
    return this.#begin(project, code, (more) => new Run({ ...more, state, folder: this.#folder(state.id) }), go)
  }

  /* ---- Pull requests. Drafting stays here; only `open` and `push` send anything, and only you can ask for them. ---- */
  /** The other attempts at the same thing that are still around. */
  #others = (project, state) =>
    state.group ? this.list(project).filter((r) => r.group === state.group && r.id !== state.id && r.status !== 'discarded') : []
  #finished(project, id) {
    const state = this.#get(project, id)
    if (state.status !== 'ready' || this.#live.has(id)) throw new Error('Only finished work can go in a pull request')
    // A pull request settles which attempt is kept, and that's decided here first.
    if (this.#others(project, state).length) throw new Error('Discard the other attempts first, then open the pull request for this one')
    if (state.inplace) throw new Error('This session worked in your own folder. Commit it yourself, then open the pull request')
    return state
  }
  draft(project, id, job) {
    const state = this.#finished(project, id)
    if (state.pull?.url) throw new Error('This already has a pull request')
    const by = asJob(job)
    return this.#again(project, state, (run) => run.draft(by))
  }
  async openPull(project, id, from) {
    const state = this.#finished(project, id)
    const { pull } = state
    if (!pull || pull.url) throw new Error(pull ? 'This already has a pull request' : 'Prepare the pull request first')
    const title = words(from?.title, 200).replace(/\s+/g, ' ')
    const body = words(from?.body, 60_000)
    if (!title) throw new Error('Give the pull request a title')
    if (this.#opening.has(id)) throw new Error('It’s being opened already')
    this.#opening.add(id)
    try {
      const copies = this.#copies(state)
      const head = (await copies.git(['rev-parse', '--verify', `refs/heads/${state.branch}`])).trim()
      if (head !== pull.commit) throw new Error('The work has changed since this was drafted. Prepare it again')
      // Asked for again, in case it points somewhere new.
      const { remote, repo } = await copies.github(pull.base)
      if (repo !== pull.repo) throw new Error(`This code now lives at ${repo}. Prepare it again`)
      await copies.push(remote)
      const url = await this.github.createPull({ repo, base: pull.base, head: state.branch, title, body, cwd: state.repo })
      this.#keep(project, { ...state, pull: { ...pull, title, body, url } })
    } finally {
      this.#opening.delete(id)
    }
  }
  #opening = new Set()
  /** Sends what's changed since to the pull request that's already open. */
  async push(project, id) {
    const state = this.#finished(project, id)
    if (!state.pull?.url) throw new Error('There’s no pull request yet')
    const copies = this.#copies(state)
    await this.#carried(state)
    const { remote, repo } = await copies.github(state.pull.base)
    if (repo !== state.pull.repo) throw new Error(`This code now lives at ${repo}`)
    await copies.push(remote)
    this.#keep(project, {
      ...state,
      pull: { ...state.pull, commit: (await copies.git(['rev-parse', `refs/heads/${state.branch}`])).trim() },
    })
  }
  /** Looks up whether you've merged it on GitHub. Only you can do that. */
  async pullNews(project, id) {
    const state = this.#get(project, id)
    if (!state.pull?.url || state.status !== 'ready') return
    const now = await this.github.pullState({ url: state.pull.url, cwd: state.repo })
    if (now === 'MERGED') {
      await this.#copies(state).remove({ branch: true })
      this.#keep(project, { ...state, status: 'merged', pull: { ...state.pull, closed: false } })
    } else if ((now === 'CLOSED') !== !!state.pull.closed)
      this.#keep(project, { ...state, pull: { ...state.pull, closed: now === 'CLOSED' } })
  }
  /** After a merge on GitHub, moves your own copy of the branch up to it. */
  async bring(project, id) {
    const state = this.#get(project, id)
    if (state.status !== 'merged' || !state.pull?.url) throw new Error('This hasn’t been merged on GitHub yet')
    await this.#copies(state).catchUp(state.pull.remote, state.pull.base)
    this.#keep(project, { ...state, pull: { ...state.pull, here: true } })
  }

  /** A picture an agent took while it worked. */
  shot(project, id, n) {
    const file = shotFile(this.#folder(this.#get(project, id).id), Math.trunc(Number(n)) || 0)
    return existsSync(file) ? readFileSync(file) : null
  }

  /** Changes which of the agent's models a session uses, the way /model does in a terminal agent. It stays with its agent. */
  model(project, id, from) {
    const job = asJob(from)
    const state = this.#get(project, id)
    if (['merged', 'discarded'].includes(state.status)) throw new Error('This session is finished')
    if (job.provider !== state.jobs.write.provider)
      throw new Error('A session stays with the agent it started with. Start a new session to use another one')
    if (this.#live.has(id)) return this.#live.get(id).run.setModel(job)
    this.#keep(project, { ...state, jobs: { ...state.jobs, write: job } })
  }
  answer(id, value, job) {
    const run = this.#live.get(id)?.run
    if (!run) throw new Error('That run has already ended')
    if (value === 'stop') return run.stop()
    if (job && ['write', 'tests', 'review', 'final', 'pull'].includes(run.state.asking?.role))
      run.setJob(run.state.asking.role, { provider: words(job.provider, 20), model: words(job.model, 80), effort: words(job.effort, 10) })
    // Whatever is said to a session is on its record; this only covers the buttons.
    run.answer(value === 'continue' ? 'continue' : 'enough')
  }
  async stopAll() {
    const all = [...this.#live.values()]
    for (const { run } of all) run.stop()
    await Promise.allSettled(all.map(({ run }) => run.done))
  }

  async diff(project, id) {
    const state = this.#get(project, id)
    if (state.status === 'merged' || state.status === 'discarded' || !state.base) throw new Error('There’s nothing to show for this run')
    const copies = this.#copies(state)
    return state.inplace ? copies.changes() : copies.diff(state.base, state.branch)
  }
  /** The session's code as it stands: its files, and one of them to read. */
  #at(project, id) {
    const state = this.#get(project, id)
    if (state.status === 'merged' || state.status === 'discarded' || !state.base)
      throw new Error('This session’s code is no longer kept apart')
    return { copies: this.#copies(state), commit: this.#tip(state) }
  }
  async tree(project, id) {
    const { copies, commit } = this.#at(project, id)
    return (await copies.tree(commit)).slice(0, 5000)
  }
  async file(project, id, file) {
    const { copies, commit } = this.#at(project, id)
    return copies.show(commit, String(file))
  }
  /** One merge at a time into each code folder, so two can't both think they went in first. */
  async merge(project, id, sure) {
    return this.#turn(`git ${codeOf(this.#get(project, id).repo)}`, async () => {
      const state = this.#get(project, id)
      if (state.status !== 'ready' || this.#live.has(id)) throw new Error('Only a finished run can be merged')
      if (state.pull?.url) throw new Error('This has a pull request. Merge it on GitHub')
      if (state.inplace) throw new Error('This session worked in your own folder, so there’s nothing to merge')
      const code = codeOf(state.repo)
      // A merge rewrites the very files that session's agent is editing.
      if ([...this.#live.values()].some((o) => o.run.state.inplace && o.code === code))
        throw new Error('A session is working in this folder itself. Stop it or let it finish, then merge')
      // Only one attempt is kept. The others have to have stopped, and go once this one is in.
      const others = this.#others(project, state)
      if (others.some((r) => r.status === 'merged')) throw new Error('Another attempt at this was already merged')
      // Their copies and branches are deleted, so it has to be asked for in so many words.
      if (others.length && sure !== true) throw new Error('Keeping this attempt removes the others. Say so first')
      if (others.some((r) => this.#live.has(r.id))) throw new Error('Another attempt is still working. Stop it or let it finish first')
      const copies = this.#copies(state)
      await this.#carried(state)
      await copies.merge(state.on, state.title)
      await copies.remove({ branch: true })
      this.#keep(project, { ...state, status: 'merged' })
      for (const other of others) await this.#drop(project, other).catch(() => {})
      this.#moved(project, code, state)
    })
  }
  /** Takes a session's copy and branch away. What it did goes with it; the record stays, to say it was discarded. */
  async #drop(project, state) {
    await this.#copies(state).remove({ branch: true })
    rmSync(this.#logFile(project, state.id), { force: true })
    this.#saved.set(state.id, 0)
    this.#keep(project, { ...state, status: 'discarded', log: [] })
  }
  /** Everything else that started from the code as it was has been checked against code that has since moved on. */
  #moved(project, code, merged) {
    for (const other of this.list(project)) {
      if (other.id === merged.id || other.inplace || other.behind || !other.base || other.on !== merged.on) continue
      if (['merged', 'discarded'].includes(other.status) || codeOf(other.repo) !== code) continue
      const live = this.#live.get(other.id)?.run
      if (live) {
        live.state.behind = true
        this.#tell(project, live.state)
      } else this.#keep(project, { ...other, behind: true })
    }
  }
  async discard(project, id) {
    return this.#turn(`git ${codeOf(this.#get(project, id).repo)}`, async () => {
      const state = this.#get(project, id)
      if (this.#live.has(id)) throw new Error('Stop it first')
      await this.#drop(project, state)
    })
  }
  /** Where the changed code is, to open in an editor. */
  /**
   * What's needed to carry a session on in the agent's own app: where its files are, and the conversation to pick up.
   * From then on Blot can't vouch for it, so the session says so.
   */
  handOff(project, id) {
    const state = this.#get(project, id)
    if (this.#live.has(id)) throw new Error('Stop it first, or wait until it has finished')
    const top = this.place(project, id)
    // The conversation is filed under the folder the agent worked in, which is the subfolder you picked.
    const at = path.join(state.saved?.copies?.write?.dir ?? top, state.saved?.inside ?? '')
    const dir = existsSync(at) ? at : top
    const { provider } = state.jobs.write
    const session = state.saved?.sessions?.write
    // It goes on a command line, so it has to look like the ids these programs hand out.
    if (!['claude', 'codex'].includes(provider) || typeof session !== 'string' || !/^[\w-]{6,80}$/.test(session))
      throw new Error('There’s no conversation to pick up for this one. Open its folder instead')
    this.#keep(project, { ...state, handed: provider })
    return { dir, command: provider === 'claude' ? `claude --resume ${session}` : `codex resume ${session}` }
  }
  place(project, id) {
    const state = this.#get(project, id)
    if (state.inplace) return state.repo
    const dir = path.join(this.#folder(state.id), 'write')
    if (!existsSync(dir)) throw new Error('Those files are gone. They’re removed once a run is merged or discarded')
    return dir
  }
}
