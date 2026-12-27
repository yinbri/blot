import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import path from 'node:path'

/**
 * The door your own Claude Code or Codex knocks on to change a project. The notes server they start
 * (mcp.mjs) never writes a file itself: it asks here, and the open app makes the change the same way
 * your own typing would, so nothing is saved over what you're writing.
 *
 * It listens on this computer only, on a port and with a key that are new every time the app starts.
 * Both are kept in your home folder, away from the project, which a sync app may be copying elsewhere.
 */
export const linkFile = () => process.env.BLOT_LINK || path.join(homedir(), '.blot', 'link.json')
const MOST = 200_000
/** Changes a minute, across everything that's connected. */
const RATE = 40
const same = (a, b) => {
  try {
    return realpathSync(a).toLowerCase() === realpathSync(b).toLowerCase()
  } catch {
    return false
  }
}

export class Outside {
  #server = null
  #key = ''
  #recent = []
  /** `project()` is the folder that's open; `change(action, args)` makes one change and says what it did; `seen(who)` is told of every visit. */
  constructor({ project, change, seen, file = linkFile() }) {
    Object.assign(this, { project, change, seen, file })
  }
  async start() {
    this.#key = randomBytes(24).toString('hex')
    const server = createServer((req, res) => void this.#answer(req, res).catch(() => res.writeHead(500).end()))
    await new Promise((ok, no) => server.once('error', no).listen(0, '127.0.0.1', ok))
    this.#server = server
    mkdirSync(path.dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify({ port: server.address().port, key: this.#key }), { mode: 0o600 })
    return server.address().port
  }
  stop() {
    this.#server?.close()
    this.#server?.closeAllConnections()
    this.#server = null
    rmSync(this.file, { force: true })
  }
  async #answer(req, res) {
    const say = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    const given = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
    const key = Buffer.from(this.#key)
    // A web page could reach this port too, but it can't know the key and it always says where it's from.
    if (req.method !== 'POST' || req.headers.origin || given.length !== key.length || !timingSafeEqual(given, key))
      return res.writeHead(404).end()
    let body = ''
    for await (const part of req) if ((body += part).length > MOST) return res.writeHead(413).end()
    let ask
    try {
      ask = JSON.parse(body)
    } catch {
      return res.writeHead(400).end()
    }
    const open = this.project()
    const who =
      String(ask.client ?? '')
        .replace(/[^\w .-]/g, '')
        .slice(0, 40) || 'An agent'
    const here = !!open && typeof ask.project === 'string' && same(ask.project, open)
    if (req.url === '/seen') {
      if (here) this.seen({ who, did: String(ask.did ?? '').slice(0, 120), at: Date.now() })
      return say(200, { ok: true })
    }
    if (req.url !== '/change') return res.writeHead(404).end()
    if (!here) return say(200, { problem: 'That project isn’t the one open in Blot. Open it there, then try again. Reading still works.' })
    const now = Date.now()
    this.#recent = this.#recent.filter((t) => now - t < 60_000)
    if (this.#recent.length >= RATE) return say(200, { problem: 'That’s a lot of changes in a minute. Wait a little, then carry on.' })
    this.#recent.push(now)
    try {
      const done = await this.change(String(ask.action ?? ''), { ...ask.args }, who)
      this.seen({ who, did: String(done).slice(0, 120), at: Date.now() })
      return say(200, { done: String(done) })
    } catch (error) {
      return say(200, { problem: String(error?.message ?? error).slice(0, 400) })
    }
  }
}
