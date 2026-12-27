import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { runCommand } from './agents.mjs'
import { isRisky, isTest } from './copies.mjs'
import { isProven, secretsIn } from './loop.mjs'
import { Runs } from './runs.mjs'

const BUGGY = 'export const left = (used, all) => Math.floor(100 - (used / all) * 100)\n'
const FIXED = 'export const left = (used, all) => (all ? Math.round(100 - (used / all) * 100) : 0)\n'
const HALF = 'export const left = (used, all) => Math.round(100 - (used / all) * 100)\n'
const TEST =
  "import { left } from './usage.mjs'\nimport { test } from 'node:test'\nimport assert from 'node:assert/strict'\ntest('rounds', () => assert.equal(left(965, 1000), 4))\n"
const job = (provider) => ({ provider, model: 'x', effort: 'low' })
const wrote = (summary, set_aside = []) => ({ summary, set_aside })
const found = (command, got, title = 'Wrong for zero') => ({ title, command, expected: '0', got })

/** A real Git project, with pretend agents that edit real files. */
function setup(t, agents, more = {}) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'workspace-loop-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const repo = path.join(root, 'code')
  const project = path.join(root, 'project')
  mkdirSync(repo)
  mkdirSync(project)
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim()
  git('init', '-qb', 'main')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.com')
  // Windows Git would rewrite line endings, and the tests compare files exactly.
  git('config', 'core.autocrlf', 'false')
  writeFileSync(path.join(repo, 'usage.mjs'), BUGGY)
  writeFileSync(path.join(repo, 'ok.test.mjs'), "import { test } from 'node:test'\ntest('ok', () => {})\n")
  writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\n')
  mkdirSync(path.join(repo, 'node_modules', 'lib'), { recursive: true })
  writeFileSync(path.join(repo, 'node_modules', 'lib', 'index.js'), 'original')
  git('add', '.')
  git('commit', '-qm', 'start')
  const calls = []
  const runs = new Runs({
    home: path.join(root, 'home'),
    onChange: () => {},
    boxed: true,
    ...more,
    ask: async (o) => {
      const role = o.schema.properties.findings ? 'review' : o.schema.properties.body ? 'pull' : o.provider === 'tester' ? 'tests' : 'write'
      calls.push({ role, ...o })
      const next = agents[role][calls.filter((c) => c.role === role).length - 1]
      if (!next) throw new Error(`Unexpected ${role} call`)
      const put = (file, body) => writeFileSync(path.join(o.cwd, file), body)
      return { data: await next({ put, ...o }), session: `${role}-1` }
    },
  })
  const begin = (more = {}) =>
    runs.start(project, repo, {
      plan: 'plan-1',
      step: 's1',
      title: 'Fix usage',
      goal: 'Rounds properly',
      check: 'node --test',
      kind: 'bug',
      access: 'auto',
      jobs: { write: job('claude'), review: job('gemini'), final: job('codex') },
      ...more,
    })
  return { root, repo, project, git, runs, begin, calls }
}
const writeTest = ({ put }) => (put('usage.test.mjs', TEST), wrote('Shows it rounds down'))
const until = async (check) => {
  for (const end = Date.now() + 40_000; Date.now() < end && !check();) await new Promise((r) => setTimeout(r, 25))
  assert.ok(check(), 'took too long')
}

