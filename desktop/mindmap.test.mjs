import assert from 'node:assert/strict'
import test from 'node:test'
import { drawOf, place, sizeFor, treeOf } from '../src/lib/mindmap.ts'

const lines = [
  { depth: 2, text: 'What I use' },
  { depth: 3, text: 'Send' },
  { depth: 3, text: 'Attach' },
  { depth: 2, text: 'Tuck away' },
  { depth: 3, text: 'Model' },
  { depth: 4, text: 'Effort' },
  { depth: 1, text: '  ' },
]

test('a note’s headings and lists become a tree under its title', () => {
  const tree = treeOf('Calmer composer', lines)
  assert.equal(tree.text, 'Calmer composer')
  assert.deepEqual(
    tree.kids.map((k) => [k.text, k.kids.map((x) => x.text)]),
    [
      ['What I use', ['Send', 'Attach']],
      ['Tuck away', ['Model']],
    ],
  )
  assert.equal(tree.kids[1].kids[0].kids[0].text, 'Effort')
})

test('a note with no title and no outline is still one box', () => {
  assert.deepEqual(treeOf('', []), { text: 'Untitled', kids: [] })
})

test('a very long note stops at sixty boxes', () => {
  const many = Array.from({ length: 200 }, (_, i) => ({ depth: 1, text: `Line ${i}` }))
  assert.equal(treeOf('Big', many).kids.length, 59)
})

test('every box gets a place, a child sits right of its parent, and none overlap', () => {
  const draw = drawOf(treeOf('Calmer composer', lines))
  assert.equal(draw.boxes.length, 7)
  assert.equal(draw.arrows.length, 6)
  const by = new Map(draw.boxes.map((b) => [b.id, b]))
  for (const a of draw.arrows) assert.ok(by.get(a.to).x >= by.get(a.from).x + by.get(a.from).w + 40, `${a.to} is right of ${a.from}`)
  for (const a of draw.boxes)
    for (const b of draw.boxes)
      if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} and ${b.id} overlap`)
})

test('a parent is level with the middle of its children, and the root stays where it is put', () => {
  const kid = (id) => ({ id, w: 100, h: 40, kids: [] })
  const where = place({ id: 'r', w: 100, h: 40, kids: [kid('a'), kid('b'), kid('c')] }, { x: 300, y: 200 })
  assert.deepEqual(where.get('r'), { x: 300, y: 200 })
  assert.equal(where.get('b').y, 200)
  assert.equal(where.get('a').y - 200, 200 - where.get('c').y)
})

test('a box grows taller for long words but never wider than its column', () => {
  assert.deepEqual(sizeFor('Send'), { w: 120, h: 48 })
  const long = sizeFor('Count which composer controls I use this week and write them down')
  assert.equal(long.w, 220)
  assert.ok(long.h > 48)
})
