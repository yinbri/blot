import dns from 'node:dns'
import https from 'node:https'
import net from 'node:net'
import { find, start, userEnv } from './agents.mjs'

/* ---- Where we're willing to go ---- */
const closed = new net.BlockList()
for (const [ip, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  closed.addSubnet(ip, bits)
for (const [ip, bits] of [
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
])
  closed.addSubnet(ip, bits, 'ipv6')
const open6 = new net.BlockList()
open6.addSubnet('2000::', 3, 'ipv6')

/** Whether an address is out on the internet, rather than this computer or something on its network. */
export function isPublic(ip) {
  const kind = net.isIP(ip)
  if (kind === 4) return !closed.check(ip)
  return kind === 6 && open6.check(ip, 'ipv6') && !closed.check(ip, 'ipv6')
}
const unknown = (host) => new Error(`${host} couldn’t be found. Check the link, and that you’re online`)
const bare = (host) => host.replace(/^\[|\]$/g, '')
/** Every address a name leads to has to be public. */
export async function publicHost(host) {
  const name = bare(host)
  if (net.isIP(name)) return isPublic(name)
  const found = await dns.promises.lookup(name, { all: true }).catch(() => {
    throw unknown(name)
  })
  return found.length > 0 && found.every((a) => isPublic(a.address))
}
export const isLoopback = (host) => ['localhost', '127.0.0.1', '::1'].includes(bare(host))

/** Checked as the connection is made, so a name can't point somewhere else in between. */
const lookup = (host, options, done) =>
  dns.lookup(host, { ...options, all: true }, (error, list) => {
    if (error) return done(unknown(host))
    if (!list.length || !list.every((a) => isPublic(a.address))) return done(new Error('That address isn’t on the public internet'))
    options.all ? done(null, list) : done(null, list[0].address, list[0].family)
  })

/** Fetches one small thing. HTTPS only, no cookies, nothing about you, and every redirect is checked again. */
export async function get(address, { accept = '*/*', most = 2_000_000, hops = 5, wait = 12_000 } = {}) {
  const url = new URL(address)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only https links can be read')
  if (net.isIP(bare(url.hostname)) && !isPublic(bare(url.hostname))) throw new Error('That address isn’t on the public internet')
  const { status, headers, body } = await new Promise((done, fail) => {
    const req = https.get(url, { lookup, signal: AbortSignal.timeout(wait), headers: { accept, 'user-agent': 'Blot' } }, (res) => {
      const parts = []
      let size = 0
      res.on('data', (part) => {
        if ((size += part.length) > most) req.destroy(new Error('That’s too big to bring in'))
        else parts.push(part)
      })
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }))
      res.on('error', fail)
    })
    req.on('error', (error) =>
      fail(error.name === 'TimeoutError' || error.name === 'AbortError' ? new Error(`${url.hostname} took too long to answer`) : error),
    )
  })
  if (status >= 300 && status < 400 && headers.location) {
    if (!hops) throw new Error('That link goes round in circles')
    return get(new URL(headers.location, url).href, { accept, most, wait, hops: hops - 1 })
  }
  if (status !== 200)
    throw Object.assign(new Error(status === 404 ? 'Nothing is there any more' : `${url.hostname} answered with ${status}`), { status })
  return { url: url.href, type: headers['content-type'] ?? '', body }
}
const json = async (url, more) => JSON.parse((await get(url, { accept: 'application/json', ...more })).body.toString('utf8'))

/* ---- Words from elsewhere ---- */
/**
 * Words written by strangers, as plain text. Anything you couldn't see when reading the original is taken out,
 * because hidden words are how a page tries to talk to an agent behind your back.
 */
export const plain = (text, most = 20_000) =>
  (typeof text === 'string' ? text : '')
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|\udb40[\udc00-\udcff]/g,
      '',
    )
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, most)
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…' }
export const fromHtml = (html, most) =>
  plain(
    String(html ?? '')
      .replace(/<br\s*\/?>|<\/p>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi, (whole, hex, n, name) => {
        const code = hex ? parseInt(hex, 16) : n ? Number(n) : 0
        return name ? (NAMED[name.toLowerCase()] ?? whole) : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
      }),
    most,
  )
const line = (text, most = 160) => plain(text, 2000).replace(/\s+/g, ' ').slice(0, most)

/* ---- Which site it is ---- */
export function siteOf(address) {
  let url
  try {
    url = new URL(address)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol)) return null
  const host = url.hostname.replace(/^(www|m|mobile)\./, '')
  const post = /^\/(\w{1,20})\/status(?:es)?\/(\d{1,25})/.exec(url.pathname)
  if (['x.com', 'twitter.com'].includes(host) && post) return { site: 'x', user: post[1], id: post[2] }
  if (host === 'pin.it') return { site: 'pin-short', url: `https://pin.it${url.pathname}` }
  const pin = /\/pin\/(?:[^/]*--)?(\d{1,25})/.exec(url.pathname)
  if (/^(?:[a-z]{2}\.)?pinterest\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host) && pin) return { site: 'pinterest', id: pin[1] }
  const issue = /^\/([\w.-]{1,100})\/([\w.-]{1,100})\/(?:issues|pull)\/(\d{1,9})/.exec(url.pathname)
  if (host === 'github.com' && issue && ![issue[1], issue[2]].some((p) => /^\.+$/.test(p)))
    return { site: 'github', repo: `${issue[1]}/${issue[2]}`, number: Number(issue[3]) }
  const named =
    host === 'instagram.com' ? 'Instagram' : /(^|\.)tiktok\.com$/.test(host) ? 'TikTok' : ['x.com', 'twitter.com'].includes(host) ? 'X' : ''
  return { site: isLoopback(url.hostname) ? 'local' : 'page', url: url.href, ...(named && { named }) }
}

