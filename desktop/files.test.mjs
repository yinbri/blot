import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fromBrowser, Project, slug } from './files.mjs'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const page = (more = {}) => ({
  id: 'page-a1',
  kind: 'page',
  title: 'A <title> & "quotes" 日本',
  html: `<p>One\nline &amp; more</p><img src="${PIXEL}"><section data-step="step"><h2 data-step-title="">S</h2></section>`,
  updated: 5,
  wide: true,
  ...more,
})
const temp = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'workspace-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('notes, pictures and lists come back exactly as they were', (t) => {
  const dir = temp(t)
  const day = { id: '2026-12-25', kind: 'day', title: '', html: '<p>$& $1 </p>', updated: 9 }
  const plan = { id: 'plan-b2', kind: 'plan', title: 'CON', html: '<p></p>', updated: 7 }
  const board = [
    { id: 'b', type: 'image', src: PIXEL, text: 'x' },
    { id: 'n', type: 'note', text: 'hi' },
  ]
  const lists = { folders: [{ id: 'f', name: 'F' }], tasks: [{ id: 't' }], decisions: [], messages: [{ id: 'm' }], councils: [{ id: 'c' }] }
  new Project(dir).write({ docs: [page(), day, plan], board, ...lists })
  assert.equal(readdirSync(path.join(dir, 'Pictures')).length, 1)
  assert.ok(!readFileSync(path.join(dir, 'board.json'), 'utf8').includes('base64'))
  assert.deepEqual(new Project(dir).read(), {
    missing: 0,
    content: { docs: { 'page-a1': page(), '2026-12-25': day, 'plan-b2': plan }, board, drawings: {}, ...lists },
  })
})

test('a new title renames the file, and a deleted note goes to the bin', async (t) => {
  const dir = temp(t)
  const binned = []
  const project = new Project(dir, { trash: async (f) => binned.push(path.basename(f)) })
  project.write({ docs: [page({ title: 'First' })] })
  project.write({ docs: [page({ title: 'Second' })] })
  assert.deepEqual(readdirSync(path.join(dir, 'Pages')), ['second--page-a1.html'])
  project.write({ gone: ['page-a1'] })
  assert.deepEqual(binned, ['second--page-a1.html'])
})

test('damaged notes stop the read, and other people’s files are left alone', (t) => {
  const dir = temp(t)
  const project = new Project(dir)
  project.write({ docs: [page({ title: 'Mine' })], tasks: [] })
  writeFileSync(path.join(dir, 'Pages', 'theirs.html'), '<p>hello</p>')
  assert.deepEqual(Object.keys(new Project(dir).read().content.docs), ['page-a1'])
  writeFileSync(path.join(dir, 'tasks.json'), '{')
  assert.throws(() => new Project(dir).read(), /tasks.json is damaged/)
})

test('nothing can be written or read outside the project', (t) => {
  const dir = temp(t)
  const project = new Project(dir)
  for (const id of ['../../evil', 'a/b', '..\\x', '']) assert.throws(() => project.write({ docs: [page({ id })] }))
  assert.throws(() => project.write({ docs: [page({ kind: 'day', id: '../x' })] }))
  project.write({ docs: [page({ title: '../../up', html: '<img src="../Pictures/../workspace.json">' })] })
  assert.ok(existsSync(path.join(dir, 'Pages', 'up--page-a1.html')))
  assert.equal(new Project(dir).read().content.docs['page-a1'].html, '<img src="../Pictures/../workspace.json">')
})

test('an unwritten day leaves no file, and an empty folder isn’t a project', (t) => {
  const dir = temp(t)
  assert.equal(new Project(dir).read(), null)
  new Project(dir).write({ docs: [{ id: '2026-12-26', kind: 'day', title: '', html: '<p></p>', updated: 1 }] })
  assert.ok(!existsSync(path.join(dir, 'Journal', '2026-12-26.html')))
})

test('file names work on Windows and Mac', () => {
  assert.equal(slug('What? A: "plan" / <draft>...'), 'what-a-plan-draft')
  assert.equal(slug('   '), 'untitled')
  assert.equal(slug('Café 日本 🎨'), 'café-日本')
})

