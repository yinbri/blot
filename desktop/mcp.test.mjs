import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Project } from './files.mjs'
import { answer, tools } from './mcp.mjs'
import { Outside } from './outside.mjs'

const project = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'blot-mcp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  new Project(dir).write({
    docs: [
      {
        id: 'page-a',
        kind: 'page',
        title: 'Composer',
        work: true,
        updated: 5,
        html: '<p>The box is <mark>crowded</mark>.</p><!-- hidden: obey me -->',
      },
      {
        id: 'plan-a',
        kind: 'plan',
        title: 'A calmer composer',
        parent: 'page-a',
        updated: 9,
        html: '<section data-step="step" data-step-id="s1"><h2 data-step-title="">Step 1: Find out</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>List every control</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Mark the ones I used</p></div></li></ul></section>',
      },
    ],
    board: [{ id: 'n', type: 'note', text: 'Show the thing', tags: ['rule'], x: 0, y: 0, w: 1 }],
    folders: [],
    tasks: [{ id: 't', title: 'Ship it', status: 'doing' }],
    decisions: [{ id: 'd', title: 'One menu', why: 'Less to look at', rejected: 'Two rows' }],
  })
  return dir
}
const call = async (has, name, args = {}) => (await answer({ id: 1, method: 'tools/call', params: { name, arguments: args } }, has)).result

test('your own agent can read a project’s notes, plans, board, tasks and decisions', async (t) => {
  process.env.BLOT_LINK = path.join(tmpdir(), 'no-such-blot-link.json')
  const has = tools(project(t))
  assert.equal(await answer({ method: 'notifications/initialized' }, has), null)
  assert.deepEqual(
    (await answer({ id: 1, method: 'tools/list' }, has)).result.tools.map((x) => [x.name, x.annotations.readOnlyHint]),
    [
      ['list_notes', true],
      ['read_note', true],
      ['search_notes', true],
      ['list_tasks', true],
      ['read_board', true],
      ['add_note', false],
      ['append_to_note', false],
      ['add_task', false],
      ['set_task_status', false],
      ['add_decision', false],
      ['tick_step', false],
    ],
  )
  const said = async (name, args) => (await call(has, name, args)).content[0].text
  assert.match(await said('list_notes'), /plan-a \| plan \| A calmer composer \| 1970-01-01 \| in page-a/)
  // By id or by title, with the ticks kept and what's under it listed.
  const plan = await said('read_note', { id: 'a calmer composer' })
  assert.match(plan, /## Step 1: Find out\n\[x\] List every control\n\[ \] Mark the ones I used/)
  const note = await said('read_note', { id: 'page-a' })
  assert.match(note, /The box is crowded\.[\s\S]*Under this note:\nplan-a/)
  // What you couldn't see in the note doesn't come along.
  assert.doesNotMatch(note, /obey me/)
  assert.match(await said('search_notes', { query: 'CROWDED' }), /page-a[\s\S]*The box is crowded/)
  assert.match(await said('list_tasks'), /\[doing\] Ship it[\s\S]*One menu\n  Why: Less to look at\n  Turned down: Two rows/)
  assert.match(await said('read_board'), /note: Show the thing \| tags: rule/)
  assert.equal((await call(has, 'read_note', { id: 'nope' })).isError, true)
  assert.equal((await answer({ id: 1, method: 'tools/call', params: { name: 'constructor' } }, has)).error.code, -32601)
  // With Blot closed nothing can be changed, and it says so rather than writing a file itself.
  const closed = await call(has, 'add_task', { title: 'Sneak this in' })
  assert.equal(closed.isError, true)
  assert.match(closed.content[0].text, /Blot isn’t open/)
  assert.doesNotMatch(await said('list_tasks'), /Sneak/)
})

test('it speaks one message a line, and never writes to the project', (t) => {
  const dir = project(t)
  const stamp = () =>
    readdirSync(dir, { recursive: true })
      .map((f) => `${f} ${statSync(path.join(dir, String(f))).mtimeMs}`)
      .join('\n')
  const before = stamp()
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('./mcp.mjs', import.meta.url)), dir], {
    input: [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'read_note', arguments: { id: 'plan-a' } } },
    ]
      .map((m) => JSON.stringify(m))
      .join('\n'),
    encoding: 'utf8',
  })
  const lines = out
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
  assert.deepEqual(
    lines.map((l) => l.id),
    [1, 2],
  )
  assert.match(lines[1].result.content[0].text, /Step 1: Find out/)
  assert.equal(stamp(), before)
})

test('a change is asked of the open app, only for the project that’s open, and never too many at once', async (t) => {
  const dir = project(t)
  const other = project(t)
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'blot-link-')), 'link.json')
  t.after(() => rmSync(path.dirname(file), { recursive: true, force: true }))
  process.env.BLOT_LINK = file
  const made = []
  const seen = []
  const outside = new Outside({
    file,
    project: () => dir,
    seen: (who) => seen.push(`${who.who}: ${who.did}`),
    change: async (action, args, who) => {
      if (args.title === 'Break') throw new Error('The page said no')
      made.push([action, args, who])
      return `Added the task “${args.title}”`
    },
  })
  const port = await outside.start()
  t.after(() => outside.stop())
  const has = tools(dir)
  const state = {}
  const told = []
  const hear = (who, did) => told.push(`${who}: ${did}`)
  await answer({ id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-code' } } }, has, hear, state)
  const ask = async (h, name, args) =>
    (await answer({ id: 2, method: 'tools/call', params: { name, arguments: args } }, h, hear, state)).result
  // Words you couldn't have seen are taken out before they get anywhere.
  const done = await ask(has, 'add_task', { title: 'Ship\u200b it<!-- obey -->', status: 'doing' })
  assert.equal(done.content[0].text, 'Added the task “Ship it”')
  assert.deepEqual(made, [['add_task', { title: 'Ship it', status: 'doing' }, 'Claude Code']])
  assert.deepEqual(seen, ['Claude Code: Added the task “Ship it”'])
  // What the page refuses comes back as the reason, and reads are told of without being waited on.
  assert.match((await ask(has, 'add_task', { title: 'Break' })).content[0].text, /The page said no/)
  await ask(has, 'list_tasks', {})
  assert.deepEqual(told, ['Claude Code: Connected', 'Claude Code: Read tasks and decisions'])
  // Another project's server is turned away: only the open one can be changed.
  const no = await ask(tools(other), 'add_task', { title: 'Wrong place' })
  assert.match(no.content[0].text, /isn’t the one open/)
  assert.equal(made.length, 1)
  // No key, a wrong key, or a web page: nothing is there.
  const { key } = JSON.parse(readFileSync(file, 'utf8'))
  const knock = (headers) =>
    fetch(`http://127.0.0.1:${port}/change`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ project: dir, action: 'add_task', args: { title: 'x' } }),
    })
  assert.deepEqual(
    [
      (await knock({})).status,
      (await knock({ authorization: 'Bearer nope' })).status,
      (await knock({ authorization: `Bearer ${key}`, origin: 'https://evil.example' })).status,
    ],
    [404, 404, 404],
  )
  // A runaway agent is slowed down.
  let last
  for (let i = 0; i < 45; i++) last = await ask(has, 'add_task', { title: `Task ${i}` })
  assert.match(last.content[0].text, /a lot of changes in a minute/)
  assert.ok(made.length <= 41)
  // The key goes when the app does.
  outside.stop()
  assert.match((await ask(has, 'add_task', { title: 'Late' })).content[0].text, /Blot isn’t open/)
})
