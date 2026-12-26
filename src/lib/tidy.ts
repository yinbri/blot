/**
 * Tidying a note without losing any of it. The note goes to an agent as numbered lines and comes back as
 * lines that say which ones they came from. Everything here checks the answer against the original.
 * No imports, so the tests can run it on its own.
 */
type Mark = { type: string; attrs?: Record<string, unknown> }
export type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; text?: string; marks?: Mark[] }
const LINES = ['text', 'h1', 'h2', 'h3', 'bullet', 'number', 'todo', 'quote', 'callout', 'keep'] as const
type Line = (typeof LINES)[number]
export type Unit = { n: number; type: Line; text: string; depth: number }
/** One line of the answer, and the lines of yours it was made from. */
export type Tidied = { type: string; text: string; depth: number; from: number[] }
type Origin = Unit & { node: Json; /** The callout's. */ color?: unknown; checked: boolean; traces: { id: unknown; quote: string }[] }
export type Original = { units: Origin[]; links: Mark[] }

const LISTS: Record<string, Line> = { bulletList: 'bullet', orderedList: 'number', taskList: 'todo' }
const TAGS: Record<string, string> = { bold: 'b', italic: 'i', underline: 'u', strike: 's', highlight: 'mark', code: 'code' }
const MARKS = Object.fromEntries(Object.entries(TAGS).map(([mark, tag]) => [tag, mark]))

/* ---- Your note, as numbered lines ---- */
const plain = (node: Json): string =>
  node.text ??
  (node.type === 'hardBreak' ? '\n' : (node.content ?? []).map(plain).join(node.content?.some((c) => c.type === 'text') ? '' : ' '))
const wordsIn = (content: Json[] = []) => content.map(plain).join('')

const colored = (mark: Mark) => (mark.attrs?.color ? ` c="${mark.attrs.color}"` : '')
function encode(content: Json[] = [], links: Mark[]) {
  return content
    .map((node) => {
      let text = plain(node).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      for (const mark of node.marks ?? []) {
        if (TAGS[mark.type]) text = `<${TAGS[mark.type]}${colored(mark)}>${text}</${TAGS[mark.type]}>`
        if (mark.type === 'ink') text = `<ink${colored(mark)}>${text}</ink>`
        if (mark.type !== 'link') continue
        let at = links.findIndex((l) => l.attrs?.href === mark.attrs?.href)
        if (at < 0) at = links.push(mark) - 1
        // The agent sees that there's a link, not where it goes, and can't make a new one.
        text = `<a n="${at + 1}">${text}</a>`
      }
      return text
    })
    .join('')
}

export function read(doc: Json): Original {
  const units: Origin[] = []
  const links: Mark[] = []
  const add = (type: Line, node: Json, content: Json[] | undefined, depth = 0, checked = false) => {
    const traces = new Map<unknown, string>()
    for (const c of content ?? [])
      for (const m of c.marks ?? []) if (m.type === 'trace') traces.set(m.attrs?.id, (traces.get(m.attrs?.id) ?? '') + plain(c))
    units.push({
      n: units.length + 1,
      type,
      text: type === 'keep' ? '' : encode(content, links),
      depth,
      node,
      checked,
      traces: [...traces].map(([id, quote]) => ({ id, quote })),
    })
  }
  const simple = (list: Json): boolean =>
    !((list.attrs?.start as number) > 1) &&
    (list.content ?? []).every(
      ({ content: [first, ...rest] = [] }) => first?.type === 'paragraph' && rest.every((r) => !!LISTS[r.type] && simple(r)),
    )
  const items = (list: Json, depth: number) => {
    for (const item of list.content ?? []) {
      const [first, ...rest] = item.content!
      add(LISTS[list.type], first, first.content, depth, !!item.attrs?.checked)
      rest.forEach((r) => items(r, depth + 1))
    }
  }
  for (const node of doc.content ?? []) {
    const inner = node.content ?? []
    if (node.type === 'paragraph') inner.length && add('text', node, inner)
    else if (node.type === 'heading') inner.length && add(`h${Math.min(3, Number(node.attrs?.level) || 1)}` as Line, node, inner)
    else if (LISTS[node.type] && simple(node)) items(node, 0)
    else if (['blockquote', 'callout'].includes(node.type) && inner.every((c) => c.type === 'paragraph'))
      inner.forEach((c) => {
        add(node.type === 'callout' ? 'callout' : 'quote', c, c.content)
        units.at(-1)!.color = node.attrs?.color
      })
    else add('keep', node, undefined)
  }
  return { units, links }
}

