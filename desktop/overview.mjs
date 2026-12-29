import { existsSync, openSync, readSync, closeSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * What's going on in a project, read straight from its folder without opening it: open tasks, the notes touched
 * last, and what was saved last. Nothing is written, and a damaged file just leaves its part empty.
 */
const unescape = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
const ORDER = { doing: 0, next: 1, idea: 2 }
const list = (dir, name) => {
  try {
    const got = JSON.parse(readFileSync(path.join(dir, name), 'utf8'))
    return Array.isArray(got) ? got : Array.isArray(got?.items) ? got.items : []
  } catch {
    return []
  }
}
/** The top of a note's file, where its name and details are. The words below aren't read. */
function head(file) {
  const fd = openSync(file, 'r')
  try {
    const buf = Buffer.alloc(4096)
    return buf.toString('utf8', 0, readSync(fd, buf, 0, buf.length, 0))
  } finally {
    closeSync(fd)
  }
}
function noteAt(file) {
  try {
    const top = head(file).replace(/\r\n/g, '\n')
    const front = file.endsWith('.md') ? (/^---\n([\s\S]*?)\n---/.exec(top)?.[1] ?? '') : ''
    const line = (key) => new RegExp(`^${key}: (.*)$`, 'm').exec(front)?.[1]
    const md = line('blot') ? [null, line('title') ?? '""', line('blot')] : null
    const about = md ?? /<meta name="workspace" content="([^"]*)">/.exec(top)
    if (!about) return null
    const { id, kind, updated, ticket, finished } = JSON.parse(md ? md[2] : unescape(about[1]))
    if (typeof id !== 'string' || ticket || finished) return null
    return {
      id,
      kind: kind === 'day' ? 'day' : kind === 'plan' ? 'plan' : 'page',
      title: String(md ? asTitle(md[1]) : unescape(/<title>([^<]*)<\/title>/.exec(top)?.[1] ?? '')).slice(0, 200),
      updated: Number(updated) || statSync(file).mtimeMs,
    }
  } catch {
    return null
  }
}
const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const asTitle = (said) => {
  try {
    return JSON.parse(said)
  } catch {
    return said
  }
}

export function overview(dir, { tasks: mostTasks = 8, notes: mostNotes = 4, saved: mostSaved = 4 } = {}) {
  const all = list(dir, 'tasks.json').filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string')
  const open = all.filter((t) => t.status in ORDER)
  const notes = []
  for (const folder of ['Pages', 'Journal']) {
    const at = path.join(dir, folder)
    if (!existsSync(at)) continue
    for (const name of readdirSync(at)) {
      if (!/\.(html|md)$/.test(name) || name.startsWith('.')) continue
      const note = noteAt(path.join(at, name))
      if (note) notes.push(note)
    }
  }
  const saved = list(dir, 'board.json')
    .filter((b) => b && typeof b.id === 'string' && ['link', 'image', 'note'].includes(b.type))
    .sort((a, b) => (Number(b.added) || 0) - (Number(a.added) || 0))
  return {
    counts: { open: open.length, done: all.length - open.length, notes: notes.length, saved: saved.length },
    tasks: open
      .map((t, i) => ({ t, i }))
      .sort((a, b) => ORDER[a.t.status] - ORDER[b.t.status] || a.i - b.i)
      .slice(0, mostTasks)
      .map(({ t }) => ({
        id: t.id,
        title: t.title.slice(0, 200),
        status: t.status,
        ...(Number.isInteger(t.n) && { n: t.n }),
        ...(typeof t.priority === 'string' && { priority: t.priority }),
      })),
    notes: notes.sort((a, b) => b.updated - a.updated).slice(0, mostNotes),
    saved: saved.slice(0, mostSaved).map((b) => ({
      id: b.id,
      type: b.type,
      title: String(b.text || (b.type === 'link' ? host(b.url) : '') || 'Untitled').slice(0, 120),
      ...(b.type === 'link' && { site: host(b.url) }),
      // The file of its picture, for whoever shows it to make small.
      ...(typeof b.src === 'string' && /^Pictures\/[\w.-]+$/.test(b.src) && { picture: b.src }),
    })),
  }
}
