import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { start, userEnv } from './agents.mjs'

const LIBRARIES = new Set(['node_modules', '.venv', 'venv', 'vendor'])
const TEST_FILE = /(^|\/)(__tests__|tests?|specs?|e2e|fixtures?)\/|[._-](test|spec)s?\.[^/]+$|(^|\/)(test_[^/]+|conftest)\.py$/i
export const isTest = (file) => TEST_FILE.test(file)
const RISKY =
  /auth|login|log-in|signin|sign-in|password|passwd|session|token|secret|credential|permission|payment|billing|checkout|stripe|invoice|migrat|schema|\.sql$|\.env|dockerfile|deploy|\.github\/workflows|terraform/i
/** Things that are hard to undo get a second look, whatever the step says. */
export const isRisky = (file) => !isTest(file) && RISKY.test(file)

/**
 * Git, with everything that could run code from inside a copy switched off.
 * An agent can edit any file in its copy, including ones Git would otherwise act on, so each
 * copy's real Git folder is named outright and hooks are never run.
 */
export class Copies {
  constructor({ repo, folder, branch, signal }) {
    Object.assign(this, { repo, folder, branch, signal, copies: {}, brought: [] })
  }

  async git(args, copy, { allow = false, env: more } = {}) {
    const hooks = path.join(this.folder, 'no-hooks')
    mkdirSync(hooks, { recursive: true })
    const at = copy ? ['--git-dir', this.copies[copy].git, '--work-tree', this.copies[copy].dir] : ['-C', this.repo]
    const set = [
      'core.fsmonitor=false',
      `core.hooksPath=${hooks}`,
      'commit.gpgsign=false',
      'merge.gpgsign=false',
      'submodule.recurse=false',
      'diff.ignoreSubmodules=all',
      'gc.auto=0',
      'core.quotepath=false',
    ].flatMap((s) => ['-c', s])
    const env = { ...(await userEnv()), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_EDITOR: 'true' }
    for (const k of Object.keys(env)) if (['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'].includes(k)) delete env[k]
    Object.assign(env, more)
    const { code, out, err } = await start('git', [...set, ...at, ...args], {
      cwd: copy ? this.copies[copy].dir : this.repo,
      env,
      signal: this.signal,
      timeout: 120_000,
      keep: 5_000_000,
    })
    if (this.signal?.aborted) throw new Error('Stopped')
    if (code && !allow) throw new Error(`Git: ${(err || out).trim().split('\n').at(-1).slice(0, 300)}`)
    return code ? null : out
  }

  /** The branches this folder has, the one it's on first. */
  async branches() {
    const out = await this.git(['for-each-ref', '--format=%(HEAD)%(refname:short)', 'refs/heads'], null, { allow: true })
    const all = (out ?? '').split('\n').filter(Boolean)
    return [...all.filter((b) => b[0] === '*'), ...all.filter((b) => b[0] !== '*')].map((b) => b.slice(1))
  }

  /** Checks the folder is one we can work from. With `from`, starts from that branch and not the one the folder is on. */
  async open(from) {
    const top = (await this.git(['rev-parse', '--show-toplevel'], null, { allow: true }))?.trim()
    if (!top) throw new Error('That folder doesn’t use Git yet. Run git init in it and make a first commit')
    const inside = path.relative(realpathSync(top), realpathSync(this.repo))
    this.inside = inside
    this.repo = top
    const base = (await this.git(['rev-parse', '--verify', 'HEAD'], null, { allow: true }))?.trim()
    if (!base) throw new Error('That folder has no commits yet. Make a first one, so there’s something to go back to')
    const on = (await this.git(['symbolic-ref', '--short', '-q', 'HEAD'], null, { allow: true }))?.trim() ?? ''
    if (from && from !== on) {
      const there = (await this.git(['rev-parse', '--verify', '-q', `refs/heads/${from}^{commit}`], null, { allow: true }))?.trim()
      if (!there) throw new Error(`There’s no branch called ${from} in that folder`)
      // What's unsaved in the folder belongs to the branch it's on, not to this one.
      return { base: there, on: from, changed: 0 }
    }
    const changed = (await this.git(['status', '--porcelain'])).split('\n').filter(Boolean).length
    return { base, on, changed }
  }

  async add(name, commit, branch) {
    const dir = path.join(this.folder, name)
    await this.git(['worktree', 'add', '-q', ...(branch ? ['-b', branch] : ['--detach']), dir, commit])
    const git = (await this.git(['-C', dir, 'rev-parse', '--absolute-git-dir'])).trim()
    this.copies[name] = { dir: realpathSync(dir), git }
    await this.#libraries(name)
  }

  /** Where agents and tests work: the same subfolder you picked. */
  cwd = (name) => path.join(this.copies[name].dir, this.inside)

