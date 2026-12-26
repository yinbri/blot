import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { get, plain } from './links.mjs'

const HOME = 'https://api.mobbin.com'
const b64 = (bytes) => bytes.toString('base64url')
const DONE =
  '<!doctype html><meta charset="utf-8"><title>Blot</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh;margin:0"><p>You can close this and go back to Blot.</p>'

/**
 * Mobbin through its official connection for agents. You sign in on Mobbin's own page in your own browser, and
 * Mobbin hands back a key that only allows this. It's kept encrypted by your computer.
 * `keep` holds the key: { read, write }. `visit` opens a page in your browser.
 */
export class Mobbin {
  #waiting = null
  #session = null
  constructor({ keep, visit, home = HOME, fetch = globalThis.fetch }) {
    Object.assign(this, { keep, visit, home, fetch })
    this.local = home !== HOME
  }
  get connected() {
    return !!this.keep.read()?.access
  }

  async #json(url, options) {
    // Sent only to Mobbin, and to the sign-in service it names itself.
    if (!this.local && !url.startsWith('https://')) throw new Error('Mobbin gave an address that isn’t safe to use')
    const res = await this.fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), ...options })
    const text = (await res.text()).slice(0, 200_000)
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      // Told apart by the status below.
    }
    if (!res.ok || !data) throw new Error(plain(data?.error_description ?? data?.msg ?? '', 200) || `Mobbin answered with ${res.status}`)
    return data
  }

  /** Signs in on Mobbin's page. Resolves once you're back. */
  async connect() {
    this.cancel()
    const about = await this.#json(`${this.home}/.well-known/oauth-protected-resource/mcp`)
    const issuer = new URL(about.authorization_servers[0])
    const auth = await this.#json(`${issuer.origin}/.well-known/oauth-authorization-server${issuer.pathname.replace(/\/$/, '')}`)
    for (const k of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint'])
      if (new URL(auth[k]).origin !== issuer.origin) throw new Error('Mobbin’s sign-in isn’t set up the way it should be')
    const state = b64(randomBytes(24))
    const verifier = b64(randomBytes(48))
    let back
    const answer = new Promise((done, fail) => (back = { done, fail }))
    answer.catch(() => {})
    const server = createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1')
      // Only the answer to the question we asked counts.
      if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) return res.writeHead(404).end()
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(DONE)
      const code = url.searchParams.get('code')
      code ? back.done(code) : back.fail(new Error('Mobbin wasn’t connected'))
    })
    await new Promise((ok, no) => server.once('error', no).listen(0, '127.0.0.1', ok))
    const timer = setTimeout(() => back.fail(new Error('That took more than five minutes. Try again')), 300_000)
    const mine = (this.#waiting = { stop: () => back.fail(new Error('Stopped')) })
    try {
      const redirect_uri = `http://127.0.0.1:${server.address().port}/callback`
      const { client_id } = await this.#json(auth.registration_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Blot',
          redirect_uris: [redirect_uri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        }),
      })
      const page = new URL(auth.authorization_endpoint)
      const ask = {
        response_type: 'code',
        client_id,
        redirect_uri,
        state,
        code_challenge: b64(createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256',
        resource: about.resource,
        scope: (about.scopes_supported ?? []).join(' '),
      }
      for (const [k, v] of Object.entries(ask)) if (v) page.searchParams.set(k, v)
      this.visit(page.href)
      const code = await answer
      await this.#token(auth.token_endpoint, client_id, {
        grant_type: 'authorization_code',
        code,
        redirect_uri,
        code_verifier: verifier,
        resource: about.resource,
      })
    } finally {
      clearTimeout(timer)
      server.close()
      server.closeAllConnections()
      if (this.#waiting === mine) this.#waiting = null
    }
  }
  cancel() {
    this.#waiting?.stop()
    this.#waiting = null
  }
  forget() {
    this.cancel()
    this.#session = null
    this.keep.write(null)
  }

  async #token(endpoint, client, ask) {
    const got = await this.#json(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: client, ...ask }).toString(),
    })
    if (typeof got.access_token !== 'string') throw new Error('Mobbin didn’t finish signing you in')
    this.keep.write({
      endpoint,
      client,
      access: got.access_token,
      refresh: got.refresh_token ?? ask.refresh_token ?? '',
      until: Date.now() + (Number(got.expires_in) || 3600) * 1000,
    })
  }
  async #key(again = false) {
    const saved = this.keep.read()
    if (!saved?.access) throw new Error('Connect Mobbin first')
    if (!again && saved.until > Date.now() + 60_000) return saved.access
    try {
      if (!saved.refresh) throw new Error()
      await this.#token(saved.endpoint, saved.client, { grant_type: 'refresh_token', refresh_token: saved.refresh })
    } catch {
      this.forget()
      throw new Error('Mobbin has signed you out. Connect it again')
    }
    return this.keep.read().access
  }

  /** One message to Mobbin, in the shape agents' tools use. */
  async #send(method, params, { id = 1, again = false } = {}) {
    const res = await this.fetch(`${this.home}/mcp`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${await this.#key(again)}`,
        'mcp-protocol-version': '2025-06-18',
        ...(this.#session && { 'mcp-session-id': this.#session }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...(id && { id }), method, params }),
    })
    if (res.status === 401 && !again) return this.#send(method, params, { id, again: true })
    this.#session = res.headers.get('mcp-session-id') ?? this.#session
    const text = await res.text()
    if (!res.ok) throw new Error(`Mobbin answered with ${res.status}`)
    if (!id) return null
    const said = (
      /event-stream/.test(res.headers.get('content-type'))
        ? text
            .split(/\r?\n/)
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5))
        : [text]
    )
      .map((t) => {
        try {
          return JSON.parse(t)
        } catch {
          return null
        }
      })
      .find((m) => m?.id === id)
    if (!said) throw new Error('Mobbin’s answer couldn’t be read')
    if (said.error) throw new Error(plain(said.error.message, 400) || 'Mobbin couldn’t do that')
    return said.result
  }

  /** Screens that match some words, each with a small picture. */
  async search({ query, platform } = {}) {
    const words = plain(query, 500)
    if (!words) throw new Error('Say what to look for')
    this.#session = null
    await this.#send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Blot', version: '1' } })
    await this.#send('notifications/initialized', {}, { id: 0 })
    const {
      content = [],
      isError,
      structuredContent,
    } = await this.#send(
      'tools/call',
      {
        name: 'search_screens',
        arguments: {
          query: words,
          platform: platform === 'ios' ? 'ios' : 'web',
          limit: 12,
          mode: 'standard',
          output_destination: 'reference_library',
        },
      },
      { id: 2 },
    )
    const texts = content.filter((c) => c.type === 'text').map((c) => String(c.text))
    if (isError) throw new Error(plain(texts.join('\n'), 600) || 'Mobbin couldn’t search')
    const found = [structuredContent, ...texts]
      .map((t) => {
        try {
          return typeof t === 'string' ? JSON.parse(t) : t
        } catch {
          return null
        }
      })
      .find((d) => Array.isArray(d?.screens))
    const pictures = content.filter((c) => c.type === 'image' && /^image\/(webp|jpeg|png)$/.test(c.mimeType))
    const on = (address, host) => {
      try {
        const u = new URL(address)
        return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`)) ? u : null
      } catch {
        return null
      }
    }
    const screens = (found?.screens ?? []).slice(0, 12).flatMap((s, i) => {
      const page = on(s?.mobbin_url, 'mobbin.com')
      const image = on(s?.image_url, 'mobbin.com')
      const small = pictures[Number.isInteger(s?.index) ? s.index : i]
      if (!page || !image) return []
      return [
        {
          id: plain(String(s.id), 60),
          app: plain(s.app_name, 80),
          url: page.origin + page.pathname,
          image: image.href,
          small: small ? `data:${small.mimeType};base64,${String(small.data).replace(/[^A-Za-z0-9+/=]/g, '')}` : '',
        },
      ]
    })
    return { screens, notice: plain(found?.ai_usage_notice?.text, 1000) }
  }

  /** The full-size picture of a screen you picked. */
  async picture(address) {
    const url = new URL(address)
    if (url.origin !== 'https://mobbin.com' || !url.pathname.startsWith('/api/mcp/')) throw new Error('That isn’t a Mobbin picture')
    if (this.local) return Buffer.from(await (await this.fetch(this.home + url.pathname)).arrayBuffer())
    return (await get(url.href, { accept: 'image/*', most: 15_000_000 })).body
  }
}
