import assert from 'node:assert/strict'
import test from 'node:test'
import { fromMarkdown, keptWhole, toMarkdown } from '../src/lib/markdown.ts'

// Exactly what the editor writes for each kind of block, taken from the running app.
const EDITOR =
  '<h1>A</h1><h2>B &amp; <em>c</em></h2><p>Plain <strong>bold</strong> <em>it</em> <code>co&lt;de</code> <s>gone</s> <a target="_blank" rel="noopener noreferrer nofollow" href="https://a.b/c?d=1&amp;e=2">link</a> <mark>hi</mark> <u>u</u> a*b_c 1 &lt; 2<br>next</p><ul><li><p>one</p><ul><li><p>deep</p></li></ul></li><li><p>two</p></li></ul><ol><li><p>first</p></li></ol><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li><li data-checked="false" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>todo</p></div></li></ul><blockquote><p>quoted</p><p>more</p></blockquote><pre><code class="language-js">const a = 1 &lt; 2\n\nb()</code></pre><pre><code>plain</code></pre><hr><p></p><table style="min-width: 80px;"><colgroup><col style="min-width: 80px;"></colgroup><tbody><tr><th><p>h</p></th></tr><tr><td><p>c</p></td></tr></tbody></table><p></p>'

test('everything the editor writes comes back exactly, and the plain parts read as markdown', () => {
  const md = toMarkdown(EDITOR)
  assert.equal(fromMarkdown(md), EDITOR)
  assert.equal(keptWhole(md), false)
  for (const line of [
    '# A',
    '## B & *c*',
    'Plain **bold** *it* `co<de` ~~gone~~ [link](https://a.b/c?d=1&e=2) <mark>hi</mark> <u>u</u> a\\*b\\_c 1 \\< 2<br>next',
    '- one',
    '    - deep',
    '1. first',
    '- [x] done',
    '- [ ] todo',
    '> quoted',
    '```js',
    'const a = 1 < 2',
    '---',
  ])
    assert.ok(md.split('\n').includes(line), `has the line: ${line}\n${md}`)
  // The table has no markdown that would bring it back the same, so it stays as it is.
  assert.ok(md.includes('<table style="min-width: 80px;">'))
})

test('words that look like markdown stay words', () => {
  for (const html of [
    '<p># not a heading</p>',
    '<p>- not a list</p>',
    '<p>1. not a list</p>',
    '<p>&gt; not a quote</p>',
    '<p>---</p>',
    '<p>```</p>',
    '<p>a \\ b [c](d) `e` **f** ~~g~~ &lt;b&gt;</p>',
    '<p> leading space</p>',
    '<p>&lt;div&gt; at the start</p>',
    '<ul><li><p>[ ] not a task</p></li></ul>',
    '<h2>1. A numbered heading</h2>',
  ])
    assert.equal(fromMarkdown(toMarkdown(html)), html, html)
})

test('what markdown can’t carry is kept as it was', () => {
  for (const html of [
    '<div data-callout><p>The box should feel like paper.</p></div>',
    '<p><span style="color: rgb(224, 49, 49);">red</span> and <mark data-color="yellow">lit</mark></p>',
    '<div data-step data-step-id="s1" data-pictures="a,b"><p>Old plan step</p></div>',
    '<p><em><strong>both</strong></em></p>',
    '<p data-trace="t1">kept from here</p>',
    '<pre><code>has ``` in it</code></pre>',
    '<pre><code><span class="hljs-keyword">const</span> a</code></pre>',
    '<details><summary>More</summary><div data-type="detailsContent"><pre><code>a\n\nb</code></pre></div></details>',
    '<ul><li><p>one</p><p>two paragraphs</p></li></ul>',
    '<img src="../Pictures/a.png" alt="x"><p>after</p>',
    '<p></p><p></p>',
    '',
  ]) {
    const md = toMarkdown(html)
    assert.equal(fromMarkdown(md), html, html)
    assert.equal(md.includes('\n\n\n'), false)
  }
})

test('a note that can’t be split into blocks is kept whole', () => {
  for (const html of ['loose words<p>then a block</p>', '<p>unclosed', '<p>has &#10; written out</p><div>\n</div>']) {
    const md = toMarkdown(html)
    assert.equal(keptWhole(md), true, html)
    assert.equal(fromMarkdown(md), html)
  }
})

test('markdown written by hand or by an agent reads sensibly', () => {
  assert.equal(
    fromMarkdown('# Title\n\nSome *words* here.\n\n- a\n- b\n    - c\n\n```\ncode\n```\n'),
    '<h1>Title</h1><p>Some <em>words</em> here.</p><ul><li><p>a</p></li><li><p>b</p><ul><li><p>c</p></li></ul></li></ul><pre><code>code</code></pre>',
  )
  assert.equal(fromMarkdown('a < b and **never closed'), '<p>a &lt; b and <strong>never closed</strong></p>')
})

