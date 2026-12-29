import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * A project is a plain folder:
 *
 *   workspace.json                    marks the folder as a project
 *   Journal/2026-12-25.html           one file per day
 *   Pages/a-title--page-1a2b.html     and Plans/, named after their titles
 *   Drawings/page-1a2b.excalidraw     one per piece of work, and Excalidraw itself can open them
 *   Pictures/<hash>.webp              every picture once, for notes and the board
 *   board.json, tasks.json, decisions.json, chat.json, councils.json
 *
 * Notes are HTML because that keeps every block exactly, and any browser opens them.
 */
const FOLDERS = { day: 'Journal', page: 'Pages', plan: 'Plans' }
const LISTS = { tasks: 'tasks.json', decisions: 'decisions.json', messages: 'chat.json', councils: 'councils.json' }
const TYPES = { webp: 'webp', png: 'png', jpeg: 'jpg', gif: 'gif', avif: 'avif', bmp: 'bmp', 'svg+xml': 'svg' }
const MIME = Object.fromEntries(Object.entries(TYPES).map(([mime, ext]) => [ext, `image/${mime}`]))
const DATA_URL = /^data:image\/([a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i
const PICTURE = /^[\w-]+\.[a-z]{3,4}$/
const LOOKS = ['mono', 'small', 'wide']
/** Where a note's HTML file goes when the note becomes markdown. */
const BEFORE = 'Before markdown'
const ID = /^[a-z0-9-]{1,80}$/i
const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
export const isDrawing = (d) =>
  object(d) && Array.isArray(d.elements) && d.elements.every(object) && (d.files === undefined || object(d.files))
/** Board items that carry a picture: your own, or the one taken of a link. */
const pictured = (b) => ['image', 'link'].includes(b.type) && typeof b.src === 'string'
/** The page it sits in, its emoji, and whether it's a piece of work. Anything odd is left out rather than losing the note over it. */
const extras = ({ parent, icon, work, finished, status, by, ticket }) => ({
  // The page of a task: which one.
  ...(typeof ticket === 'string' && ID.test(ticket) && { ticket }),
  ...(typeof parent === 'string' && ID.test(parent) && { parent }),
  ...(typeof icon === 'string' && icon && icon.length <= 32 && { icon }),
  ...(typeof work === 'boolean' && { work }),
  ...(finished === true && { finished }),
  // On hold, or dropped. Anything else is told from `finished` alone, as it always was.
  ...((status === 'hold' || status === 'dropped') && { status }),
  // Who wrote it, when that wasn't you: the name an outside agent gave.
  ...(typeof by === 'string' && /^[\w .-]{1,40}$/.test(by) && { by }),
})

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const unescape = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

export const slug = (title) =>
  title
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '') || 'untitled'

/** Writes beside the old file, then swaps, so a crash can't leave half a note. */
function writeSafely(file, data) {
  const temp = path.join(path.dirname(file), `.${randomUUID()}.tmp`)
  writeFileSync(temp, data)
  for (let tries = 0; ; tries++) {
    try {
      return renameSync(temp, file)
    } catch (error) {
      // Windows refuses for a moment while a virus scanner or sync app has the file open.
      if (tries < 6 && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) pause(25 * 2 ** tries)
      else {
        unlinkSync(temp)
        throw error
      }
    }
  }
}

export function isDoc(d) {
  return (
    !!d &&
    typeof d === 'object' &&
    d.kind in FOLDERS &&
    typeof d.id === 'string' &&
    typeof d.title === 'string' &&
    typeof d.html === 'string' &&
    Number.isFinite(d.updated) &&
    (d.kind === 'day' ? /^\d{4}-\d{2}-\d{2}$/.test(d.id) : ID.test(d.id))
  )
}

export class Project {
  /** Where each note was last written, so a new title renames its file. */
  #where = new Map()
  /** Pictures already turned into text or files, by file name. */
  #pictures = new Map()

  constructor(dir, { trash = async (file) => unlinkSync(file), kept = () => {} } = {}) {
    this.dir = dir
    this.trash = trash
    /** Told when a deleted note couldn't be moved to the bin. */
    this.kept = kept
  }

  get exists() {
    return existsSync(path.join(this.dir, 'workspace.json'))
  }

  /** How this project's notes are kept: 'markdown', or 'html' as they always were. */
  get format() {
    try {
      return JSON.parse(readFileSync(this.#at('workspace.json'), 'utf8')).notes === 'markdown' ? 'markdown' : 'html'
    } catch {
      return 'html'
    }
  }
  set format(to) {
    mkdirSync(this.dir, { recursive: true })
    writeSafely(this.#at('workspace.json'), JSON.stringify({ workspace: 1, ...(to === 'markdown' && { notes: 'markdown' }) }, null, 2))
  }

  #at = (...parts) => path.join(this.dir, ...parts)

  #storePicture(src) {
    const [, mime, base64] = DATA_URL.exec(src) ?? []
    const ext = TYPES[mime?.toLowerCase()]
    if (!ext) return null
    const bytes = Buffer.from(base64, 'base64')
    const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 20)}.${ext}`
    if (!this.#pictures.has(name) || !existsSync(this.#at('Pictures', name))) {
      mkdirSync(this.#at('Pictures'), { recursive: true })
      if (!existsSync(this.#at('Pictures', name))) writeSafely(this.#at('Pictures', name), bytes)
      this.#pictures.set(name, src)
    }
    return name
  }

  #loadPicture(name, missing) {
    if (!PICTURE.test(name)) return null
    const known = this.#pictures.get(name)
    if (known) return known
    const mime = MIME[path.extname(name).slice(1)]
    const file = this.#at('Pictures', name)
    if (!mime || !existsSync(file)) {
      missing.add(name)
      return null
    }
    const src = `data:${mime};base64,${readFileSync(file).toString('base64')}`
    this.#pictures.set(name, src)
    return src
  }

  /** Pictures live in their own folder, and notes point at them. */
  #out = (html) =>
    html.replace(/src="(data:image\/[^"]+)"/g, (whole, src) => {
      const name = this.#storePicture(src)
      return name ? `src="../Pictures/${name}"` : whole
    })
  #in = (html, missing) =>
    html.replace(/src="\.\.\/Pictures\/([^"]+)"/g, (whole, name) => {
      const src = this.#loadPicture(name, missing)
      return src ? `src="${src}"` : whole
    })
  /** The chat keeps the note as it was before a clean up. */
  #before = (messages, change) =>
    messages.map((m) => (typeof m?.tidy?.before === 'string' ? { ...m, tidy: { ...m.tidy, before: change(m.tidy.before) } } : m))

  /** Pictures attached to a message are files too. One that has gone missing just isn't shown. */
  #attached = (messages, change) =>
    messages.map((m) =>
      Array.isArray(m?.context) && m.context.some((c) => c?.src)
        ? { ...m, context: m.context.map((c) => (typeof c?.src === 'string' ? { ...c, src: change(c.src) } : c)) }
        : m,
    )

  #writeDoc(doc) {
    const old = this.#where.get(doc.id)
    // Opening the app shouldn't leave an empty file behind for every day.
    if (!old && doc.kind === 'day' && !doc.title && !doc.html.replace(/<\/?p>/g, '')) return
    const folder = FOLDERS[doc.kind]
    mkdirSync(this.#at(folder), { recursive: true })
    // The page sends a note's markdown when this project keeps its notes that way.
    const md = typeof doc.md === 'string'
    const ext = md ? 'md' : 'html'
    const file = this.#at(folder, doc.kind === 'day' ? `${doc.id}.${ext}` : `${slug(doc.title)}--${doc.id}.${ext}`)
    const html = md ? '' : this.#out(doc.html)
    const about = {
      id: doc.id,
      kind: doc.kind,
      updated: doc.updated,
      ...Object.fromEntries(LOOKS.filter((k) => doc[k]).map((k) => [k, true])),
      ...extras(doc),
    }
    const page = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escape(doc.title)}</title>\n<meta name="workspace" content="${escape(JSON.stringify(about))}">\n</head>\n<body>\n${html}\n</body>\n</html>\n`
    // Markdown opens with a few lines about the note, which Obsidian and the like show as its properties.
    writeSafely(file, md ? `---\ntitle: ${JSON.stringify(doc.title)}\nblot: ${JSON.stringify(about)}\n---\n\n${this.#out(doc.md)}\n` : page)
    if (old && old !== file && existsSync(old)) {
      // The first time a note becomes markdown, the file it was is kept, out of the way.
      if (md && old.endsWith('.html')) {
        mkdirSync(this.#at(BEFORE, folder), { recursive: true })
        renameSync(old, this.#at(BEFORE, folder, path.basename(old)))
      } else unlinkSync(old)
    }
    this.#where.set(doc.id, file)
  }

  #readDoc(file, missing) {
    const page = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    if (file.endsWith('.md')) {
      // Another app may have added lines of its own up there, or written the title its own way.
      const top = /^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/.exec(page)
      const mine = top && /^blot: (.*)$/m.exec(top[1])
      if (!mine) {
        // Named like one of Blot's notes but without its line: say so rather than let the note vanish.
        if (/(--[\w-]+|^\d{4}-\d{2}-\d{2})\.md$/.test(path.basename(file))) throw new Error(`${path.basename(file)} is damaged`)
        return null // A markdown file of someone else's. Leave it be.
      }
      const named = /^title: (.*)$/m.exec(top[1])?.[1] ?? ''
      let title, about
      try {
        about = JSON.parse(mine[1])
      } catch {
        throw new Error(`${path.basename(file)} is damaged`)
      }
      try {
        title = JSON.parse(named)
      } catch {
        title = named.replace(/^'(.*)'$/, '$1').replace(/''/g, "'")
      }
      const { parent, icon, work, finished, status, by, ticket, ...known } = about
      const doc = { ...known, ...extras({ parent, icon, work, finished, status, by, ticket }), title: String(title), html: '' }
      if (!isDoc(doc)) throw new Error(`${path.basename(file)} is damaged`)
      return { ...doc, md: this.#in(top[2].replace(/\n$/, ''), missing) }
    }
    const about = /<meta name="workspace" content="([^"]*)">/.exec(page)
    if (!about) return null // Someone else's file. Leave it be.
    const body = /<body>\n?([\s\S]*?)\n?<\/body>/.exec(page)
    const title = /<title>([\s\S]*?)<\/title>/.exec(page)
    const { parent, icon, work, finished, status, by, ticket, ...known } = JSON.parse(unescape(about[1]))
    const doc = {
      ...known,
      ...extras({ parent, icon, work, finished, status, by, ticket }),
      title: unescape(title?.[1] ?? ''),
      html: body?.[1],
    }
    if (!isDoc(doc)) throw new Error(`${path.basename(file)} is damaged`)
    doc.html = this.#in(doc.html, missing)
    return doc
  }

  /** Everything in the folder. Throws rather than returning part of it, so nothing is saved over notes that couldn't be read. */
  read() {
    if (!this.exists) return null
    const missing = new Set()
    const docs = {}
    this.#where.clear()
    for (const folder of Object.values(FOLDERS)) {
      if (!existsSync(this.#at(folder))) continue
      for (const name of readdirSync(this.#at(folder))) {
        if (!/\.(html|md)$/.test(name) || name.startsWith('.')) continue
        const file = this.#at(folder, name)
        const doc = this.#readDoc(file, missing)
        // Two copies of one note, say from a sync app: the newer is shown and both files stay.
        if (!doc || (docs[doc.id] && docs[doc.id].updated >= doc.updated)) continue
        docs[doc.id] = doc
        this.#where.set(doc.id, file)
      }
    }
    const json = (name, empty) => {
      if (!existsSync(this.#at(name))) return empty
      try {
        return JSON.parse(readFileSync(this.#at(name), 'utf8'))
      } catch {
        throw new Error(`${name} is damaged`)
      }
    }
    const { items, folders } = json('board.json', { items: [], folders: [] })
    const board = items.map((b) => {
      if (!pictured(b) || !b.src.startsWith('Pictures/')) return b
      const src = this.#loadPicture(b.src.slice(9), missing)
      // A link is still a link without its picture.
      return { ...b, src: src ?? (b.type === 'link' ? undefined : b.src) }
    })
    const lists = Object.fromEntries(Object.entries(LISTS).map(([key, name]) => [key, json(name, [])]))
    lists.messages = this.#before(lists.messages, (html) => this.#in(html, missing))
    lists.messages = this.#attached(lists.messages, (src) =>
      src.startsWith('Pictures/') ? (this.#loadPicture(src.slice(9), missing) ?? undefined) : DATA_URL.test(src) ? src : undefined,
    )
    const drawings = {}
    for (const name of existsSync(this.#at('Drawings')) ? readdirSync(this.#at('Drawings')) : []) {
      const id = name.replace(/\.excalidraw$/, '')
      if (id === name || !ID.test(id)) continue
      const { elements, files, appState, updated } = json(path.join('Drawings', name), null) ?? {}
      const drawing = {
        elements,
        files: files ?? {},
        background: typeof appState?.viewBackgroundColor === 'string' ? appState.viewBackgroundColor : '',
        updated: Number(updated) || 0,
      }
      if (!isDrawing(drawing)) throw new Error(`${name} is damaged`)
      drawings[id] = drawing
    }
    return { content: { docs, board, folders, drawings, ...lists }, missing: missing.size }
  }

  /** Writes only what changed. Deleted notes go to the bin. */
  write({ docs = [], gone = [], board, folders, drawings = {}, ...rest }) {
    mkdirSync(this.dir, { recursive: true })
    for (const doc of docs) {
      if (!isDoc(doc)) throw new Error('That note can’t be saved')
      this.#writeDoc(doc)
    }
    if (board && folders) {
      const items = board.map((b) => {
        const name = pictured(b) && this.#storePicture(b.src)
        return name ? { ...b, src: `Pictures/${name}` } : b
      })
      writeSafely(this.#at('board.json'), JSON.stringify({ folders, items }, null, 2))
    }
    for (const [id, d] of Object.entries(drawings)) {
      if (!ID.test(id) || !isDrawing(d)) throw new Error('That drawing can’t be saved')
      mkdirSync(this.#at('Drawings'), { recursive: true })
      writeSafely(
        this.#at('Drawings', `${id}.excalidraw`),
        JSON.stringify(
          {
            type: 'excalidraw',
            version: 2,
            source: 'workspace',
            updated: d.updated,
            elements: d.elements,
            appState: { viewBackgroundColor: d.background || '#ffffff' },
            files: d.files ?? {},
          },
          null,
          2,
        ),
      )
    }
    if (rest.messages) {
      rest.messages = this.#attached(this.#before(rest.messages, this.#out), (src) => {
        const name = this.#storePicture(src)
        return name ? `Pictures/${name}` : undefined
      })
    }
    for (const [key, name] of Object.entries(LISTS)) if (rest[key]) writeSafely(this.#at(name), JSON.stringify(rest[key], null, 2))
    if (!this.exists) this.format = 'html'
    for (const id of gone) {
      const file = this.#where.get(id)
      this.#where.delete(id)
      if (file && existsSync(file)) void this.trash(file).catch(() => this.kept(file))
    }
  }
}

/** Checks a file saved from the browser version. Anything unexpected is left out. */
export function fromBrowser(text) {
  const saved = JSON.parse(text)
  if (saved?.workspace !== 1 || typeof saved.docs !== 'object') throw new Error('That isn’t a Blot copy')
  const list = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object' && typeof i.id === 'string') : [])
  return {
    docs: Object.values(saved.docs).filter(isDoc),
    board: list(saved.board)
      .filter((b) => ['note', 'link', 'image', 'sketch'].includes(b.type) && (b.type !== 'image' || DATA_URL.test(b.src)))
      .map(({ src, ...b }) => (b.type === 'link' && !DATA_URL.test(src) ? b : { ...b, ...(src && { src }) })),
    drawings: object(saved.drawings)
      ? Object.fromEntries(Object.entries(saved.drawings).filter(([id, d]) => ID.test(id) && isDrawing(d)))
      : {},
    folders: list(saved.folders),
    tasks: list(saved.tasks),
    decisions: list(saved.decisions),
    messages: list(saved.messages),
    councils: list(saved.councils),
  }
}
