import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, forAgent, read, rebuild, tooFar } from '../src/lib/tidy.ts'

const t = (text, ...marks) => ({
  type: 'text',
  text,
  ...(marks.length && { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) }),
})
const p = (...content) => ({ type: 'paragraph', content })
const li = (...content) => ({ type: 'listItem', content })
const link = { type: 'link', attrs: { href: 'https://example.com/secret' } }
const picture = { type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } }
const note = {
  type: 'doc',
  content: [
    p(t('i think the '), t('composer', 'bold'), t(' is to crowded, it takes 40ms & <b>x</b>')),
    picture,
    { type: 'bulletList', content: [li(p(t('hide options')), { type: 'bulletList', content: [li(p(t('see '), t('this', link)))] })] },
    {
      type: 'taskList',
      content: [{ type: 'taskItem', attrs: { checked: true }, content: [p(t('count controls', { type: 'trace', attrs: { id: 't1' } }))] }],
    },
    { type: 'codeBlock', attrs: { language: null }, content: [t('a < b')] },
  ],
}
const same = (o) => o.units.map((u) => ({ type: u.type, text: u.text, depth: u.depth, from: [u.n] }))
const words = (json) => json.text ?? (json.content ?? []).map(words).join(' ')
const marks = (json) => [...(json.marks ?? []), ...(json.content ?? []).flatMap(marks)]

test('an unchanged answer gives the same note back', () => {
  const o = read(note)
  const r = rebuild(o, same(o))
  assert.deepEqual(r.after, note)
  assert.equal(r.same, true)
  assert.equal(r.kept, 1)
})

test('the agent never sees a picture or where a link goes', () => {
  const sent = JSON.stringify(forAgent(read(note)))
  assert.ok(!sent.includes('base64') && !sent.includes('example.com'))
  assert.match(sent, /\[a picture\]/)
})

test('anything left out is put back in its place', () => {
  const o = read(note)
  const r = rebuild(
    o,
    same(o).filter((b) => ![2, 3].includes(b.from[0])),
  )
  assert.deepEqual(
    r.after.content.map((c) => c.type),
    note.content.map((c) => c.type),
  )
  assert.equal(r.putBack, 2)
})

test('a line it claims to have used but threw away is put back', () => {
  const o = read(note)
  const r = rebuild(
    o,
    same(o).map((b) => (b.from[0] === 1 ? { ...b, text: 'Notes on speed.' } : b)),
  )
  assert.match(words(r.after), /to crowded/)
})

test('it can’t add links, tick boxes or change code', () => {
  const o = read(note)
  const r = rebuild(o, [
    { type: 'text', text: '<a n="9">click</a> <a href="https://bad.example">here</a>', depth: 0, from: [] },
    { type: 'todo', text: 'hide options', depth: 0, from: [3] },
    { type: 'keep', text: 'rm -rf', depth: 0, from: [6, 6] },
  ])
  assert.deepEqual(
    marks(r.after)
      .filter((m) => m.type === 'link')
      .map((m) => m.attrs.href),
    ['https://example.com/secret'],
  )
  assert.equal(r.after.content.filter((c) => c.type === 'codeBlock').length, 1)
  assert.ok(!words(r.after).includes('rm -rf'))
  assert.equal(
    r.after.content.flatMap((c) => (c.type === 'taskList' ? c.content : [])).find((i) => words(i).includes('hide')).attrs.checked,
    false,
  )
})

test('tasks still lead back to their words after an edit', () => {
  const o = read(note)
  const traced = (r) => JSON.stringify(r.after).match(/"id":"t1"/g)?.length
  assert.equal(
    traced(
      rebuild(
        o,
        same(o).map((b) => (b.from[0] === 5 ? { ...b, text: 'Count controls.' } : b)),
      ),
    ),
    1,
  )
  assert.equal(
    traced(
      rebuild(
        o,
        same(o).map((b) => (b.from[0] === 5 ? { ...b, text: 'Count the controls.' } : b)),
      ),
    ),
    1,
  )
})

test('spelling fixes count as your words, new wording doesn’t', () => {
  assert.equal(compare('I recieve teh mesage', 'I receive the message.').kept, 1)
  assert.deepEqual(compare('takes 40 seconds', 'takes 45 seconds').lost, ['40'])
  const o = read({ type: 'doc', content: [p(t('the box feels heavy and i keep opening the wrong menu when i am tired'))] })
  assert.ok(
    !tooFar(
      rebuild(o, [{ type: 'text', text: 'The box feels heavy, and I keep opening the wrong menu when I’m tired.', depth: 0, from: [1] }]),
      o,
    ),
  )
  assert.ok(
    tooFar(
      rebuild(o, [
        {
          type: 'text',
          text:
            'The box feels heavy and I keep opening menus. '.repeat(1) +
            'Users experience significant friction owing to interface complexity, which substantially reduces productivity across sessions.',
          depth: 0,
          from: [1],
        },
      ]),
      o,
    ),
  )
})

test('changes show what went and what came in', () => {
  const o = read({ type: 'doc', content: [p(t('it are slow'))] })
  const r = rebuild(o, [{ type: 'text', text: 'It is slow', depth: 0, from: [1] }])
  const by = (m) => r.changes.content[0].content.filter((n) => n.marks?.some((x) => x.type === m)).map((n) => n.text.trim())
  assert.deepEqual(
    [by('cut'), by('added')],
    [
      ['it', 'are'],
      ['It', 'is'],
    ],
  )
})

test('colours come through a clean up, and only by name', () => {
  const o = read({
    type: 'doc',
    content: [
      p(
        t('one ', { type: 'ink', attrs: { color: 'red' } }),
        t('two', { type: 'highlight', attrs: { color: 'blue' } }),
        t(' three', 'highlight'),
      ),
      { type: 'callout', attrs: { color: 'green' }, content: [p(t('box'))] },
    ],
  })
  assert.equal(o.units[0].text, '<ink c="red">one </ink><mark c="blue">two</mark><mark> three</mark>')
  assert.equal(rebuild(o, same(o)).same, true)
  const made = rebuild(o, [
    { type: 'text', depth: 0, from: [1], text: '<ink c="red;position:fixed">one two three</ink>' },
    { type: 'callout', depth: 0, from: [2], text: 'box' },
  ]).after
  assert.equal(made.content[1].attrs.color, 'green')
  assert.ok(!JSON.stringify(made).includes('"color":"red;'))
})
