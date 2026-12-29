import { randomUUID } from 'node:crypto'
import { app, BrowserWindow, session } from 'electron'
import { isLoopback, isPublic, publicHost } from './links.mjs'

/**
 * Takes pictures of web pages in a window you never see. Each page gets a browser of its own that has never
 * been anywhere, isn't signed in to anything, can't reach this app, and is thrown away afterwards.
 */
export class Camera {
  #last = Promise.resolve()

  /**
   * `local` is for pages served by this computer: then only that one port can be reached, so nothing on the
   * page can call out. Any other page can reach the internet but nothing on this computer or its network.
   */
  shoot(ask) {
    // One at a time. Each is a whole browser page.
    const next = this.#last.catch(() => {}).then(() => this.#shoot(ask))
    this.#last = next
    return next
  }

  /** A window of its own that can only reach what it's allowed to. Whoever asks for it has to destroy it. */
  async #window({ url: address, width, height, local, session: kept }) {
    const url = new URL(address)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Only web pages can be photographed')
    const port = (u) => u.port || (/^(https|wss):$/.test(u.protocol) ? '443' : '80')
    const known = new Map()
    const allowed = (to) => {
      if (/^(data|blob|about):$/.test(to.protocol)) return true
      if (!/^(https?|wss?):$/.test(to.protocol)) return false
      if (local) return isLoopback(to.hostname) && port(to) === port(url)
      if (!known.has(to.hostname)) known.set(to.hostname, publicHost(to.hostname))
      return known.get(to.hostname)
    }
    if (!(await allowed(url))) throw new Error('That page can’t be reached from here')

    // A session you signed in to yourself comes with its own rules already, and is never thrown away here.
    const own = kept ?? session.fromPartition(`camera-${randomUUID()}`, { cache: false })
    let astray = false
    if (!kept) own.setPermissionRequestHandler((_contents, _permission, done) => done(false))
    if (!kept) own.setPermissionCheckHandler(() => false)
    if (!kept) own.on('will-download', (event) => event.preventDefault())
    if (!kept)
      own.webRequest.onBeforeRequest((details, done) => {
        let to
        try {
          to = new URL(details.url)
        } catch {
          return done({ cancel: true })
        }
        void Promise.resolve(allowed(to)).then(
          (ok) => done({ cancel: !ok }),
          () => done({ cancel: true }),
        )
      })
    // A name can lead somewhere else by the time it's used, so where it really went is checked too.
    if (!local && !kept)
      own.webRequest.onResponseStarted((details) => {
        if (details.ip && !isPublic(details.ip.replace(/^\[|\]$/g, ''))) astray = true
      })
    // Everything but this computer goes to a proxy that isn't there, which also stops names being looked up.
    if (local) await own.setProxy({ proxyRules: 'http://127.0.0.1:9' })

