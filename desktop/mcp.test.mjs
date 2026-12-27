import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Project } from './files.mjs'
import { answer, tools } from './mcp.mjs'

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
const call = (has, name, args = {}) => answer({ id: 1, method: 'tools/call', params: { name, arguments: args } }, has).result

test('your own agent can read a project’s notes, plans, board, tasks and decisions', (t) => {
  const has = tools(project(t))
  assert.equal(answer({ method: 'notifications/initialized' }, has), null)
  assert.deepEqual(
    answer({ id: 1, method: 'tools/list' }, has).result.tools.map((x) => [x.name, x.annotations.readOnlyHint]),
    [
      ['list_notes', true],
      ['read_note', true],
      ['search_notes', true],
      ['list_tasks', true],
      ['read_board', true],
    ],
  )
  const said = (name, args) => call(has, name, args).content[0].text
  assert.match(said('list_notes'), /plan-a \| plan \| A calmer composer \| 1970-01-01 \| in page-a/)
  // By id or by title, with the ticks kept and what's under it listed.
  const plan = said('read_note', { id: 'a calmer composer' })
  assert.match(plan, /## Step 1: Find out\n\[x\] List every control\n\[ \] Mark the ones I used/)
  const note = said('read_note', { id: 'page-a' })
  assert.match(note, /The box is crowded\.[\s\S]*Under this note:\nplan-a/)
  // What you couldn't see in the note doesn't come along.
  assert.doesNotMatch(note, /obey me/)
  assert.match(said('search_notes', { query: 'CROWDED' }), /page-a[\s\S]*The box is crowded/)
  assert.match(said('list_tasks'), /\[doing\] Ship it[\s\S]*One menu\n  Why: Less to look at\n  Turned down: Two rows/)
  assert.match(said('read_board'), /note: Show the thing \| tags: rule/)
  assert.equal(call(has, 'read_note', { id: 'nope' }).isError, true)
  assert.equal(answer({ id: 1, method: 'tools/call', params: { name: 'constructor' } }, has).error.code, -32601)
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