describe('the loop', { concurrency: 3 }, () => {
  test('a full run: made-up findings are dropped, real ones go back, and the fix is proven', async (t) => {
    const { git, repo, runs, begin, project, calls, root } = setup(t, {
      write: [
        writeTest,
        ({ put }) => (put('usage.mjs', HALF), wrote('Rounds')),
        ({ put, prompt }) => {
          assert.match(prompt, /Wrong for zero/)
          assert.doesNotMatch(prompt, /Made up/)
          put('usage.mjs', FIXED)
          return wrote('Handles zero')
        },
      ],
      review: [
        ({ put, cwd }) => {
          // Doctoring the code under review mustn't make a finding stick.
          put('usage.mjs', 'export const left = () => "doctored"\n')
          put(
            'zero.mjs',
            "import { left } from './usage.mjs'\nconsole.log('left is ' + left(0, 0))\nprocess.exit(left(0, 0) === 0 ? 0 : 1)\n",
          )
          put(
            'doctored.mjs',
            "import { left } from './usage.mjs'\nconsole.log(left(1, 2))\nprocess.exit(left(1, 2) === 'doctored' ? 1 : 0)\n",
          )
          assert.ok(existsSync(path.join(cwd, 'usage.test.mjs')))
          return {
            rule: 'Handle zero.',
            findings: [
              found('node zero.mjs', 'left is NaN'),
              found('node doctored.mjs', 'doctored', 'Made up: doctored'),
              found('nope-not-a-command', 'command not found', 'Made up: no such command'),
              found('node zero.mjs', 'left is 77', 'Made up: wrong output'),
              found('true', 'fine', 'Made up: passes'),
            ],
          }
        },
        () => ({ rule: '', findings: [] }),
      ],
    })
    const { state, done } = begin()
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.deepEqual(
      state.findings.map((f) => f.state),
      ['fixed', 'unproven', 'unproven', 'unproven', 'unproven'],
    )
    assert.deepEqual([state.round, state.clean, state.rule], [2, true, 'Handle zero.'])
    assert.equal(state.stages.prove.note, 'Fails without the change, passes with it')
    assert.deepEqual(
      state.files.map((f) => f.path),
      ['usage.mjs', 'usage.test.mjs'],
    )
    // The reviewer never sees the writer's chat, and works somewhere else.
    assert.notEqual(calls[0].cwd, calls.find((c) => c.role === 'review').cwd)
    // Nothing touched the real code until it was merged.
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), BUGGY)
    assert.match(await runs.diff(project, state.id), /Math\.round/)
    await runs.merge(project, state.id)
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), FIXED)
    assert.equal(git('branch', '--list', 'workspace/*'), '')
    assert.equal(git('worktree', 'list').split('\n').length, 1)
    assert.ok(!existsSync(path.join(root, 'home', 'copies', state.id)))
    assert.equal(readFileSync(path.join(repo, 'node_modules/lib/index.js'), 'utf8'), 'original')
  })

  test('a test that passes without the fix is sent back', async (t) => {
    const { begin } = setup(t, {
      write: [
        ({ put }) => (put('usage.test.mjs', TEST.replace(', 4)', ', 3)')), wrote('Weak')),
        ({ prompt, ...o }) => (assert.match(prompt, /proves nothing/), writeTest(o)),
        ({ put }) => (put('usage.mjs', FIXED), wrote('Done')),
      ],
      review: [() => ({ rule: '', findings: [] })],
    })
    const { state, done } = begin()
    await done
    assert.equal(state.status, 'ready', state.problem)
  })

  test('stops asking after three rounds and leaves the rest to you', async (t) => {
    const always = () => ({ rule: '', findings: [found('node -e "console.log(\'still bad\');process.exit(1)"', 'still bad')] })
    const { begin, runs } = setup(t, {
      write: [writeTest, ({ put }) => (put('usage.mjs', FIXED), wrote('a')), () => wrote('b'), () => wrote('c')],
      review: [always, always, always],
    })
    const { state, done } = begin()
    await until(() => state.asking)
    assert.deepEqual([state.asking.kind, state.round], ['rounds', 3])
    runs.answer(state.id, 'enough')
    await done
    assert.deepEqual([state.status, state.clean], ['ready', false])
  })

  test('risky files get a final check, and a reason can set a finding aside', async (t) => {
    const { begin, calls } = setup(t, {
      write: [
        writeTest,
        ({ put }) => (put('usage.mjs', FIXED), put('login.mjs', 'export {}\n'), wrote('a')),
        () => wrote('b', [{ number: 1, why: 'Nobody can do that' }]),
      ],
      review: [
        () => ({ rule: '', findings: [] }),
        () => ({ rule: '', findings: [found('node -e "console.log(\'bad\');process.exit(1)"', 'bad')] }),
        ({ session }) => (assert.equal(session, 'review-1'), { rule: '', findings: [] }),
      ],
    })
    const { state, done } = begin()
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.deepEqual(
      [calls.filter((c) => c.role === 'review').map((c) => c.provider), state.findings[0].state, state.findings[0].why],
      [['gemini', 'codex', 'gemini'], 'aside', 'Nobody can do that'],
    )
    assert.match(state.notes.join(), /login\.mjs/)
  })

  test('a broken agent can be swapped, and stopping leaves your code alone', async (t) => {
    const { begin, runs, project, repo, git, calls } = setup(t, {
      write: [
        () => {
          throw new Error('Usage limit reached')
        },
        writeTest,
        ({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('x')))),
      ],
      review: [],
    })
    const { state, done } = begin()
    await until(() => state.asking)
    assert.match(state.asking.text, /limit/)
    assert.throws(() => begin(), /already running/)
    runs.answer(state.id, 'continue', job('codex'))
    await until(() => calls.length === 3)
    assert.equal(calls[1].provider, 'codex')
    runs.answer(state.id, 'stop')
    await done
    assert.equal(state.status, 'stopped')
    await assert.rejects(runs.merge(project, state.id), /finished/)
    await runs.discard(project, state.id)
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), BUGGY)
    assert.equal(git('branch', '--list', 'workspace/*'), '')
  })

  test('a tampered copy can’t make Git run anything', async (t) => {
    const { begin, repo, root, git } = setup(t, {
      write: [
        writeTest,
        ({ put, cwd }) => {
          const bad = path.join(root, 'bad')
          execFileSync('git', ['init', '-q', bad])
          execFileSync('git', ['-C', bad, 'config', 'core.fsmonitor', `touch ${root}/ran-fsmonitor`])
          // Windows hides this file, and a hidden file can't be written over.
          rmSync(path.join(cwd, '.git'), { force: true })
          put('.git', `gitdir: ${bad}/.git\n`)
          mkdirSync(path.join(cwd, '.husky'))
          put('.husky/pre-commit', `#!/bin/sh\ntouch ${root}/ran-hook\n`)
          chmodSync(path.join(cwd, '.husky/pre-commit'), 0o755)
          put('usage.mjs', FIXED)
          return wrote('a')
        },
      ],
      review: [() => ({ rule: '', findings: [] })],
    })
    git('config', 'core.hooksPath', '.husky')
    const { state, done } = begin()
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.ok(!existsSync(path.join(root, 'ran-fsmonitor')) && !existsSync(path.join(root, 'ran-hook')))
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), BUGGY)
  })

  test('a run cut off by a crash comes back as stopped', (t) => {
    const { project, runs } = setup(t, { write: [], review: [] })
    mkdirSync(path.join(project, 'Runs'))
    writeFileSync(
      path.join(project, 'Runs', 'a-1.json'),
      JSON.stringify({ id: 'a-1', branch: 'workspace/a-1', status: 'running', stages: { write: { state: 'working', note: '' } } }),
    )
    writeFileSync(path.join(project, 'Runs', 'b-1.json'), JSON.stringify({ id: 'b-1', branch: 'main', status: 'ready', stages: {} }))
    const list = runs.list(project)
    assert.deepEqual(
      list.map((r) => [r.id, r.status, r.stages.write.state]),
      [['a-1', 'stopped', 'stopped']],
    )
  })

  test('a session asks, hears you, and can be written to after it ends', async (t) => {
    const clean = () => ({ rule: '', findings: [] })
    const { begin, runs, project, calls } = setup(t, {
      write: [
        () => ({ ...wrote(''), questions: ['Round up or down?'] }),
        ({ prompt, ...o }) => (assert.match(prompt, /<answer>\nUp, please/), writeTest(o)),
        ({ put, prompt }) => (
          assert.match(prompt, /<message>\nBe quick/),
          put('usage.mjs', HALF),
          { ...wrote('Rounds'), heads_up: 'left() rounds now' }
        ),
        ({ prompt, session }) => (assert.match(prompt, /Why round/), assert.equal(session, 'write-1'), wrote('Because it reads better')),
        ({ put, prompt }) => (assert.match(prompt, /Handle zero/), put('usage.mjs', FIXED), wrote('Handles zero')),
      ],
      review: [clean, clean],
    })
    const { state, done } = begin()
    await until(() => state.asking)
    assert.deepEqual([state.asking.kind, state.asking.text], ['question', 'Round up or down?'])
    runs.tell(project, state.id, 'Up, please')
    runs.tell(project, state.id, 'Be quick')
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.equal(state.heads_up, 'left() rounds now')
    const now = () => runs.list(project).find((r) => r.id === state.id)
    // A question gets an answer and nothing is reviewed again.
    runs.tell(project, state.id, 'Why round?')
    await until(() => now().status === 'ready' && now().talk.at(-1).text === 'Because it reads better')
    assert.deepEqual([now().round, now().clean], [1, true])
    // A fresh start of the app remembers enough to carry on.
    const later = new Runs({ home: path.dirname(path.dirname(path.dirname(calls[0].cwd))), onChange: () => {}, ask: runs.ask })
    later.tell(project, state.id, 'Handle zero too')
    const then = () => later.list(project).find((r) => r.id === state.id)
    await until(() => then().status === 'ready')
    assert.deepEqual([then().round, then().did], [2, ['Rounds', 'Handles zero']])
    await later.merge(project, state.id)
    assert.throws(() => later.tell(project, state.id, 'More'), /finished/)
  })

  test('the next step hears what the last one did', async (t) => {
    const { begin, runs, project, calls } = setup(t, {
      write: [
        ({ put }) => (put('usage.mjs', FIXED), { ...wrote('Rounds'), heads_up: 'Zero gives 0' }),
        ({ put }) => (put('b.mjs', 'export {}\n'), wrote('b')),
      ],
      review: [],
    })
    const one = begin({ kind: 'small' })
    await one.done
    await runs.merge(project, one.state.id)
    const two = begin({ kind: 'small', step: 's2', title: 'Next' })
    await two.done
    assert.equal(two.state.status, 'ready', two.state.problem)
    assert.match(calls[1].prompt, /<earlier_steps>\nStep: Fix usage\nDid: Rounds[\s\S]*For later steps: Zero gives 0/)
  })

  test('bad input never reaches an agent', (t) => {
    const { begin } = setup(t, { write: [], review: [] })
    assert.throws(
      () => begin({ jobs: { write: { provider: 'claude', model: '--dangerously-skip-permissions x', effort: 'low' } } }),
      /Pick a model/,
    )
    assert.throws(() => begin({ goal: ' ' }), /what should be true/)
    assert.throws(() => begin({ step: '../x' }), /can’t be found/)
  })

  test('checks can’t reach the internet, your keys or other folders', { skip: process.platform !== 'darwin' }, async (t) => {
    const home = mkdtempSync(path.join(homedir(), '.workspace-test-'))
    t.after(() => rmSync(home, { recursive: true, force: true }))
    const cwd = path.join(home, 'in')
    mkdirSync(cwd)
    process.env.SOME_API_KEY = 'secret'
    const run = (c) => runCommand(c, { cwd, temp: path.join(home, 'temp'), shell: 'zsh' })
    const [inside, outside, web, keys, env, opens, local] = await Promise.all([
      run('echo hi > a && cat a'),
      run('echo hi > ../b'),
      run('curl -m 4 -sI https://example.com'),
      run('ls ~/.ssh ~/.claude'),
      run('env'),
      run('open -a Calculator'),
      run(
        "node -e \"const s=require('http').createServer((q,r)=>r.end('ok')).listen(0,async()=>{console.log(await(await fetch('http://localhost:'+s.address().port)).text());s.close()})\"",
      ),
    ])
    assert.equal(inside.out, 'hi')
    for (const r of [outside, web, keys, opens]) assert.notEqual(r.code, 0)
    assert.ok(!existsSync(path.join(home, 'b')))
    assert.doesNotMatch(env.out, /secret|SOME_API_KEY/)
    assert.equal(local.out, 'ok')
  })

  test('telling files and proof apart', () => {
    assert.deepEqual(['a.test.ts', 'src/__tests__/x.js', 'tests/a.py', 'test_a.py', 'src/latest.ts', 'contest.js'].map(isTest), [
      true,
      true,
      true,
      true,
      false,
      false,
    ])
    assert.deepEqual(['src/auth.ts', 'db/migrations/1.sql', 'src/button.tsx', 'src/login.test.ts'].map(isRisky), [true, true, false, false])
    assert.equal(isProven({ code: 1, out: '\u001b[31mgot   3%\u001b[0m' }, 'got 3%'), true)
    assert.equal(isProven({ code: 1, out: 'got 3%' }, '3'), false)
  })

  test('a separate tester writes the tests and nothing else, and what they catch goes to the writer', async (t) => {
    const EDGE = TEST.replace("test('rounds'", "test('zero', () => assert.equal(left(0, 0), 0))\ntest('rounds'")
    const { begin, calls, repo, project, runs, git } = setup(t, {
      tests: [
        ({ put }) => (put('usage.test.mjs', TEST), put('usage.mjs', FIXED), wrote('Shows it rounds down')),
        ({ put, prompt }) => {
          assert.match(prompt, /You write the unit tests/)
          put('usage.test.mjs', EDGE)
          put('usage.mjs', 'export const left = () => 4\n')
          put('sneaky.mjs', 'x')
          return wrote('Covers zero')
        },
      ],
      write: [
        ({ put, prompt }) => (assert.match(prompt, /Another agent has already written a test/), put('usage.mjs', HALF), wrote('Rounds')),
        ({ put, prompt, cwd }) => {
          assert.match(prompt, /Another agent added unit tests/)
          assert.equal(readFileSync(path.join(cwd, 'usage.mjs'), 'utf8'), HALF)
          assert.equal(existsSync(path.join(cwd, 'sneaky.mjs')), false)
          put('usage.mjs', FIXED)
          return wrote('Handles zero')
        },
      ],
      review: [() => ({ rule: '', findings: [] })],
    })
    const { state, done } = begin({ jobs: { write: job('claude'), tests: job('tester'), review: job('gemini'), final: job('codex') } })
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.deepEqual(
      [state.stages.tests.state, state.clean, calls.map((c) => c.role).join()],
      ['done', true, 'tests,write,tests,write,review'],
    )
    await runs.merge(project, state.id)
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), FIXED)
    assert.ok(!git('ls-files').includes('sneaky'))
  })

  test('a pull request is only drafted until you open it, and only you can merge it', async (t) => {
    const made = []
    let now = 'OPEN'
    const s = setup(
      t,
      {
        write: [writeTest, ({ put }) => (put('usage.mjs', FIXED), put('server.pem', 'KEY=1\n'), wrote('Rounds'))],
        review: [() => ({ rule: '', findings: [] })],
        pull: [
          ({ prompt }) => (
            assert.match(prompt, /passes together with the latest main/),
            { title: '--web\nRound usage', body: 'Rounds.', concerns: ['server.pem is in there'] }
          ),
        ],
      },
      { github: { createPull: async (o) => (made.push(o), 'https://github.com/me/app/pull/7'), pullState: async () => now } },
    )
    // A pretend GitHub: the same address, answered by a folder on this computer.
    // Git runs this through its own sh, on Windows too, so the paths use forward slashes.
    const slashed = (p) => p.replaceAll('\\', '/')
    const far = slashed(path.join(s.root, 'far.git'))
    execFileSync('git', ['clone', '-q', '--bare', s.repo, far])
    const ssh = slashed(path.join(s.root, 'ssh.sh'))
    writeFileSync(ssh, `#!/bin/sh\nfor last; do :; done\nexec \${last%% *} '${far}'\n`, { mode: 0o755 })
    s.git('config', 'core.sshCommand', `sh '${ssh}'`)
    s.git('config', 'ssh.variant', 'simple')
    s.git('remote', 'add', 'origin', 'git@github.com:me/app.git')
    const branches = () => execFileSync('git', ['-C', far, 'branch', '--format=%(refname:short)'], { encoding: 'utf8' }).trim().split('\n')

    const { state, done } = s.begin()
    await done
    assert.equal(state.status, 'ready', state.problem)
    await assert.rejects(s.runs.openPull(s.project, state.id, { title: 'x', body: '' }), /Prepare/)
    const { state: after, done: drafted } = s.runs.draft(s.project, state.id, job('codex'))
    await drafted
    assert.equal(after.problem ?? '', '')
    assert.deepEqual(
      [after.status, after.pull.repo, after.pull.fits, after.pull.check, after.pull.title],
      ['ready', 'me/app', true, 'passes', '--web Round usage'],
    )
    assert.deepEqual([after.pull.secrets, after.pull.extra], [['server.pem'], []])
    assert.deepEqual([branches(), made.length], [['main'], 0])

    await s.runs.openPull(s.project, state.id, { title: 'My title', body: 'My words' })
    assert.deepEqual(branches().sort(), [after.branch, 'main'].sort())
    assert.deepEqual(
      [made[0].repo, made[0].base, made[0].head, made[0].title, made[0].body],
      ['me/app', 'main', after.branch, 'My title', 'My words'],
    )
    await assert.rejects(s.runs.openPull(s.project, state.id, { title: 'x', body: '' }), /already has/)
    await assert.rejects(s.runs.merge(s.project, state.id), /Merge it on GitHub/)

    await s.runs.pullNews(s.project, state.id)
    const get = () => s.runs.list(s.project).find((r) => r.id === state.id)
    assert.equal(get().status, 'ready')
    execFileSync('git', ['-C', far, 'update-ref', 'refs/heads/main', `refs/heads/${after.branch}`])
    now = 'MERGED'
    await s.runs.pullNews(s.project, state.id)
    assert.equal(get().status, 'merged')
    assert.equal(readFileSync(path.join(s.repo, 'usage.mjs'), 'utf8'), BUGGY)
    await s.runs.bring(s.project, state.id)
    assert.equal(readFileSync(path.join(s.repo, 'usage.mjs'), 'utf8'), FIXED)
  })

  test('a draft that can’t be made leaves the finished work as it was', async (t) => {
    const s = setup(t, {
      write: [writeTest, ({ put }) => (put('usage.mjs', FIXED), wrote('Rounds'))],
      review: [() => ({ rule: '', findings: [] })],
    })
    const { state, done } = s.begin()
    await done
    const { state: after, done: drafted } = s.runs.draft(s.project, state.id, job('codex'))
    await drafted
    assert.equal(after.status, 'ready')
    assert.match(after.problem, /isn’t on GitHub yet/)
    await s.runs.merge(s.project, state.id)
  })

  test('keys are spotted by file, without repeating them', () => {
    const found = secretsIn('+++ b/a.js\n+const k = "ghp_' + 'a'.repeat(36) + '"\n+++ b/b.js\n+fine\n', [
      { path: '.env.example' },
      { path: 'x/.env.local' },
    ])
    assert.deepEqual(found, ['x/.env.local', 'a.js'])
  })
})