/* ---- On disk ---- */
const { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = await import('node:fs')
const { tmpdir } = await import('node:os')
const path = (await import('node:path')).default
const { Project } = await import('./files.mjs')
const { tools } = await import('./mcp.mjs')
const { overview } = await import('./overview.mjs')

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const HTML = `<h2>Plan</h2><p>Words &amp; <strong>more</strong></p><ul data-type="taskList"><li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked="checked"><span></span></label><div><p>done</p></div></li></ul><div data-callout><p>Kept as it is</p></div><img src="${PIXEL}">`

test('a project switched to markdown writes .md files, keeps the HTML ones aside, and reads back the same', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'blot-md-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const note = { id: 'page-a1', kind: 'page', title: 'A "quoted": title', html: HTML, updated: 5, work: true, status: 'hold' }
  const day = { id: '2026-12-01', kind: 'day', title: '', html: '<p>today</p>', updated: 6 }
  const project = new Project(dir)
  project.write({ docs: [note, day], tasks: [{ id: 't1', title: 'A task', status: 'next' }] })
  assert.equal(project.format, 'html')
  assert.deepEqual(readdirSync(path.join(dir, 'Pages')), ['a-quoted-title--page-a1.html'])

  project.format = 'markdown'
  assert.equal(new Project(dir).format, 'markdown')
  project.write({ docs: [note, day].map((d) => ({ ...d, md: toMarkdown(d.html) })) })
  assert.deepEqual(readdirSync(path.join(dir, 'Pages')), ['a-quoted-title--page-a1.md'])
  assert.deepEqual(readdirSync(path.join(dir, 'Journal')), ['2026-12-01.md'])
  assert.deepEqual(readdirSync(path.join(dir, 'Before markdown', 'Pages')), ['a-quoted-title--page-a1.html'])
  const file = readFileSync(path.join(dir, 'Pages', 'a-quoted-title--page-a1.md'), 'utf8')
  assert.match(
    file,
    /^---\ntitle: "A \\"quoted\\": title"\nblot: \{"id":"page-a1","kind":"page","updated":5,"work":true,"status":"hold"\}\n---\n\n## Plan\n\nWords & \*\*more\*\*\n\n- \[x\] done\n\n<div data-callout>/,
  )
  // The picture is a file of its own, not a wall of letters in the note.
  assert.match(file, /<img src="\.\.\/Pictures\/[\w.-]+\.png">\n$/)

  const back = new Project(dir).read().content.docs
  assert.equal(fromMarkdown(back['page-a1'].md), HTML)
  assert.deepEqual([back['page-a1'].title, back['page-a1'].work, back['page-a1'].status], ['A "quoted": title', true, 'hold'])
  assert.equal(fromMarkdown(back['2026-12-01'].md), '<p>today</p>')

  // Your own agent and the dashboard read the markdown too.
  const said = tools(dir).read_note.run({ id: 'page-a1' })
  assert.match(said, /## Plan\n\nWords & \*\*more\*\*\n\n- \[x\] done/)
  assert.equal(said.includes('base64'), false)
  assert.match(tools(dir).search_notes.run({ query: 'kept as it is' }), /page-a1/)
  assert.deepEqual(
    overview(dir).notes.map((n) => [n.id, n.title]),
    [
      ['2026-12-01', ''],
      ['page-a1', 'A "quoted": title'],
    ],
  )

  // Renamed, the file follows and nothing is left behind.
  new Project(dir).read() && project.write({ docs: [{ ...note, title: 'New name', md: toMarkdown(HTML) }] })
  assert.deepEqual(readdirSync(path.join(dir, 'Pages')), ['new-name--page-a1.md'])

  // And back to HTML: the markdown file goes, the note is whole.
  project.format = 'html'
  project.write({ docs: [{ ...note, title: 'New name' }] })
  assert.deepEqual(readdirSync(path.join(dir, 'Pages')), ['new-name--page-a1.html'])
  assert.equal(new Project(dir).read().content.docs['page-a1'].html, HTML)
})

test('a markdown file that isn’t Blot’s is left alone, and a damaged one stops the read', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'blot-md-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const project = new Project(dir)
  project.format = 'markdown'
  project.write({ docs: [{ id: 'page-a1', kind: 'page', title: 'Mine', html: '<p>x</p>', md: 'x', updated: 1 }] })
  writeFileSync(path.join(dir, 'Pages', 'README.md'), '# Someone else wrote this\n')
  assert.deepEqual(Object.keys(new Project(dir).read().content.docs), ['page-a1'])
  assert.ok(existsSync(path.join(dir, 'Pages', 'README.md')))
  // Another app adds a property and writes the title its own way: still the same note.
  const mine = path.join(dir, 'Pages', 'mine--page-a1.md')
  writeFileSync(mine, readFileSync(mine, 'utf8').replace('title: "Mine"', 'tags: [x]\ntitle: Mine'))
  const got = new Project(dir).read().content.docs['page-a1']
  assert.deepEqual([got.title, got.md], ['Mine', 'x'])
  assert.equal(overview(dir).notes[0].title, 'Mine')
  // One of Blot's own that has lost its line stops the read, so the note isn't quietly dropped.
  writeFileSync(path.join(dir, 'Pages', 'lost--page-c3.md'), '# Just words\n')
  assert.throws(() => new Project(dir).read(), /lost--page-c3.md is damaged/)
  rmSync(path.join(dir, 'Pages', 'lost--page-c3.md'))
  writeFileSync(path.join(dir, 'Pages', 'bad--page-b2.md'), '---\ntitle: nope\nblot: {broken\n---\n\nx\n')
  assert.throws(() => new Project(dir).read(), /damaged/)
})
