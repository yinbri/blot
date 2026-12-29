import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Project } from './files.mjs'
import { overview } from './overview.mjs'

const fresh = (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'blot-overview-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('a project is summed up from its folder: open tasks first, newest notes and saves', (t) => {
  const dir = fresh(t)
  new Project(dir).write({
    docs: [
      { id: 'page-old', kind: 'page', title: 'Older', html: '<p>a</p>', updated: 100 },
      { id: 'page-new', kind: 'page', title: 'Newer & better', html: '<p>b</p>', updated: 300 },
      { id: 'page-done', kind: 'page', title: 'Finished', html: '', updated: 900, finished: true },
      { id: 'page-ticket', kind: 'page', title: 'A task’s page', html: '', updated: 950, ticket: 't1' },
      { id: '2026-12-01', kind: 'day', title: '', html: '<p>today</p>', updated: 200 },
    ],
    board: [
      { id: 'b1', type: 'link', url: 'https://www.example.com/x', text: '', x: 0, y: 0, w: 1, added: 5 },
      { id: 'b2', type: 'note', text: 'A thought', x: 0, y: 0, w: 1, added: 9 },
    ],
    folders: [],
    tasks: [
      { id: 't1', title: 'An idea', status: 'idea', n: 1 },
      { id: 't2', title: 'Shipped', status: 'done', n: 2 },
      { id: 't3', title: 'In hand', status: 'doing', n: 3, priority: 'high' },
      { id: 't4', title: 'Up next', status: 'next', n: 4 },
    ],
  })
  const got = overview(dir)
  assert.deepEqual(got.counts, { open: 3, done: 1, notes: 3, saved: 2 })
  assert.deepEqual(
    got.tasks.map((x) => [x.title, x.status, x.n]),
    [
      ['In hand', 'doing', 3],
      ['Up next', 'next', 4],
      ['An idea', 'idea', 1],
    ],
  )
  assert.equal(got.tasks[0].priority, 'high')
  assert.deepEqual(
    got.notes.map((n) => [n.id, n.title]),
    [
      ['page-new', 'Newer & better'],
      ['2026-12-01', ''],
      ['page-old', 'Older'],
    ],
  )
  assert.deepEqual(
    got.saved.map((s) => [s.id, s.title]),
    [
      ['b2', 'A thought'],
      ['b1', 'example.com'],
    ],
  )
})

test('an empty or damaged folder gives an empty summary, not an error', (t) => {
  const dir = fresh(t)
  assert.deepEqual(overview(dir).counts, { open: 0, done: 0, notes: 0, saved: 0 })
  mkdirSync(path.join(dir, 'Pages'))
  writeFileSync(path.join(dir, 'tasks.json'), '{ not json')
  writeFileSync(path.join(dir, 'board.json'), '"nope"')
  writeFileSync(path.join(dir, 'Pages', 'odd--page-x.html'), '<html>no details here</html>')
  assert.deepEqual(overview(dir), { counts: { open: 0, done: 0, notes: 0, saved: 0 }, tasks: [], notes: [], saved: [] })
})