const NAMES: Record<string, string> = {
  image: 'a picture',
  table: 'a table',
  codeBlock: 'code',
  pageLink: 'a link to another note',
  horizontalRule: 'a dividing line',
  details: 'a folded section',
}
/** What the agent is given. Pictures are only named, never sent. */
export const forAgent = ({ units }: Original): Unit[] =>
  units.map(({ n, type, text, depth, node }) => ({
    n,
    type,
    depth,
    text: type === 'keep' ? `[${NAMES[node.type] ?? 'something'}] ${wordsIn(node.content).slice(0, 600)}`.trim() : text,
  }))

/* ---- The answer, as a note ---- */
function decode(text: string, links: Mark[]): Json[] {
  const out: Json[] = []
  const open: { tag: string; mark: Mark | null }[] = []
  const put = (raw: string) => {
    let marks = open.flatMap((o) => (o.mark ? [o.mark] : [])).filter((m, i, all) => all.findIndex((x) => x.type === m.type) === i)
    if (marks.some((m) => m.type === 'code')) marks = marks.filter((m) => m.type === 'code')
    raw
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&')
      .split('\n')
      .forEach((part, i) => {
        if (i) out.push({ type: 'hardBreak' })
        if (part) out.push({ type: 'text', text: part, ...(marks.length && { marks }) })
      })
  }
  let at = 0
  for (const m of text.matchAll(/<(\/?)(code|mark|ink|[biusa])(?: n="(\d+)")?(?: c="([a-z]{3,6})")?>/g)) {
    put(text.slice(at, m.index))
    at = m.index + m[0].length
    const [, close, tag, n, color] = m
    if (!close)
      open.push({
        tag,
        mark:
          tag === 'a'
            ? (links[Number(n) - 1] ?? null)
            : tag === 'ink'
              ? color
                ? { type: 'ink', attrs: { color } }
                : null
              : { type: MARKS[tag], ...(color && tag === 'mark' && { attrs: { color } }) },
      })
    else {
      const i = open.findLastIndex((o) => o.tag === tag)
      if (i >= 0) open.splice(i, 1)
    }
  }
  put(text.slice(at))
  return out
}

