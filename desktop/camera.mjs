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

  async #shoot({ url: address, width = 1280, height = 800, local = false, crop = '' }) {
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

    const own = session.fromPartition(`camera-${randomUUID()}`, { cache: false })
    let astray = false
    own.setPermissionRequestHandler((_contents, _permission, done) => done(false))
    own.setPermissionCheckHandler(() => false)
    own.on('will-download', (event) => event.preventDefault())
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
    if (!local)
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
    try {
      page.setAudioMuted(true)
      page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
      page.setWindowOpenHandler(() => ({ action: 'deny' }))
      page.on('select-client-certificate', (event, _url, _list, done) => (event.preventDefault(), done()))
      let status = 0
      page.on('did-navigate', (_event, _url, code) => (status = code))
      const load = page.loadURL(url.href).catch((error) => {
        // Pages that send you on straight away report the first address as cut off.
        if (error.code !== 'ERR_ABORTED')
          throw new Error(
            error.code === 'ERR_BLOCKED_BY_CLIENT' ? 'That page can’t be reached from here' : `${url.host} couldn’t be opened`,
          )
      })
      const wait = (ms) => new Promise((done) => setTimeout(done, ms))
      // Some pages never finish loading. After a while, whatever is there will do.
      await Promise.race([load, wait(15_000)])
      const ask = (code) => Promise.race([page.executeJavaScriptInIsolatedWorld(999, [{ code }]), wait(4000)]).catch(() => null)
      await ask('document.fonts.ready.then(() => true)')
      await wait(1500)
      if (status >= 400) throw new Error(`${url.host} answered with ${status}`)
      const found =
        (await ask(`(() => {
        const box = ${crop ? `document.querySelector(${JSON.stringify(crop)})?.getBoundingClientRect()` : 'null'}
        const about = document.querySelector('meta[name="description"], meta[property="og:description"]')?.content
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
      if (astray) throw new Error('That page can’t be reached from here')
      if (image.isEmpty()) throw new Error('The picture came out empty')
      return { picture: image.toJPEG(88), title: found.title ?? '', about: found.about ?? '' }
    } finally {
      win.destroy()
      void own.clearStorageData().catch(() => {})
    }
  }
}
app.on('login', (event) => event.preventDefault())