describe('a session without a plan', () => {
  const quick = (goal) => ({
    quick: true,
    plan: undefined,
    step: undefined,
    title: '',
    check: undefined,
    goal,
    jobs: { write: job('claude') },
  })

  test('it changes the code, keeps what it did, and is ready to merge with no review', async (t) => {
    const { runs, begin, project, repo, calls } = setup(t, {
      write: [
        ({ put, onEvent }) => {
          onEvent({ t: 'start', id: 'a', kind: 'read', text: 'usage.mjs' })
          onEvent({ t: 'end', id: 'a', state: 'ok' })
          onEvent({ t: 'start', id: 'b', kind: 'edit', text: 'usage.mjs' })
          put('usage.mjs', FIXED)
          return wrote('Zero no longer divides')
        },
      ],
    })
    const { state, done } = begin(quick('Stop it dividing by zero'))
    await done
    assert.equal(state.status, 'ready')
    assert.equal(state.quick, true)
    assert.equal(state.title, 'Stop it dividing by zero')
    assert.deepEqual(
      state.files.map((f) => f.path),
      ['usage.mjs'],
    )
    assert.deepEqual(
      state.talk.map((m) => [m.from, m.text]),
      [
        ['me', 'Stop it dividing by zero'],
        ['session', 'Zero no longer divides'],
      ],
    )
    // Each thing it did is there once, and what it finished says so.
    assert.equal(state.log.find((l) => l.end)?.id, '1:a')
    assert.deepEqual(
      state.log.filter((l) => l.kind && l.kind !== 'note').map((l) => [l.kind, l.text]),
      [
        ['read', 'usage.mjs'],
        ['edit', 'usage.mjs'],
      ],
    )
    assert.equal(state.turns.length, 1)
    assert.ok(state.turns[0].ended >= state.turns[0].at)
    assert.deepEqual(
      calls.map((c) => c.role),
      ['write'],
    )
    assert.match(calls[0].prompt, /Stop it dividing by zero/)
    assert.equal(runs.list(project).length, 1)

    // Merging is the only way its work reaches your code.
    await runs.merge(project, state.id)
    assert.equal(runs.list(project)[0].status, 'merged')
    // Git on Windows may check the file out with its own line endings.
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8').replaceAll('\r\n', '\n'), FIXED)
    assert.throws(() => runs.tell(project, state.id, 'One more thing'), /This session is finished/)
  })

  test('one that only answered can still be removed, with its copy and branch', async (t) => {
    const { runs, begin, project, git } = setup(t, { write: [() => wrote('Nothing needs changing')] })
    const { state, done } = begin(quick('Is this right?'))
    await done
    assert.match(git('branch', '--list', state.branch), /workspace\//)
    await runs.discard(project, state.id)
    assert.equal(runs.list(project)[0].status, 'discarded')
    assert.equal(git('branch', '--list', state.branch), '')
    assert.equal(git('worktree', 'list').split('\n').length, 1)
  })

  test('a question is answered with nothing changed, and a later message starts a new turn', async (t) => {
    const { runs, begin, project } = setup(t, {
      // Codex numbers what it does from nothing each time it's asked.
      write: [
        ({ onEvent }) => (onEvent({ t: 'start', id: 'item_0', kind: 'said', text: 'Looking' }), wrote('It floors where it should round')),
        ({ put, onEvent }) => (
          onEvent({ t: 'start', id: 'item_0', kind: 'said', text: 'Fixing' }),
          put('usage.mjs', HALF),
          wrote('Rounds now')
        ),
      ],
    })
    const { state, done } = begin(quick('Why is the number low?'))
    await done
    assert.equal(state.status, 'ready')
    assert.deepEqual(state.files, [])
    assert.equal(state.talk.at(-1).text, 'It floors where it should round')

    runs.tell(project, state.id, 'Round it then')
    await until(() => !runs.busy)
    const after = runs.list(project)[0]
    assert.equal(after.status, 'ready')
    assert.equal(after.turns.length, 2)
    assert.ok(after.turns.every((turn) => turn.ended))
    assert.deepEqual(
      after.files.map((f) => f.path),
      ['usage.mjs'],
    )
    assert.equal(after.talk.at(-1).text, 'Rounds now')
    // Its files can be listed and read, and nothing outside them.
    assert.ok((await runs.tree(project, state.id)).includes('usage.mjs'))
    assert.equal((await runs.file(project, state.id, 'usage.mjs')).text.replaceAll('\r\n', '\n'), HALF.replaceAll('\r\n', '\n'))
    await assert.rejects(runs.file(project, state.id, '../usage.mjs'), /isn’t in this session/)
    await assert.rejects(runs.file(project, state.id, 'HEAD'), /isn’t in this session/)
    // The second turn's steps don't take the first turn's names.
    const ids = after.log.filter((l) => l.kind === 'said').map((l) => l.id)
    assert.deepEqual(ids, ['1:item_0', '2:item_0'])
  })

  const team = (goal, more = {}) => ({
    ...quick(goal),
    jobs: { write: job('claude'), review: job('codex'), tests: job('tester') },
    ...more,
  })

  test('as a team, someone else reviews the change; with no check, nobody writes tests', async (t) => {
    const { begin, calls } = setup(t, {
      write: [({ put }) => (put('usage.mjs', FIXED), wrote('Zero no longer divides'))],
      review: [() => ({ rule: '', findings: [] })],
    })
    const { state, done } = begin(team('Stop it dividing by zero'))
    await done
    assert.equal(state.status, 'ready')
    assert.equal(state.kind, 'feature')
    assert.equal(state.jobs.tests, undefined)
    assert.deepEqual(
      calls.map((c) => [c.role, c.provider]),
      [
        ['write', 'claude'],
        ['review', 'codex'],
      ],
    )
    assert.equal(state.stages.review.state, 'done')
    assert.equal(state.stages.prove.state, 'skipped')
  })

  test('as a team with a check, tests are written, it is reviewed, and the check proves it', async (t) => {
    const { begin, calls } = setup(t, {
      write: [({ put }) => (put('usage.mjs', FIXED), wrote('Zero no longer divides'))],
      tests: [
        ({ put }) => (put('zero.test.mjs', "import { test } from 'node:test'\ntest('zero', () => {})\n"), wrote('One test for zero')),
      ],
      review: [() => ({ rule: '', findings: [] })],
    })
    const { state, done } = begin(team('Stop it dividing by zero', { check: 'node --test' }))
    await done
    assert.equal(state.status, 'ready')
    assert.deepEqual(
      calls.map((c) => c.role),
      ['write', 'tests', 'review'],
    )
    assert.equal(state.stages.tests.state, 'done')
    assert.equal(state.stages.prove.state, 'done')
    assert.ok(state.files.some((f) => f.path === 'zero.test.mjs'))
  })

  test('a team that only answered is not reviewed', async (t) => {
    const { begin, calls } = setup(t, { write: [() => wrote('Nothing needs changing')], review: [], tests: [] })
    const { state, done } = begin(team('Is this right?', { check: 'node --test' }))
    await done
    assert.equal(state.status, 'ready')
    assert.deepEqual(state.files, [])
    assert.deepEqual(
      calls.map((c) => c.role),
      ['write'],
    )
  })

  test('in your own folder it never commits, counts only its own changes, and each turn can be undone', async (t) => {
    const { runs, begin, project, repo, git, calls } = setup(t, {
      write: [
        ({ put }) => (put('usage.mjs', FIXED), put('new.txt', 'made by the agent\n'), wrote('Zero no longer divides')),
        ({ put }) => (put('second.txt', 'a second thing\n'), wrote('Added a second file')),
        () => wrote('Nothing more to do'),
      ],
    })
    // Work of yours that isn't committed: one file edited, one new, one staged.
    const read = (f) => readFileSync(path.join(repo, f), 'utf8')
    writeFileSync(path.join(repo, 'ok.test.mjs'), '// mine\n')
    writeFileSync(path.join(repo, 'mine.txt'), 'mine\n')
    writeFileSync(path.join(repo, 'staged.txt'), 'staged\n')
    git('add', 'staged.txt')
    const head = git('rev-parse', 'HEAD')
    const yours = () => {
      assert.equal(git('rev-parse', 'HEAD'), head)
      assert.equal(git('branch', '--format=%(refname:short)'), 'main')
      assert.equal(git('diff', '--cached', '--name-only'), 'staged.txt')
      assert.equal(git('worktree', 'list').split('\n').length, 1)
      assert.deepEqual([read('ok.test.mjs'), read('mine.txt'), read('staged.txt')], ['// mine\n', 'mine\n', 'staged\n'])
    }
    const now = () => runs.list(project)[0]
    const paths = () => now().files.map((f) => f.path)

    const { state, done } = begin({ ...quick('Stop it dividing by zero'), inplace: true })
    await done
    assert.equal(state.status, 'ready', state.problem)
    assert.equal(state.inplace, true)
    assert.equal(realpathSync(calls[0].cwd), realpathSync(repo))
    assert.match(calls[0].prompt, /their real folder, not a copy/)
    assert.deepEqual(paths(), ['new.txt', 'usage.mjs'])
    assert.equal(read('usage.mjs'), FIXED)
    yours()
    await assert.rejects(() => runs.merge(project, state.id), /nothing to merge/)
    assert.match(await runs.diff(project, state.id), /made by the agent/)

    // Something of yours written between its turns is never taken for its work.
    writeFileSync(path.join(repo, 'between.txt'), 'mine, between turns\n')
    runs.tell(project, state.id, 'And a second file')
    await until(() => !runs.busy && now().status === 'ready' && now().files.length === 3)
    assert.deepEqual(paths(), ['new.txt', 'second.txt', 'usage.mjs'])
    assert.equal(now().steps.length, 2)
    assert.doesNotMatch(await runs.diff(project, state.id), /between turns/)

    // Undo takes back the last turn only, and nothing you did before or after it.
    writeFileSync(path.join(repo, 'after.txt'), 'mine, after it finished\n')
    await runs.undo(project, state.id)
    assert.equal(existsSync(path.join(repo, 'second.txt')), false)
    assert.deepEqual(paths(), ['new.txt', 'usage.mjs'])
    assert.equal(read('usage.mjs'), FIXED)
    assert.deepEqual([read('between.txt'), read('after.txt')], ['mine, between turns\n', 'mine, after it finished\n'])
    yours()

    // The agent is told, since it can't see the button.
    runs.tell(project, state.id, 'Anything else?')
    await until(() => !runs.busy && now().status === 'ready' && now().talk.at(-1).text === 'Nothing more to do')
    assert.match(calls[2].prompt, /pressed Undo/)

    // Then the first turn. A file it made is deleted; one it edited goes back.
    await runs.undo(project, state.id)
    assert.equal(read('usage.mjs'), BUGGY)
    assert.equal(existsSync(path.join(repo, 'new.txt')), false)
    assert.deepEqual(paths(), [])
    assert.deepEqual([read('between.txt'), read('after.txt')], ['mine, between turns\n', 'mine, after it finished\n'])
    yours()
    await assert.rejects(() => runs.undo(project, state.id), /nothing left to undo/)

    // Removing the session leaves the folder alone and takes its checkpoints with it.
    writeFileSync(path.join(repo, 'usage.mjs'), FIXED)
    await runs.discard(project, state.id)
    assert.equal(now().status, 'discarded')
    assert.equal(read('usage.mjs'), FIXED)
    assert.equal(git('for-each-ref', 'refs/blot'), '')
    yours()
  })

  test('it can move to another of its agent’s models and keep the conversation, but not to another agent', async (t) => {
    const { runs, begin, project, calls } = setup(t, { write: [() => wrote('Nothing needs changing'), () => wrote('Still nothing')] })
    const { state, done } = begin(quick('Is this right?'))
    await done
    const now = () => runs.list(project)[0]
    assert.throws(() => runs.model(project, state.id, { provider: 'codex', model: 'gpt', effort: 'low' }), /stays with the agent/)
    runs.model(project, state.id, { provider: 'claude', model: 'haiku', effort: 'low' })
    assert.equal(now().jobs.write.model, 'haiku')
    runs.tell(project, state.id, 'And now?')
    await until(() => !runs.busy && now().talk.at(-1).text === 'Still nothing')
    assert.deepEqual([calls[1].model, calls[1].effort, calls[1].session], ['haiku', 'low', 'write-1'])
  })

  test('a team never works in your own folder', async (t) => {
    const { begin, repo, calls } = setup(t, { write: [() => wrote('Nothing needs changing')], review: [] })
    const { state, done } = begin({ ...quick('Is this right?'), inplace: true, jobs: { write: job('claude'), review: job('gemini') } })
    await done
    assert.equal(state.inplace, undefined)
    assert.notEqual(realpathSync(calls[0].cwd), realpathSync(repo))
  })

  test('it needs a message, and a real step still needs its plan', (t) => {
    const { begin } = setup(t, { write: [] })
    assert.throws(() => begin(quick('  ')), /Write a message first/)
    assert.throws(() => begin({ plan: '', step: '' }), /can’t be found/)
  })
})

test('what a run did is kept in a file of its own, and found again', async (t) => {
  const changes = []
  const { project, root, runs, begin } = setup(
    t,
    { write: [writeTest, ({ put }) => (put('usage.mjs', FIXED), wrote('Fixed it'))], review: [() => ({ findings: [], rule: '' })] },
    { onChange: (_p, state, from) => changes.push([state.log.length, from]) },
  )
  const { state, done } = begin()
  await done
  assert.ok(state.log.length > 1)
  const file = (id, end) => path.join(project, 'Runs', `${id}.${end}`)
  const kept = JSON.parse(readFileSync(file(state.id, 'json'), 'utf8'))
  assert.equal(kept.log, undefined)
  const lines = readFileSync(file(state.id, 'log.jsonl'), 'utf8').trim().split('\n')
  assert.deepEqual(
    lines.map((l) => JSON.parse(l)),
    state.log,
  )
  // The page is told where each piece of news starts, and never sent the same part twice.
  let had = 0
  for (const [length, from] of changes) {
    assert.equal(from, had)
    had = length
  }
  assert.equal(had, state.log.length)

  // A run from before the log had its own file still opens.
  writeFileSync(
    file('old-1', 'json'),
    JSON.stringify({
      ...kept,
      id: 'old-1',
      branch: 'workspace/old-1',
      status: 'stopped',
      log: [{ kind: 'note', text: 'From before', at: 1 }],
    }),
  )
  const again = new Runs({ home: path.join(root, 'home'), onChange: () => {} })
  assert.deepEqual(again.list(project).find((r) => r.id === state.id).log, state.log)
  assert.equal(again.list(project).find((r) => r.id === 'old-1').log[0].text, 'From before')

  // Removing a session takes what it did with it.
  await again.discard(project, state.id)
  assert.ok(!existsSync(file(state.id, 'log.jsonl')))
  assert.deepEqual(again.list(project).find((r) => r.id === state.id).log, [])
})

describe('several at once', () => {
  const quick = (goal, more = {}) => ({
    quick: true,
    plan: undefined,
    step: undefined,
    title: '',
    check: undefined,
    goal,
    jobs: { write: job('claude') },
    ...more,
  })
  /** Something to wait on, and to let go of. */
  const gate = () => {
    let open
    const wait = new Promise((ok) => (open = ok))
    return { wait, open }
  }
  /** A writer that makes the file its message names, once it's let go or stopped. */
  const writer = (gates) =>
    Array(8).fill(async ({ put, prompt, signal }) => {
      const name = /\b(alpha|beta|gamma|delta)\b/.exec(prompt)[1]
      await Promise.race([gates[name]?.wait, new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('Stopped'))))])
      put(`${name}.txt`, name)
      return wrote(`Made ${name}`)
    })

  test('each works in a copy of its own, one ending leaves the others going, and a merge marks the rest as behind', async (t) => {
    const gates = { alpha: gate(), beta: gate() }
    const { runs, begin, project, repo, calls } = setup(t, { write: writer(gates) })
    const a = begin(quick('Make alpha'))
    const b = begin(quick('Make beta'))
    await until(() => calls.length === 2)
    assert.notEqual(calls[0].cwd, calls[1].cwd)
    assert.throws(() => runs.tell(project, a.state.id, ''), /Write a message/)
    gates.alpha.open()
    await a.done
    assert.equal(a.state.status, 'ready')
    // The other is still working, and can still be talked to and stopped.
    assert.equal(b.state.status, 'running')
    assert.ok(runs.busy)
    await assert.rejects(runs.discard(project, b.state.id), /Stop it first/)
    await runs.merge(project, a.state.id)
    assert.equal(readFileSync(path.join(repo, 'alpha.txt'), 'utf8'), 'alpha')
    // It started from the code as it was before that merge.
    assert.equal(b.state.behind, true)
    gates.beta.open()
    await b.done
    assert.equal(b.state.status, 'ready')
    assert.ok(!runs.busy)
    // Two merges asked for together go in one after the other.
    await Promise.all([runs.merge(project, b.state.id), assert.rejects(runs.merge(project, b.state.id), /finished/)])
    assert.equal(readFileSync(path.join(repo, 'beta.txt'), 'utf8'), 'beta')
    assert.equal(runs.list(project).find((r) => r.id === b.state.id).status, 'merged')
  })

  test('only so many work at once, and quitting stops them all', async (t) => {
    const gates = { alpha: gate(), beta: gate(), gamma: gate() }
    const { runs, begin, project } = setup(t, { write: writer(gates) }, { most: 2 })
    const a = begin(quick('Make alpha'))
    const b = begin(quick('Make beta'))
    assert.throws(() => begin(quick('Make gamma')), /Two sessions are already working/)
    gates.alpha.open()
    await a.done
    // Picking one up again counts too.
    const c = begin(quick('Make gamma'))
    assert.throws(() => runs.tell(project, a.state.id, 'Make delta too'), /already working/)
    await runs.stopAll()
    assert.deepEqual([b.state.status, c.state.status], ['stopped', 'stopped'])
    assert.ok(!runs.busy)
  })

  test('one session at a time in your folder itself, and nothing is merged into it meanwhile', async (t) => {
    const gates = { alpha: gate(), beta: gate() }
    const { runs, begin, project, repo } = setup(t, { write: writer(gates) })
    const here = begin(quick('Make alpha', { inplace: true }))
    assert.throws(() => begin(quick('Make gamma', { inplace: true })), /already working in this folder/)
    // One in a copy of its own is no trouble.
    const copy = begin(quick('Make beta'))
    gates.beta.open()
    await copy.done
    assert.equal(copy.state.status, 'ready')
    await assert.rejects(runs.merge(project, copy.state.id), /working in this folder itself/)
    gates.alpha.open()
    await here.done
    assert.equal(readFileSync(path.join(repo, 'alpha.txt'), 'utf8'), 'alpha')
    // Writing to it twice in a hurry wakes it once.
    gates.delta = gate()
    const now = () => runs.list(project).find((r) => r.id === here.state.id)
    runs.tell(project, here.state.id, 'Make delta')
    await until(() => now().status === 'running')
    assert.throws(() => begin(quick('Make gamma', { inplace: true })), /already working in this folder/)
    gates.delta.open()
    await until(() => now().status === 'ready' && !runs.busy)
    assert.equal(readFileSync(path.join(repo, 'delta.txt'), 'utf8'), 'delta')
    await runs.merge(project, copy.state.id)
    assert.equal(readFileSync(path.join(repo, 'beta.txt'), 'utf8'), 'beta')
  })

  test('a plan’s steps still go in order, beside anything else', async (t) => {
    const hold = gate()
    const { runs, begin } = setup(t, {
      write: Array(4).fill(async ({ signal }) => {
        await Promise.race([hold.wait, new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('Stopped'))))])
        return wrote('Nothing')
      }),
      review: [],
    })
    begin()
    assert.throws(() => begin(), /already running/)
    assert.throws(() => begin({ step: 's2' }), /Another step of this plan/)
    // Another plan's step and a session with no plan don't wait for it.
    begin({ plan: 'plan-2' })
    begin(quick('Something else'))
    await runs.stopAll()
  })

  test('attempts at one step run side by side, and merging one removes the rest', async (t) => {
    const hold = gate()
    const tries = new Map()
    let slow = ''
    const { runs, begin, project, repo, git, root, calls } = setup(t, {
      write: Array(4).fill(async ({ put, cwd, prompt }) => {
        tries.set(cwd, (tries.get(cwd) ?? 0) + 1)
        if (/attempt 1 of 2/.test(prompt)) slow = cwd
        if (tries.get(cwd) === 1) return writeTest({ put })
        // The first attempt is slower than the second.
        if (cwd === slow) await hold.wait
        put('usage.mjs', FIXED)
        return wrote('Rounds')
      }),
      review: Array(2).fill(() => ({ rule: '', findings: [] })),
    })
    const one = begin({ group: 'g1', attempt: 1, of: 2 })
    const two = begin({ group: 'g1', attempt: 2, of: 2 })
    // Anything else at this step is still turned away, and so is nonsense.
    assert.throws(() => begin(), /already running/)
    assert.throws(() => begin({ group: 'g2', attempt: 1, of: 2 }), /already running/)
    assert.throws(() => begin({ group: '../x', attempt: 1, of: 2 }), /already running/)
    await two.done
    assert.equal(two.state.status, 'ready', two.state.problem)
    assert.deepEqual([two.state.group, two.state.attempt, two.state.of], ['g1', 2, 2])
    // Each is told it's one of two, outside anything that's only material to read, and leans its own way.
    const told = (n) => calls.find((c) => c.role === 'write' && new RegExp(`attempt ${n} of 2`).test(c.prompt)).prompt
    assert.match(told(1), /most direct change/)
    assert.match(told(2), /different design/)
    assert.doesNotMatch(told(2).match(/<plan_notes>[\s\S]*<\/plan_notes>/)?.[0] ?? '', /attempt 2 of 2/)
    await assert.rejects(runs.merge(project, two.state.id, true), /Another attempt is still working/)
    hold.open()
    await one.done
    assert.equal(one.state.status, 'ready', one.state.problem)
    // Removing the others has to be asked for, and a pull request waits until it's settled.
    await assert.rejects(runs.merge(project, two.state.id), /removes the others/)
    assert.throws(() => runs.draft(project, two.state.id, job('codex')), /Discard the other attempts first/)
    await runs.merge(project, two.state.id, true)
    assert.equal(readFileSync(path.join(repo, 'usage.mjs'), 'utf8'), FIXED)
    const now = (id) => runs.list(project).find((r) => r.id === id).status
    assert.deepEqual([now(one.state.id), now(two.state.id)], ['discarded', 'merged'])
    assert.ok(!existsSync(path.join(root, 'home', 'copies', one.state.id)))
    assert.equal(git('branch', '--list', 'workspace/*'), '')
    await assert.rejects(runs.merge(project, one.state.id), /finished/)
  })

  test('the checks of two sessions on the same code take turns', async (t) => {
    let now = 0
    let most = 0
    const tries = new Map()
    const { begin } = setup(
      t,
      {
        write: Array(4).fill(({ put, cwd }) => {
          tries.set(cwd, (tries.get(cwd) ?? 0) + 1)
          if (tries.get(cwd) === 1) return writeTest({ put })
          put('usage.mjs', FIXED)
          return wrote('Rounds')
        }),
        review: Array(2).fill(() => ({ rule: '', findings: [] })),
      },
      {
        command: async (command, more) => {
          most = Math.max(most, ++now)
          try {
            await new Promise((ok) => setTimeout(ok, 30))
            return await runCommand(command, more)
          } finally {
            now--
          }
        },
      },
    )
    const a = begin()
    const b = begin({ plan: 'plan-2' })
    await Promise.all([a.done, b.done])
    assert.deepEqual([a.state.status, b.state.status], ['ready', 'ready'], a.state.problem || b.state.problem)
    assert.equal(most, 1)
  })

  test('a finished session can be carried on in the agent’s own program, and says so', async (t) => {
    const gates = { alpha: gate() }
    const { runs, begin, project, calls, repo } = setup(t, { write: writer(gates) })
    const run = begin(quick('Make alpha'))
    await until(() => calls.length === 1)
    // Not while it's still working.
    assert.throws(() => runs.handOff(project, run.state.id), /Stop it first/)
    gates.alpha.open()
    await run.done
    assert.equal(run.state.status, 'ready', run.state.problem)
    const { dir, command } = runs.handOff(project, run.state.id)
    assert.equal(command, 'claude --resume write-1')
    assert.equal(dir, runs.place(project, run.state.id))
    assert.equal(runs.list(project)[0].handed, 'claude')
    // What's changed there and never saved still comes along when it's merged.
    writeFileSync(path.join(dir, 'later.txt'), 'made in Claude Code')
    await runs.merge(project, run.state.id)
    assert.equal(readFileSync(path.join(repo, 'later.txt'), 'utf8'), 'made in Claude Code')
    assert.equal(readFileSync(path.join(repo, 'alpha.txt'), 'utf8'), 'alpha')
    // Once it's merged its files are gone, so there's nothing to carry on with.
    assert.throws(() => runs.handOff(project, run.state.id), /Those files are gone/)
  })

  test('one stopped while its check waits its turn stops there and then', async (t) => {
    const hold = gate()
    const tries = new Map()
    let waiting = 0
    const { runs, begin } = setup(
      t,
      {
        write: Array(4).fill(({ put, cwd }) => {
          tries.set(cwd, (tries.get(cwd) ?? 0) + 1)
          return tries.get(cwd) === 1 ? writeTest({ put }) : wrote('Nothing')
        }),
        review: [],
      },
      { command: async (command, more) => (waiting++, await hold.wait, runCommand(command, more)) },
    )
    const a = begin()
    await until(() => waiting === 1)
    const b = begin({ plan: 'plan-2' })
    await until(() => b.state.doing?.kind === 'command' || b.state.stages.reproduce)
    await new Promise((ok) => setTimeout(ok, 300))
    // The second one's check hasn't started: it's behind the first one's.
    assert.equal(waiting, 1)
    runs.answer(b.state.id, 'stop')
    await b.done
    assert.equal(b.state.status, 'stopped')
    assert.equal(a.state.status, 'running')
    hold.open()
    await runs.stopAll()
  })
})