  /** Brings installed packages along, since Git doesn't. */
  async #libraries(name) {
    const ignored = (await this.git(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory'])).split('\n')
    for (const rel of ignored.map((f) => f.replace(/\/$/, '')).filter((f) => LIBRARIES.has(path.posix.basename(f)))) {
      const from = path.join(this.repo, rel)
      const to = path.join(this.copies[name].dir, rel)
      if (!existsSync(from) || existsSync(to) || !lstatSync(from).isDirectory()) continue
      this.brought.push(rel)
      mkdirSync(path.dirname(to), { recursive: true })
      // On a Mac this takes no space until something changes. Elsewhere, share the originals.
      const cloned = process.platform === 'darwin' && !(await start('/bin/cp', ['-cR', from, to], { signal: this.signal })).code
      if (cloned) continue
      rmSync(to, { recursive: true, force: true })
      try {
        symlinkSync(from, to, 'junction')
      } catch {
        cpSync(from, to, { recursive: true })
      }
    }
  }

  /** Saves whatever the agent changed. Returns the new commit, or null when nothing changed. */
  async commit(name, message) {
    await this.git(['add', '-A'], name)
    // "node_modules/" in an ignore file doesn't cover a link, so linked libraries are taken back out.
    if (this.brought.length)
      await this.git(['rm', '-rq', '--cached', '--ignore-unmatch', '--', ...new Set(this.brought.map((rel) => `:(literal)${rel}`))], name)
    if ((await this.git(['diff', '--cached', '--quiet'], name, { allow: true })) !== null) return null
    await this.git(['commit', '-q', '--no-verify', '-m', message], name)
    return this.head(name)
  }
  /** Takes back whatever isn't a test, for an agent that may only write tests. Returns what was taken back. */
  async onlyTests(name) {
    await this.git(['add', '-A'], name)
    const changed = (await this.git(['diff', '--cached', '--no-renames', '--name-only', '-z', 'HEAD'], name)).split('\0').filter(Boolean)
    const others = changed.filter((f) => !isTest(f) && !this.brought.some((b) => f === b || f.startsWith(`${b}/`)))
    for (const file of others) {
      await this.git(['reset', '-q', 'HEAD', '--', `:(literal)${file}`], name, { allow: true })
      const was = await this.git(['checkout', '-q', 'HEAD', '--', `:(literal)${file}`], name, { allow: true })
      if (was === null) rmSync(path.join(this.copies[name].dir, file), { recursive: true, force: true })
    }
    return others
  }
  head = async (name) => (await this.git(['rev-parse', 'HEAD'], name)).trim()

  /** Puts a copy at a commit, dropping anything left lying around but keeping libraries. */
  async reset(name, commit) {
    await this.git(['checkout', '-q', '-f', '--detach', commit], name)
    await this.git(['clean', '-fdq'], name)
  }
  /** Undoes edits to real files, but keeps new ones, so a repro script survives and doctored code doesn't. */
  undoEdits = (name) => this.git(['checkout', '-q', '-f', 'HEAD', '--', '.'], name)

  async files(base, commit) {
    const list = (await this.git(['diff', '--no-renames', '--no-ext-diff', '--numstat', '-z', base, commit])).split('\0').filter(Boolean)
    return list.map((line) => {
      const [added, removed, ...file] = line.split('\t')
      return { path: file.join('\t'), added: Number(added) || 0, removed: Number(removed) || 0 }
    })
  }
  diff = async (base, commit) =>
    (await this.git(['diff', '--no-renames', '--no-ext-diff', '--no-textconv', base, commit])).slice(0, 400_000)

  /** Every file as it stands at a commit. */
  tree = async (commit) => (await this.git(['ls-tree', '-r', '--name-only', '-z', commit])).split('\0').filter(Boolean)
  /** One file at a commit. It's read out of git and has to be on the list, so a path from the page can't reach anything else. */
  async show(commit, file) {
    if (!(await this.tree(commit)).includes(file)) throw new Error('That file isn’t in this session’s code')
    const text = await this.git(['show', `${commit}:${file}`])
    if (text.includes('\0')) return { text: '', binary: true }
    return { text: text.slice(0, 300_000), cut: text.length > 300_000 }
  }

  /** The finished tests, on the code as it was before: every other changed file goes back. */
  async withoutFix(name, base, commit) {
    await this.reset(name, commit)
    const others = (await this.files(base, commit)).filter((f) => !isTest(f.path))
    for (const { path: file } of others) {
      const was = await this.git(['checkout', '-q', base, '--', `:(literal)${file}`], name, { allow: true })
      if (was === null) rmSync(path.join(this.copies[name].dir, file), { force: true })
    }
    return others.length
  }

  async merge(on, message) {
    const now = (await this.git(['symbolic-ref', '--short', '-q', 'HEAD'], null, { allow: true }))?.trim()
    if (now !== on)
      throw new Error(`Your code is on ${now || 'no branch'} now, but this step started from ${on}. Switch back to ${on} first`)
    const done = await this.git(['merge', '--no-ff', '--no-verify', '-m', message, this.branch], null, { allow: true })
    if (done !== null) return
    await this.git(['merge', '--abort'], null, { allow: true })
    throw new Error('Your code has changed in the same places, so it wasn’t merged. Commit or undo those changes, then try again')
  }

  /* ---- GitHub. Only ever used when you ask for a pull request. ---- */
  /** Where a branch lives on GitHub. */
  async github(on) {
    if (!on) throw new Error('Your code isn’t on a branch, so there’s nothing to open a pull request into')
    const remote = (await this.git(['config', '--get', `branch.${on}.remote`], null, { allow: true }))?.trim() || 'origin'
    const url =
      /^[\w./-]+$/.test(remote) && !remote.startsWith('-')
        ? (await this.git(['remote', 'get-url', '--push', remote], null, { allow: true }))?.trim()
        : ''
    const repo =
      /^(?:https:\/\/(?:[^@/\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(
        url ?? '',
      )?.[1]
    if (!repo) throw new Error('This code isn’t on GitHub yet. Add it there first, then try again')
    return { remote, repo }
  }
  /** What GitHub has for a branch right now. */
  async latest(remote, on) {
    if (
      (await this.git(['fetch', '-q', '--no-tags', '--no-recurse-submodules', remote, `refs/heads/${on}`], null, { allow: true })) === null
    )
      throw new Error(`${on} couldn’t be fetched from GitHub. Check that it’s been pushed, and that you’re online and signed in`)
    return (await this.git(['rev-parse', '--verify', 'FETCH_HEAD'])).trim()
  }
  /** The change on top of what's on GitHub now. False if they clash. */
  async together(name, commit, latest) {
    await this.reset(name, commit)
    if ((await this.git(['merge', '-q', '--no-edit', '--no-verify', latest], name, { allow: true })) !== null) return true
    await this.git(['merge', '--abort'], name, { allow: true })
    return false
  }
  push = (remote) => this.git(['push', '--no-verify', remote, `refs/heads/${this.branch}:refs/heads/${this.branch}`])
  /** Moves your branch forward to GitHub's, only if nothing of yours is in the way. */
  async catchUp(remote, on) {
    const now = (await this.git(['symbolic-ref', '--short', '-q', 'HEAD'], null, { allow: true }))?.trim()
    if (now !== on) throw new Error(`Your code is on ${now || 'no branch'} now. Switch to ${on} first`)
    const latest = await this.latest(remote, on)
    if ((await this.git(['merge', '-q', '--ff-only', '--no-verify', latest], null, { allow: true })) === null)
      throw new Error(`Your ${on} has changes of its own, so this needs you: pull it in your editor or terminal`)
  }

  /** Removes the copies. The branch goes too only when asked. */
  async remove({ branch = false } = {}) {
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    await this.git(['worktree', 'prune'], null, { allow: true })
    if (branch) await this.git(['branch', '-D', this.branch], null, { allow: true })
    rmSync(this.folder, { recursive: true, force: true })
  }
}

const BLOT = {
  GIT_AUTHOR_NAME: 'Blot',
  GIT_AUTHOR_EMAIL: 'blot@localhost',
  GIT_COMMITTER_NAME: 'Blot',
  GIT_COMMITTER_EMAIL: 'blot@localhost',
}

/**
 * A session that works in your own folder, not a copy. Nothing here may commit, switch branches, clean, or touch your
 * index: the folder is yours. What the agent did is kept as checkpoints instead: whole pictures of the folder, made
 * through an index of their own and held under refs/blot/, where no branch or `git status` ever sees them.
 * (The approach is T3 Code's: apps/server GitVcsDriver, MIT.)
 */
export class InPlace extends Copies {
  inplace = true
  /** The last checkpoint. The loop reads it wherever a copy would give its newest commit. */
  tip = ''
  head = async () => this.tip
  /** Each turn that changed something: the folder just before the agent worked, and just after. */
  steps = []
  #from = ''

  get #refs() {
    return `refs/blot/checkpoints/${path.basename(this.folder)}`
  }

  /** The folder as it stands, as a commit of its own. Returns `parent` when nothing differs from it. */
  async snap(parent) {
    mkdirSync(this.folder, { recursive: true })
    const index = path.join(this.folder, 'index')
    const env = { ...BLOT, GIT_INDEX_FILE: index }
    rmSync(index, { force: true })
    // Starting from your own index saves reading every file again. It's a copy: yours is never written.
    const yours = (await this.git(['rev-parse', '--git-path', 'index'], null, { allow: true }))?.trim()
    if (yours && existsSync(path.resolve(this.repo, yours))) copyFileSync(path.resolve(this.repo, yours), index)
    else await this.git(['read-tree', 'HEAD'], null, { env })
    await this.git(['add', '-A'], null, { env })
    const tree = (await this.git(['write-tree'], null, { env })).trim()
    if (parent && tree === (await this.git(['rev-parse', `${parent}^{tree}`])).trim()) return parent
    const commit = (await this.git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'Blot checkpoint'], null, { env })).trim()
    await this.git(['update-ref', `${this.#refs}/${Date.now()}`, commit])
    return commit
  }

  async open() {
    const { base: head, on } = await super.open()
    // Measured from the folder as it is now, so work of yours that isn't committed never counts as the agent's.
    this.tip = await this.snap(head)
    return { base: this.tip, on, changed: 0 }
  }
  async add(name) {
    if (name !== 'write') throw new Error('Working in your own folder is for one agent with no check. Turn Worktree on for a team')
    this.copies.write = { dir: realpathSync(this.repo), git: (await this.git(['rev-parse', '--absolute-git-dir'])).trim() }
  }
  /**
   * Taken just before the agent works. Whatever you changed since its last turn lands in this checkpoint,
   * so it's never counted as the agent's and Undo never touches it.
   */
  async begin() {
    return (this.tip = this.#from = await this.snap(this.tip))
  }
  /** Where a copy would commit, this takes a checkpoint. Null when the folder hasn't changed since the last one. */
  async commit() {
    const to = await this.snap(this.tip)
    if (to === this.tip) return null
    this.steps = [...this.steps, { from: this.#from || this.tip, to }]
    return (this.tip = this.#from = to)
  }

  /** What the session's turns changed, and nothing else that happened in the folder meanwhile. */
  async changed() {
    const all = new Map()
    for (const { from, to } of this.steps)
      for (const f of await this.files(from, to)) {
        const was = all.get(f.path) ?? { path: f.path, added: 0, removed: 0 }
        all.set(f.path, { ...was, added: was.added + f.added, removed: was.removed + f.removed })
      }
    return [...all.values()].sort((a, b) => (a.path < b.path ? -1 : 1))
  }
  async changes() {
    let text = ''
    for (const { from, to } of this.steps) text += await this.diff(from, to)
    return text.slice(0, 400_000)
  }

  /**
   * Takes back the last turn. Only the files that turn changed are touched, and only on disk: ones it made are
   * deleted, the others go back to how they were just before it. The folder as it is now is checkpointed first.
   */
  async undoLast() {
    const step = this.steps.at(-1)
    if (!step) throw new Error('There’s nothing left to undo')
    this.tip = await this.snap(this.tip)
    const parts = (await this.git(['diff', '--no-renames', '--name-status', '-z', step.from, step.to])).split('\0')
    const back = []
    const top = realpathSync(this.repo)
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const file = parts[i + 1]
      const at = path.resolve(top, file)
      if (!at.startsWith(top + path.sep)) continue
      if (parts[i] === 'A') rmSync(at, { force: true })
      else back.push(file)
    }
    if (back.length) {
      const index = path.join(this.folder, 'index-back')
      const env = { GIT_INDEX_FILE: index }
      rmSync(index, { force: true })
      await this.git(['read-tree', step.from], null, { env })
      for (let i = 0; i < back.length; i += 100) await this.git(['checkout-index', '-f', '--', ...back.slice(i, i + 100)], null, { env })
      rmSync(index, { force: true })
    }
    this.steps = this.steps.slice(0, -1)
    this.tip = this.#from = await this.snap(this.tip)
  }

  /* What a copy may do to itself must never happen to your folder. */
  #never() {
    throw new Error('That isn’t done in your own folder')
  }
  reset = () => this.#never()
  undoEdits = () => this.#never()
  onlyTests = () => this.#never()
  withoutFix = () => this.#never()
  together = () => this.#never()
  catchUp = () => this.#never()

  /* Nothing of yours is ever merged, pushed or deleted for a session like this. */
  merge() {
    throw new Error('This session worked in your own folder, so there’s nothing to merge')
  }
  push() {
    throw new Error('This session worked in your own folder. Commit and push it yourself')
  }
  /** Forgets the session: its notes and checkpoints go, and your folder stays exactly as it is. */
  async remove() {
    const refs = (await this.git(['for-each-ref', '--format=%(refname)', `${this.#refs}/`], null, { allow: true })) ?? ''
    for (const ref of refs.split('\n').filter(Boolean)) await this.git(['update-ref', '-d', ref], null, { allow: true })
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}