    const win = new BrowserWindow({
      show: false,
      width,
      height,
      useContentSize: true,
      skipTaskbar: true,
      focusable: false,
      webPreferences: {
        session: own,
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        disableDialogs: true,
        spellcheck: false,
        navigateOnDragDrop: false,
      },
    })
    const page = win.webContents
    page.setAudioMuted(true)
    page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    page.setWindowOpenHandler(() => ({ action: 'deny' }))
    page.on('select-client-certificate', (event, _url, _list, done) => (event.preventDefault(), done()))
    let status = 0
    page.on('did-navigate', (_event, _url, code) => (status = code))
    const ask = (code, ms = 4000) => Promise.race([page.executeJavaScriptInIsolatedWorld(999, [{ code }]), wait(ms)]).catch(() => null)
    /** Opens an address and waits until the page has settled. */
    const go = async (to, settle = 1500) => {
      status = 0
      const load = page.loadURL(to).catch((error) => {
        // Pages that send you on straight away report the first address as cut off.
        if (error.code !== 'ERR_ABORTED')
          throw new Error(
            error.code === 'ERR_BLOCKED_BY_CLIENT' ? 'That page can’t be reached from here' : `${new URL(to).host} couldn’t be opened`,
          )
      })
      // Some pages never finish loading. After a while, whatever is there will do.
      await Promise.race([load, wait(15_000)])
      await ask('document.fonts.ready.then(() => true)')
      await wait(settle)
      if (status >= 400) throw new Error(`${new URL(to).host} answered with ${status}`)
    }
    const end = () => {
      if (!win.isDestroyed()) win.destroy()
      if (!kept) void own.clearStorageData().catch(() => {})
    }
    return { win, page, url, ask, go, end, allowed, strayed: () => astray }
  }

  async #shoot({ url: address, width = 1280, height = 800, local = false, crop = '', session: kept, settle }) {
    const { page, url, ask, go, end, strayed } = await this.#window({ url: address, width, height, local, session: kept })
    try {
      await go(url.href, settle)
      const found =
        (await ask(`(() => {
        const box = ${crop ? `document.querySelector(${JSON.stringify(crop)})?.getBoundingClientRect()` : 'null'}
        const about = document.querySelector('meta[property="og:description"], meta[name="description"]')?.content
        return { title: String(document.title).slice(0, 500), about: String(about ?? '').slice(0, 1000), box: box && [box.x, box.y, box.width, box.height] }
      })()`)) ?? {}
      if (crop && !found.box) throw new Error('There’s nothing to see there')
      const [x, y, w, h] = found.box ?? [0, 0, width, height]
      const left = Math.max(0, Math.floor(x))
      const top = Math.max(0, Math.floor(y))
      const image = await page.capturePage({
        x: left,
        y: top,
        width: Math.min(width - left, Math.ceil(w)),
        height: Math.min(height - top, Math.ceil(h)),
      })
      if (strayed()) throw new Error('That page can’t be reached from here')
      if (image.isEmpty()) throw new Error('The picture came out empty')
      return { picture: image.toJPEG(88), title: found.title ?? '', about: found.about ?? '' }
    } finally {
      end()
    }
  }

  /**
   * A page that stays open, for an agent trying out its own work: it can be looked at, clicked and typed into
   * like a person would, with the mouse and keys. Only ever a page served by this computer, on the one port.
   * These don't wait in the line for pictures, so one session's page never holds up another's.
   */
  async open({ url: address, width = 1280, height = 800 }) {
    const { win, page, url, ask, go, end, allowed } = await this.#window({ url: address, width, height, local: true })
    const errors = []
    page.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 3) errors.push(String(event.message).slice(0, 300))
      if (errors.length > 30) errors.shift()
    })
    page.on('render-process-gone', () => errors.push('The page crashed.'))
    let size = { width, height }
    let mouse = { x: 0, y: 0 }
    const inside = ({ x, y }) => ({
      x: Math.max(0, Math.min(size.width - 1, Math.round(Number(x)) || 0)),
      y: Math.max(0, Math.min(size.height - 1, Math.round(Number(y)) || 0)),
    })
    const send = (event) => page.sendInputEvent(event)
    try {
      await go(url.href)
    } catch (error) {
      end()
      throw error
    }
    return {
      closed: () => win.isDestroyed(),
      close: end,
      async shot() {
        const image = await page.capturePage()
        if (image.isEmpty()) throw new Error('The picture came out empty')
        return image.toJPEG(82)
      },
      /** Another page on the same port. */
      async go(to) {
        if (!(await allowed(new URL(to)))) throw new Error('Only pages on your own port can be opened')
        await go(new URL(to).href, 800)
      },
      async resize(w, h) {
        size = { width: w, height: h }
        win.setContentSize(w, h)
        await wait(400)
      },
      async click(at) {
        mouse = inside(at)
        page.focus()
        send({ type: 'mouseMove', ...mouse })
        send({ type: 'mouseDown', ...mouse, button: 'left', clickCount: 1 })
        send({ type: 'mouseUp', ...mouse, button: 'left', clickCount: 1 })
        await wait(500)
      },
      async type(text) {
        page.focus()
        await page.insertText(String(text))
        await wait(300)
      },
      async key(name) {
        const keyCode = KEYS[String(name).toLowerCase()]
        if (!keyCode) throw new Error(`Keys are: ${Object.keys(KEYS).join(', ')}`)
        page.focus()
        send({ type: 'keyDown', keyCode })
        // Enter only sends a form once it also arrives as a character.
        if (keyCode === 'Enter') send({ type: 'char', keyCode })
        send({ type: 'keyUp', keyCode })
        await wait(500)
      },
      async scroll(dy) {
        send({ type: 'mouseWheel', ...mouse, deltaX: 0, deltaY: -Math.max(-4000, Math.min(4000, Math.round(Number(dy)) || 0)) })
        await wait(400)
      },
      /** Where something with these words is, so it can be clicked the way a person finds it. */
      find: (words) => ask(`(${FIND})(${JSON.stringify(String(words))})`),
      async read() {
        const got = (await ask(`(${READ})()`)) ?? {}
        return { title: got.title ?? '', url: page.getURL(), text: got.text ?? '', controls: got.controls ?? [], errors: errors.splice(0) }
      },
    }
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const KEYS = {
  enter: 'Enter',
  tab: 'Tab',
  escape: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
  space: 'Space',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
}
/** These two only read the page. Nothing on it is changed from here: that's done with the mouse and keys. */
const FIND = `(words) => {
  const want = words.trim().toLowerCase()
  if (!want) return null
  const shown = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const said = (e) => [e.innerText, e.getAttribute('aria-label'), e.getAttribute('placeholder'), e.getAttribute('title'), e.value, e.getAttribute('alt')].filter((t) => typeof t === 'string').map((t) => t.trim().toLowerCase())
  const best = (list) => {
    let found = null
    for (const e of list) {
      if (!shown(e)) continue
      const s = said(e)
      const n = s.includes(want) ? 2 : s.some((t) => t.includes(want)) ? 1 : 0
      if (!n) continue
      const r = e.getBoundingClientRect()
      const area = r.width * r.height
      if (!found || n > found.n || (n === found.n && area < found.area)) found = { e, n, area }
    }
    return found
  }
  // Things made to be pressed or typed in come first, then whatever else says it.
  const hit = best(document.querySelectorAll('button, a, input, textarea, select, summary, label, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=switch]')) ?? best(document.querySelectorAll('body *'))
  if (!hit) return null
  hit.e.scrollIntoView({ block: 'center', inline: 'center' })
  const r = hit.e.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, tag: hit.e.tagName.toLowerCase() }
}`
const READ = `() => {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight }
  const name = (e) => String(e.innerText || e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.value || e.getAttribute('title') || '').trim().replace(/\\s+/g, ' ').slice(0, 60)
  const controls = [...document.querySelectorAll('button, a[href], input, textarea, select, [role=button], [role=tab], [role=menuitem]')].filter(shown).slice(0, 60).map((e) => {
    const r = e.getBoundingClientRect()
    return { kind: e.tagName.toLowerCase() + (e.type && e.tagName === 'INPUT' ? ':' + e.type : ''), name: name(e), x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  })
  return { title: String(document.title).slice(0, 300), text: String(document.body?.innerText ?? '').replace(/\\n{3,}/g, '\\n\\n').slice(0, 6000), controls }
}`
app.on('login', (event) => event.preventDefault())