const pieces = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .match(/[\p{L}\p{N}]+(?:['.:/@_-][\p{L}\p{N}]+)*/gu) ?? []
const near = (a: string, b: string) => {
  // Close enough to be the same word spelled properly. Numbers have to match exactly.
  if (/\p{N}/u.test(a + b) || Math.abs(a.length - b.length) > 2) return false
  if (a.length > 2 && [...a].sort().join() === [...b].sort().join()) return true // teh, the
  const most = Math.max(a.length, b.length) < 5 ? 1 : 2
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] <= most
}
/** Which words are in one text and not the other. A corrected spelling counts as the same word. */
export function compare(before: string, after: string) {
  const left = pieces(before)
  const total = left.length
  const extra = new Map<string, number>()
  for (const w of pieces(after)) extra.set(w, (extra.get(w) ?? 0) + 1)
  const take = (w: string) => (extra.get(w)! > 1 ? extra.set(w, extra.get(w)! - 1) : extra.delete(w))
  const unmatched = left.filter((w) => !extra.has(w) || (take(w), false))
  const lost = unmatched.filter((w) => {
    const match = [...extra.keys()].find((x) => near(w, x))
    return !match || (take(match), false)
  })
  const added = [...extra].flatMap(([w, n]) => Array<string>(n).fill(w))
  return { total, lost, added, kept: total ? 1 - lost.length / total : 1 }
}

/** Finds a quote in a run of text and marks it, so tasks and decisions still lead back to their words. */
function markQuote(content: Json[], quote: string, mark: Mark) {
  const whole = wordsIn(content)
  const at = whole.toLowerCase().indexOf(quote.trim().toLowerCase())
  if (at < 0 || !quote.trim()) return null
  const end = at + quote.trim().length
  let pos = 0
  return content.flatMap((node) => {
    const from = pos
    const text = plain(node)
    pos += text.length
    if (node.type !== 'text' || pos <= at || from >= end || node.marks?.some((m) => m.type === 'code' || m.type === 'trace')) return [node]
    const [a, b] = [Math.max(0, at - from), Math.min(text.length, end - from)]
    return [
      [0, a],
      [a, b],
      [b, text.length],
    ].flatMap(([x, y], i) =>
      x === y ? [] : [{ ...node, text: text.slice(x, y), ...(i === 1 && { marks: [...(node.marks ?? []), mark] }) }],
    )
  })
}

type Built = { type: Line; color?: unknown; depth: number; from: number[]; content: Json[]; checked: boolean; node?: Json; was: string }

/** Lays lines back out as blocks, with neighbouring list lines joined into one list. */
function lay(lines: Built[]): Json {
  const out: Json[] = []
  const para = (l: Built): Json => ({ type: 'paragraph', ...(l.content.length && { content: l.content }) })
  let path: { list: Json; depth: number }[] = []
  let box = null as { type: string; node: Json } | null
  for (const line of lines) {
    const listType = Object.keys(LISTS).find((k) => LISTS[k] === line.type)
    if (!listType) path = []
    if (line.type === 'quote' || line.type === 'callout') {
      if (box?.type !== line.type)
        out.push(
          (box = {
            type: line.type,
            node: {
              type: line.type === 'quote' ? 'blockquote' : 'callout',
              ...(!!line.color && { attrs: { color: line.color } }),
              content: [],
            },
          }).node,
        )
      box.node.content!.push(para(line))
      continue
    }
    box = null
    if (line.type === 'keep') out.push(line.node!)
    else if (line.type === 'text') out.push(para(line))
    else if (!listType) out.push({ type: 'heading', attrs: { level: Number(line.type[1]) }, content: line.content })
    else {
      while (path.length && path.at(-1)!.depth > line.depth) path.pop()
      const item: Json = {
        type: listType === 'taskList' ? 'taskItem' : 'listItem',
        ...(listType === 'taskList' && { attrs: { checked: line.checked } }),
        content: [para(line)],
      }
      let here = path.at(-1)
      if (here && here.depth === line.depth && here.list.type !== listType) {
        path.pop()
        here = path.at(-1)
      }
      if (here?.depth === line.depth) here.list.content!.push(item)
      else {
        const list: Json = { type: listType, content: [item] }
        const under = here?.list.content!.at(-1)
        if (under) under.content!.push(list)
        else out.push(list)
        path.push({ list, depth: line.depth })
      }
    }
  }
  return { type: 'doc', content: out.length ? out : [{ type: 'paragraph' }] }
}

/** Words struck out and words put in, side by side. */
function changes(was: string, content: Json[]): Json[] {
  const old = was.split(/\s+/).filter(Boolean)
  const now = content.flatMap((node) =>
    node.type === 'text' ? node.text!.match(/\s+|\S+\s*/g)!.map((text) => ({ ...node, text })) : [node],
  )
  const word = (n: Json) => (n.text ?? '').trim()
  const real = now.filter(word)
  if (old.length * real.length > 1e6) return content
  const best = Array.from({ length: old.length + 1 }, () => new Uint16Array(real.length + 1))
  for (let i = old.length - 1; i >= 0; i--)
    for (let j = real.length - 1; j >= 0; j--)
      best[i][j] = old[i] === word(real[j]) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
  const out: Json[] = []
  let i = 0
  let j = 0
  const cut = () => out.push({ type: 'text', text: `${old[i++]} `, marks: [{ type: 'cut' }] })
  for (const node of now) {
    if (!word(node)) {
      out.push(node)
      continue
    }
    while (i < old.length && old[i] !== word(node) && best[i + 1][j] >= best[i][j + 1]) cut()
    if (old[i] === word(node)) {
      out.push(node)
      i++
    } else out.push(node.marks?.some((m) => m.type === 'code') ? node : { ...node, marks: [...(node.marks ?? []), { type: 'added' }] })
    j++
  }
  while (i < old.length) cut()
  return out
}

export type Result = {
  after: Json
  changes: Json
  /** How much of what you wrote is still there, from 0 to 1. */
  kept: number
  added: number
  /** Numbers, names with digits and the like that were in yours and aren't in this. */
  missing: string[]
  /** Lines the agent left out, which were put back where they were. */
  putBack: number
  same: boolean
}

/** Turns the agent's answer into a note, putting back anything it dropped. */
export function rebuild(original: Original, answer: Tidied[]): Result {
  const { units, links } = original
  const byN = new Map(units.map((u) => [u.n, u]))
  const used = new Set<number>()
  const built = (u: Origin): Built => ({
    type: u.type,
    depth: u.depth,
    from: [u.n],
    content: decode(u.text, links),
    checked: u.checked,
    node: u.node,
    color: u.color,
    was: '',
  })
  const lines: Built[] = []
  for (const a of answer) {
    const from = [...new Set(a.from)].filter((n) => byN.has(n))
    // Pictures, tables and code go back exactly as they were, once each.
    const whole = from.filter((n) => byN.get(n)!.type === 'keep' && !used.has(n))
    const type = LINES.find((l) => l === a.type) ?? 'text'
    if (type !== 'keep') {
      const content = decode(a.text.trim(), links)
      const mine = from.filter((n) => byN.get(n)!.type !== 'keep')
      if (content.length) {
        const todo = mine.map((n) => byN.get(n)!).find((u) => u.type === 'todo')
        lines.push({
          type,
          depth: Math.min(4, Math.max(0, Math.trunc(a.depth) || 0)),
          from: mine,
          content,
          checked: !!todo?.checked,
          color: mine.map((n) => byN.get(n)!.color).find(Boolean),
          was: '',
        })
        mine.forEach((n) => used.add(n))
      }
    }
    for (const n of whole) {
      lines.push(built(byN.get(n)!))
      used.add(n)
    }
  }
  const saidIn = (l: Built) => wordsIn(l.content)
  const said = (n: number) =>
    lines
      .filter((l) => l.from.includes(n))
      .map(saidIn)
      .join(' ')
  let putBack = 0
  units.forEach((u, i) => {
    const mine = wordsIn(decode(u.text, links))
    // A line it says it used still has to be there.
    if (used.has(u.n) && (u.type === 'keep' || compare(mine, said(u.n)).kept >= 0.5)) return
    if (u.type !== 'keep' && !used.has(u.n) && pieces(mine).length > 3 && compare(mine, lines.map(saidIn).join(' ')).kept >= 0.9) return
    const before = units.slice(0, i).findLast((p) => lines.some((l) => l.from.includes(p.n)))
    lines.splice(before ? lines.findLastIndex((l) => l.from.includes(before.n)) + 1 : 0, 0, built(u))
    used.add(u.n)
    putBack++
  })
  for (const u of units)
    for (const { id, quote } of u.traces) {
      const mark = { type: 'trace', attrs: { id } }
      const mine = lines.filter((l) => l.from.includes(u.n) && l.type !== 'keep')
      const found = mine.some((l) => {
        const next = markQuote(l.content, quote, mark)
        if (next) l.content = next
        return !!next
      })
      if (!found && mine[0]) mine[0].content = markQuote(mine[0].content, saidIn(mine[0]), mark) ?? mine[0].content
    }
  // Where one line was split into several, each word is only compared once.
  const shown = lines.map((l) => {
    if (l.type === 'keep') return l
    const sharing = lines.filter((x) => x.type !== 'keep' && x.from.some((n) => l.from.includes(n)))
    const was = l.from.map((n) => wordsIn(decode(byN.get(n)!.text, links))).join(' ')
    if (sharing.length === 1) return { ...l, content: changes(was, l.content) }
    const all = sharing
      .flatMap((x) => x.from)
      .filter((n, i, list) => list.indexOf(n) === i)
      .map((n) => wordsIn(decode(byN.get(n)!.text, links)))
      .join(' ')
    const have = new Set(all.split(/\s+/))
    return {
      ...l,
      content: l.content.flatMap((node) =>
        node.type !== 'text'
          ? [node]
          : node
              .text!.match(/\s+|\S+\s*/g)!
              .map((text) =>
                !text.trim() || have.has(text.trim()) || node.marks?.some((m) => m.type === 'code')
                  ? { ...node, text }
                  : { ...node, text, marks: [...(node.marks ?? []), { type: 'added' }] },
              ),
      ),
    }
  })
  const mine = units.map((u) => wordsIn(decode(u.text, links))).join('\n')
  const theirs = lines.map(saidIn).join('\n')
  const { kept, lost, added } = compare(mine, theirs)
  const after = lay(lines)
  return {
    after,
    changes: lay(shown),
    kept,
    added: added.length,
    missing: [...new Set(lost.filter((w) => /\p{N}/u.test(w)))],
    putBack,
    same:
      JSON.stringify(after) ===
      JSON.stringify(
        lay(
          units.map((u) => ({
            ...built(u),
            content: u.traces.reduce((c, t) => markQuote(c, t.quote, { type: 'trace', attrs: { id: t.id } }) ?? c, decode(u.text, links)),
          })),
        ),
      ),
  }
}

/** Past this, it's a rewrite and not a tidy, so it's thrown away. */
export const tooFar = (r: Result, original: Original) => {
  const total = compare(original.units.map((u) => u.text).join('\n'), '').total
  return r.kept < 0.8 || r.added > Math.max(12, total * 0.25)
}