/** An issue through your own GitHub tool when it's signed in, so private ones work too. */
async function issueFrom({ repo, number }) {
  const at = await find('gh')
  if (at) {
    const { code, out } = await start(at.file, [...at.before, 'api', '--hostname', 'github.com', `repos/${repo}/issues/${number}`], {
      env: await userEnv(),
      timeout: 15_000,
      keep: 2_000_000,
    })
    if (!code)
      try {
        return JSON.parse(out)
      } catch {
        // Fall through to the public way.
      }
  }
  try {
    return await json(`https://api.github.com/repos/${repo}/issues/${number}`)
  } catch (error) {
    if (error.status === 404) throw new Error('That issue can’t be seen. If it’s private, sign in to GitHub with: gh auth login')
    if (error.status === 403 || error.status === 429)
      throw new Error('GitHub wants you to slow down. Signing in with gh auth login gives you more room')
    throw error
  }
}

/**
 * What a link is about: a title, any words worth keeping, who made it, and a picture of it.
 * Everything here is somebody else's work, so it's only ever kept as text and pictures.
 */
export async function readLink(address, { camera, fetchJson = json, fetch = get, phone = false, signedIn }) {
  let at = siteOf(address)
  if (!at) throw new Error('That isn’t a web link')
  if (at.site === 'pin-short') {
    at = siteOf((await fetch(at.url, { most: 5_000_000 })).url)
    if (at?.site !== 'pinterest') throw new Error('That Pinterest link doesn’t lead to a pin')
  }
  if (at.site === 'x') {
    // A post X won't show to strangers is opened the way you'd see it, once you've signed in to X in Blot's browser.
    const mine = signedIn ? await signedIn(address) : null
    const about = await fetchJson(
      `https://publish.x.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(`https://x.com/${at.user}/status/${at.id}`)}`,
    ).catch((error) => {
      if (!mine) throw error
      return null
    })
    if (!about) {
      const url = `https://x.com/${at.user}/status/${at.id}`
      const shot = await camera.shoot({ url, width: 1280, height: 800, session: mine, settle: 3500 })
      return {
        site: 'X',
        title: line(shot.title, 90) || 'Post on X',
        said: plain(shot.about, 600),
        by: '',
        picture: shot.picture,
        signedIn: true,
      }
    }
    const said = fromHtml(/<p[^>]*>([\s\S]*?)<\/p>/.exec(String(about.html))?.[1], 8000)
    const by = line(about.author_name)
    // The post as X shows it on other sites, with its pictures. Its words are enough without one.
    const shot = await camera
      .shoot({ url: `https://platform.twitter.com/embed/Tweet.html?id=${at.id}&dnt=true`, width: 550, height: 1000, crop: 'article' })
      .catch(() => null)
    return { site: 'X', title: line(said, 90) || `Post by ${by}`, said, by, picture: shot?.picture }
  }
  if (at.site === 'pinterest') {
    const about = await fetchJson(
      `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(`https://www.pinterest.com/pin/${at.id}/`)}`,
    )
    const small = new URL(String(about.thumbnail_url))
    if (small.hostname !== 'i.pinimg.com') throw new Error('Pinterest didn’t give a picture for that pin')
    const large = small.href.replace(/^(https:\/\/i\.pinimg\.com\/)\d+x\d*\//, '$1736x/')
    const image = { accept: 'image/*', most: 12_000_000 }
    const { body } = await fetch(large, image).catch(() => fetch(small.href, image))
    return { site: 'Pinterest', title: line(about.title), said: '', by: line(about.author_name), picture: body }
  }
  if (at.site === 'github') {
    const issue = await issueFrom(at)
    const title = line(issue.title, 250)
    return {
      site: 'GitHub',
      title,
      said: plain(issue.body),
      by: `${at.repo} #${at.number}`,
      issue: {
        title,
        body: plain(issue.body),
        closed: issue.state === 'closed',
        labels: (issue.labels ?? []).slice(0, 10).map((l) => line(l.name ?? l, 50)),
      },
    }
  }
  // A site you've signed in to in Blot's browser is opened the way you'd see it. Anything else is opened by a stranger.
  const kept = at.site === 'page' && signedIn ? await signedIn(at.url) : null
  const { picture, title, about } = await camera.shoot({
    url: at.url,
    ...(phone ? { width: 390, height: 844 } : { width: 1280, height: 800 }),
    local: at.site === 'local',
    ...(kept && { session: kept, settle: 3500 }),
  })
  return { site: at.named ?? '', title: line(title), said: plain(about, 600), by: '', picture, ...(kept && { signedIn: true }) }
}
