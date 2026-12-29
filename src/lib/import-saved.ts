/**
 * Reads the file Instagram or TikTok gives you when you ask for a copy of your own data, and finds the posts you
 * saved. Only links, captions and dates are taken: nothing is fetched here, and nobody's account is touched.
 *
 * The shapes below come from open-source readers of these files and from Meta's and TikTok's own descriptions,
 * not from a real export, so links are found by what they look like rather than by trusting one field name.
 * Instagram has an older shape ({ saved_saved_media: [...] }) and a newer one (a list with label_values); TikTok
 * keeps favourites under "Favorite Videos" at the top or inside "Likes and Favorites" / "Activity".
 */
export type SavedPost = { url: string; title: string; by?: string; saved?: number }
export type SavedFile = { from: 'Instagram' | 'TikTok'; posts: SavedPost[] }

const INSTAGRAM = /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels|tv)\/[\w-]{1,40}\/?(?:\?[^\s"'<>]*)?$/
const TIKTOK = /^https:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktokv?\.com\/[^\s"'<>]{1,300}$/
const clean = (text: unknown, most = 200) =>
  typeof text === 'string'
    ? fixed(text)
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, most)
    : ''
/** Instagram writes accented letters and emoji as if each byte were a letter. This puts them back when that's what happened. */
function fixed(text: string) {
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(text) || /[^\u0000-\u00ff]/.test(text)) return text
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(text, (c) => c.charCodeAt(0)))
  } catch {
    return text
  }
}
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
/** Every string inside something, however deep, with the name it was under. */
function* strings(x: unknown, key = '', depth = 0): Generator<[string, string]> {
  if (depth > 8) return
  if (typeof x === 'string') yield [key, x]
  else if (Array.isArray(x)) for (const v of x.slice(0, 200)) yield* strings(v, key, depth + 1)
  else if (object(x)) for (const [k, v] of Object.entries(x)) yield* strings(v, k, depth + 1)
}
const seconds = (x: unknown) => (typeof x === 'number' && x > 1e9 && x < 1e11 ? Math.round(x * 1000) : undefined)
function firstNumber(x: unknown, name: string, depth = 0): number | undefined {
  if (depth > 6 || !x || typeof x !== 'object') return undefined
  for (const [k, v] of Object.entries(x)) {
    const got = k === name ? seconds(v) : firstNumber(v, name, depth + 1)
    if (got) return got
  }
  return undefined
}
/** A label_values list: the value under a label, looking inside nested ones too. */
function labelled(x: unknown, want: string, depth = 0): string {
  if (depth > 5) return ''
  if (Array.isArray(x)) {
    for (const v of x) {
      const got = labelled(v, want, depth + 1)
      if (got) return got
    }
  } else if (object(x)) {
    if (x.label === want && typeof x.value === 'string') return x.value
    for (const k of ['label_values', 'dict', 'vec', 'value']) {
      const got = labelled(x[k], want, depth + 1)
      if (got) return got
    }
  }
  return ''
}

function instagram(entries: unknown[]): SavedPost[] {
  return entries.flatMap((entry) => {
    let url = ''
    for (const [, text] of strings(entry)) if (INSTAGRAM.test(text.trim())) url ||= text.trim()
    if (!url) return []
    const by = clean(
      object(entry) && typeof entry.title === 'string' ? entry.title : labelled(entry, 'Username') || labelled(entry, 'Owner'),
      60,
    )
    const caption = clean(labelled(entry, 'Caption'), 160)
    return [{ url, title: caption || (by ? `Post by ${by}` : 'Instagram post'), ...(by && { by }), saved: firstNumber(entry, 'timestamp') }]
  })
}

const field = (x: Record<string, unknown>, ...names: string[]) => {
  const key = Object.keys(x).find((k) => names.includes(k.toLowerCase()))
  return key && typeof x[key] === 'string' ? (x[key] as string).trim() : ''
}
/** TikTok's dates carry no time zone. They are read as written, which may be some hours off. */
const tiktokDate = (text: string) => {
  const at = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(text)
  return at ? new Date(+at[1], +at[2] - 1, +at[3], +at[4], +at[5], +at[6]).getTime() : undefined
}
const tiktokPost = (link: string, date: string): SavedPost[] =>
  TIKTOK.test(link) ? [{ url: link, title: 'TikTok video', saved: tiktokDate(date) }] : []
function tiktok(data: Record<string, unknown>): SavedPost[] | null {
  const homes = [
    data,
    data['Likes and Favorites'],
    data['Activity'],
    data['Your Activity'],
    object(data['Activity']) ? data['Activity']['Likes and Favorites'] : null,
  ]
  for (const home of homes) {
    const list = object(home) && object(home['Favorite Videos']) ? home['Favorite Videos']['FavoriteVideoList'] : null
    if (Array.isArray(list)) return list.flatMap((v) => (object(v) ? tiktokPost(field(v, 'link', 'videolink'), field(v, 'date')) : []))
  }
  return null
}

const unique = (posts: SavedPost[]) => [...new Map(posts.map((p) => [p.url.replace(/[/?#]+$/, ''), p])).values()]

/** What a file holds, or a plain reason it couldn't be used. */
export function readSaved(text: string, name = ''): SavedFile {
  const trimmed = text.trim()
  if (/^[[{]/.test(trimmed)) {
    let data: unknown
    try {
      data = JSON.parse(trimmed)
    } catch {
      throw new Error('That file is cut short or damaged. Download it again.')
    }
    if (Array.isArray(data)) {
      const posts = unique(instagram(data))
      if (posts.length) return { from: 'Instagram', posts }
    } else if (object(data)) {
      const found = tiktok(data)
      if (found) return { from: 'TikTok', posts: unique(found) }
      const lists = ['saved_saved_media', 'saved_saved_collections'].flatMap((k) => (Array.isArray(data[k]) ? (data[k] as unknown[]) : []))
      if (lists.length) return { from: 'Instagram', posts: unique(instagram(lists)) }
    }
    throw new Error(
      'No saved posts were found in that file. From Instagram choose saved_posts.json; from TikTok choose user_data_tiktok.json.',
    )
  }
  // Instagram's export as web pages: the links are all that's read.
  if (/<html|<a\s/i.test(trimmed)) {
    const links = [...trimmed.matchAll(/href="(https:\/\/(?:www\.)?instagram\.com\/[^"]{1,200})"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
    const posts = unique(links.filter((l) => INSTAGRAM.test(l)).map((url) => ({ url, title: 'Instagram post' })))
    if (posts.length) return { from: 'Instagram', posts }
    throw new Error('No saved posts were found on that page. Choose saved_posts.html from the saved folder.')
  }
  // TikTok's export as text: "Date:" and "Link:" lines. Seen described in one place only, so it's a best guess.
  if (/^(Date|Link):/im.test(trimmed) && (/favorite/i.test(name) || !/like/i.test(name))) {
    const posts: SavedPost[] = []
    let date = ''
    for (const line of trimmed.split(/\r?\n/)) {
      const [, key, value] = /^(Date|Link):\s*(.+)$/i.exec(line.trim()) ?? []
      if (key?.toLowerCase() === 'date') date = value
      else if (key) posts.push(...tiktokPost(value.trim(), date))
    }
    if (posts.length) return { from: 'TikTok', posts: unique(posts) }
  }
  throw new Error('That doesn’t look like a file from Instagram or TikTok.')
}