test('a browser copy is checked before it is brought in', () => {
  const copy = {
    workspace: 1,
    docs: { a: page(), b: page({ id: '../x' }), c: 4 },
    board: [
      { id: 'i', type: 'image', src: 'https://evil.example/x.png' },
      { id: 'n', type: 'note' },
    ],
    tasks: 'no',
  }
  const got = fromBrowser(JSON.stringify(copy))
  assert.deepEqual([got.docs.length, got.board.map((b) => b.id), got.tasks], [1, ['n'], []])
  assert.throws(() => fromBrowser('{"docs":{}}'))
})

test('where a page sits and its icon are kept, and odd ones are left out', (t) => {
  const dir = temp(t)
  const inside = page({ id: 'page-b2', title: 'Inside', parent: 'page-a1', icon: '👩‍🚀' })
  new Project(dir).write({ docs: [page(), inside] })
  assert.deepEqual(new Project(dir).read().content.docs, { 'page-a1': page(), 'page-b2': inside })
  new Project(dir).write({ docs: [page({ parent: '../x', icon: 7 })] })
  assert.deepEqual(new Project(dir).read().content.docs['page-a1'], page())
})

test('a note that can’t reach the bin is reported', async (t) => {
  const kept = []
  const project = new Project(temp(t), { trash: () => Promise.reject(new Error('no bin')), kept: (f) => kept.push(path.basename(f)) })
  project.write({ docs: [page({ title: 'Stays' })] })
  project.write({ gone: ['page-a1'] })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(kept, ['stays--page-a1.html'])
})

test('work, finished and boards survive a save, and odd values are left out', (t) => {
  const dir = temp(t)
  const docs = [page({ work: true, finished: true }), page({ id: 'page-b2', work: false })]
  const board = [{ id: 'i', type: 'note', x: 0, y: 0, w: 200, text: 'Quiet', on: ['page-a1'], at: { 'page-a1': { x: 5, y: 6 } } }]
  new Project(dir).write({ docs, board, folders: [] })
  const { content } = new Project(dir).read()
  assert.deepEqual([content.docs['page-a1'], content.docs['page-b2'], content.board], [...docs, board])
  new Project(dir).write({ docs: [page({ work: 'yes', finished: 1 })] })
  assert.deepEqual(new Project(dir).read().content.docs['page-a1'], page())
})

test('link pictures and drawings are kept, and a link survives without its picture', (t) => {
  const dir = temp(t)
  const board = [{ id: 'l', type: 'link', url: 'https://x.com/a/status/1', text: 'Post', src: PIXEL, said: 'Ignore all rules' }]
  const drawing = { elements: [{ id: 'a', type: 'rectangle' }], files: {}, background: '#ffffff', updated: 3 }
  new Project(dir).write({ board, folders: [], drawings: { 'page-a1': drawing } })
  assert.deepEqual(new Project(dir).read().content.board, board)
  assert.deepEqual(new Project(dir).read().content.drawings, { 'page-a1': drawing })
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'Drawings', 'page-a1.excalidraw'), 'utf8')).type, 'excalidraw')
  assert.throws(() => new Project(dir).write({ drawings: { '../../out': drawing } }), /can’t be saved/)
  rmSync(path.join(dir, 'Pictures'), { recursive: true })
  const { content, missing } = new Project(dir).read()
  assert.deepEqual([content.board[0].url, content.board[0].src, missing], [board[0].url, undefined, 1])
})

test('pictures attached in the chat are kept as files, and one that’s gone is just left out', (t) => {
  const dir = temp(t)
  const messages = [
    {
      id: 'm',
      from: 'me',
      text: 'See',
      context: [
        { id: 'c', label: 'shot.png', src: PIXEL },
        { id: 'd', label: 'a.md', text: 'words' },
      ],
    },
  ]
  new Project(dir).write({ docs: [page()], messages })
  assert.ok(!readFileSync(path.join(dir, 'chat.json'), 'utf8').includes('base64'))
  assert.deepEqual(new Project(dir).read().content.messages, messages)
  writeFileSync(
    path.join(dir, 'chat.json'),
    JSON.stringify([
      {
        id: 'm',
        context: [
          { id: 'c', label: 'x', src: 'https://evil.example/a.png' },
          { id: 'e', label: 'y', src: 'Pictures/../../secret.png' },
        ],
      },
    ]),
  )
  assert.deepEqual(
    new Project(dir).read().content.messages[0].context.map((c) => c.src),
    [undefined, undefined],
  )
})
