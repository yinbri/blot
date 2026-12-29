import { BrowserWindow, session } from 'electron'
import { publicHost } from './links.mjs'

/**
 * A browser window of Blot's own, which you see and use yourself. It remembers where you signed in, so a link from
 * a site that wants a sign-in (X, Instagram, TikTok) can be saved the way you'd see it.
 *
 * Nobody but you types into it: Blot never asks for a password, and no agent can reach this window or its session.
 * It can only reach the public internet, can't download, and can't touch this app or this computer's network.
 */
const PARTITION = 'persist:blot-browser'
let ready = null
let win = null

const web = (address) => {
  try {
    const url = new URL(address)
    return /^https:$/.test(url.protocol) && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

/** The one session that keeps your sign-ins. Set up once, the same for the window and for pictures taken with it. */
export function signedInSession() {
  if (ready) return ready
  const own = session.fromPartition(PARTITION)
  const known = new Map()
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
    if (/^(data|blob|about):$/.test(to.protocol)) return done({ cancel: false })
    if (!/^(https|wss):$/.test(to.protocol)) return done({ cancel: true })
    if (!known.has(to.hostname)) known.set(to.hostname, publicHost(to.hostname))
    void Promise.resolve(known.get(to.hostname)).then(
      (ok) => done({ cancel: !ok }),
      () => done({ cancel: true }),
    )
  })
  return (ready = own)
}

/** Whether you've been to this site in Blot's browser, so there may be a sign-in to use. */
export async function knows(address) {
  const url = web(address)
  if (!url) return false
  const cookies = await signedInSession()
    .cookies.get({ url: url.origin })
    .catch(() => [])
  return cookies.length > 0
}

/** Opens the window, on a page if one is given. One window: asking again brings it forward. */
export async function openBrowser(address, parent) {
  const url = web(address || 'https://x.com/login') ?? web('https://x.com/login')
  if (!(await publicHost(url.hostname).catch(() => false))) throw new Error('That page can’t be reached from here')
  if (win && !win.isDestroyed()) {
    win.show()
    win.focus()
    if (address) void win.loadURL(url.href).catch(() => {})
    return
  }
  win = new BrowserWindow({
    width: 1100,
    height: 820,
    title: 'Blot’s browser',
    autoHideMenuBar: true,
    parent: parent ?? undefined,
    webPreferences: {
      session: signedInSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      navigateOnDragDrop: false,
    },
  })
  win.setMenu(null)
  const page = win.webContents
  page.setWindowOpenHandler(({ url: to }) => {
    // A sign-in that wants a window of its own gets this one.
    if (web(to)) void page.loadURL(to).catch(() => {})
    return { action: 'deny' }
  })
  page.on('will-navigate', (event, to) => !web(to) && event.preventDefault())
  // Where you are is always in the title bar, so a sign-in page can be checked before typing into it.
  const name = () => {
    let host = ''
    try {
      host = new URL(page.getURL()).host
    } catch {
      // A page that hasn't loaded has no address.
    }
    win?.setTitle(host ? `${host} — Blot’s browser` : 'Blot’s browser')
  }
  page.on('page-title-updated', (event) => (event.preventDefault(), name()))
  page.on('did-navigate', name)
  page.on('did-navigate-in-page', name)
  page.on('select-client-certificate', (event, _url, _list, done) => (event.preventDefault(), done()))
  win.on('closed', () => (win = null))
  await page.loadURL(url.href).catch(() => {})
}

/** Signs out everywhere at once: every cookie and saved page in Blot's browser goes. */
export async function forgetBrowser() {
  if (win && !win.isDestroyed()) win.destroy()
  await signedInSession().clearStorageData()
  await signedInSession().clearCache()
}

/** Whether anything is kept at all. */
export const browserUsed = async () =>
  (
    await signedInSession()
      .cookies.get({})
      .catch(() => [])
  ).length > 0
