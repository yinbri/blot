/**
 * A note's words as markdown, and back. The editor works in HTML, so this is only how a note is kept on disk.
 *
 * Nothing may be lost. Each block is turned into markdown only if turning it back gives exactly the block that
 * went in; any other block (a table, a callout, coloured words, a plan step) stays as the HTML it is, on a line
 * of its own, which markdown allows. If even that doesn't come back the same, the whole note is kept as HTML.
 */
const WHOLE = '<!--blot:html-->'
const VOID = new Set(['br', 'hr', 'img', 'input', 'col', 'wbr'])
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g
const LINK = /^ target="_blank" rel="noopener noreferrer nofollow" href="([^"]*)"$/

const unesc = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escMd = (s: string) => s.replace(/[\\*_`~[\]<]/g, '\\$&')

/** Where the element that opens at `from` ends, counting the same tag opening inside it. */
function endOf(html: string, from: number): number {
  TAG.lastIndex = from
  const first = TAG.exec(html)
  if (!first || first.index !== from || first[1]) return -1
  if (VOID.has(first[2].toLowerCase())) return TAG.lastIndex
  let depth = 1
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    if (VOID.has(m[2].toLowerCase())) continue
    depth += m[1] ? -1 : 1
    if (!depth) return TAG.lastIndex
  }
  return -1
}

/** The elements at the top of a note, one after another. Null if there's anything else there. */
function blocksOf(html: string): string[] | null {
  const out: string[] = []
  for (let at = 0; at < html.length;) {
    if (html[at] !== '<') return null
    const end = endOf(html, at)
    if (end < 0) return null
    out.push(html.slice(at, end))
    at = end
  }
  return out
}

/* ---- Into markdown ---- */

function inlineToMd(html: string): string | null {
  let out = ''
  for (let at = 0; at < html.length;) {
    if (html[at] !== '<') {
      const next = html.indexOf('<', at)
      const text = html.slice(at, next < 0 ? html.length : next)
      if (text.includes('\n')) return null
      out += escMd(unesc(text))
      at += text.length
      continue
    }
    const end = endOf(html, at)
    if (end < 0) return null
    const whole = html.slice(at, end)
    const [, name, attrs, inner] = /^<([a-zA-Z][\w-]*)((?:"[^"]*"|[^>"])*)>([\s\S]*?)(?:<\/[\w-]+>)?$/.exec(whole) ?? []
    const mark = attrs === '' && { strong: '**', em: '*', s: '~~' }[name]
    if (mark) {
      const md = inlineToMd(inner)
      if (md === null) return null
      out += mark + md + mark
    } else if (name === 'code' && attrs === '' && !/[<`\n]/.test(inner) && inner) out += '`' + unesc(inner) + '`'
    else if (name === 'a' && LINK.test(attrs) && !/[\s()\\]/.test(unesc(LINK.exec(attrs)![1]))) {
      const md = inlineToMd(inner)
      if (md === null) return null
      out += `[${md}](${unesc(LINK.exec(attrs)![1])})`
    } else if (whole.includes('\n')) return null
    // Anything else, such as a highlight or a colour, stays as it is.
    else out += whole
    at = end
  }
  return out
}

const ITEM = '<li><p>'
const TASK =
  /^<li data-checked="(true|false)" data-type="taskItem"><label><input type="checkbox"(?: checked="checked")?><span><\/span><\/label><div><p>/
/** A list as lines, each level four spaces further in. */
function listToMd(html: string, depth = 0): string[] | null {
  const kind = html.startsWith('<ul data-type="taskList">') ? 'task' : html.startsWith('<ul>') ? 'ul' : html.startsWith('<ol>') ? 'ol' : ''
  if (!kind) return null
  const close = kind === 'ol' ? '</ol>' : '</ul>'
  let at = html.indexOf('>') + 1
  const lines: string[] = []
  for (let n = 1; !html.startsWith(close, at); n++) {
    const task = kind === 'task' ? TASK.exec(html.slice(at)) : null
    if (kind === 'task' ? !task : !html.startsWith(ITEM, at)) return null
    at += task ? task[0].length : ITEM.length
    const end = html.indexOf('</p>', at)
    if (end < 0) return null
    const text = inlineToMd(html.slice(at, end))
    if (text === null || text === '') return null
    lines.push(`${'    '.repeat(depth)}${kind === 'ol' ? `${n}. ` : task ? `- [${task[1] === 'true' ? 'x' : ' '}] ` : '- '}${text}`)
    at = end + 4
    if (html.startsWith('<ul', at) || html.startsWith('<ol', at)) {
      const inner = endOf(html, at)
      const more = inner < 0 ? null : listToMd(html.slice(at, inner), depth + 1)
      if (!more) return null
      lines.push(...more)
      at = inner
    }
    const tail = task ? '</div></li>' : '</li>'
    if (!html.startsWith(tail, at)) return null
    at += tail.length
  }
  return at + close.length === html.length && lines.length ? lines : null
}

/** A line of a paragraph that would read as something else gets a backslash in front. */
const guard = (line: string) => (/^(#{1,6} |> ?|[-+] |\d+\. |```|---$|\s)/.test(line) ? `\\${line}` : line)

function blockToMd(block: string): string | null {
  const head = /^<h([1-4])>([\s\S]*)<\/h\1>$/.exec(block)
  if (head) {
    const text = inlineToMd(head[2])
    return text ? `${'#'.repeat(Number(head[1]))} ${text}` : null
  }
  if (block === '<hr>') return '---'
  const para = /^<p>([\s\S]+)<\/p>$/.exec(block)
  if (para) {
    const text = inlineToMd(para[1])
    return text === null || text.startsWith('<') ? null : guard(text)
  }
  const code = /^<pre><code(?: class="language-([\w+#.-]+)")?>([\s\S]*)<\/code><\/pre>$/.exec(block)
  if (code) return /<|```/.test(code[2]) ? null : `\`\`\`${code[1] ?? ''}\n${unesc(code[2])}\n\`\`\``
  if (block.startsWith('<blockquote>')) {
    const inside = blocksOf(block.slice(12, -13))
    if (!inside?.length) return null
    const lines: string[] = []
    for (const p of inside) {
      const text = /^<p>([\s\S]+)<\/p>$/.exec(p)
      const md = text && inlineToMd(text[1])
      if (!md) return null
      if (lines.length) lines.push('>')
      lines.push(`> ${md}`)
    }
    return lines.join('\n')
  }
  if (block.startsWith('<ul') || block.startsWith('<ol')) return listToMd(block)?.join('\n') ?? null
  return null
}

export function toMarkdown(html: string): string {
  if (!html) return ''
  const blocks = blocksOf(html)
  const md = blocks
    ?.map((block) => {
      const made = blockToMd(block)
      if (made !== null && fromMarkdown(made) === block) return made
      // Kept as HTML, on one line so it stays one block.
      return block.replace(/\n/g, '&#10;')
    })
    .join('\n\n')
  return md !== undefined && fromMarkdown(md) === html ? md : `${WHOLE}\n${html}`
}

/* ---- Back into HTML ---- */

function inlineToHtml(md: string): string {
  let out = ''
  const open: string[] = []
  const flip = (tag: string) => {
    if (open[open.length - 1] === tag) out += `</${open.pop()}>`
    else (open.push(tag), (out += `<${tag}>`))
  }
  for (let at = 0; at < md.length;) {
    const c = md[at]
    if (c === '\\' && at + 1 < md.length) ((out += esc(md[at + 1])), (at += 2))
    else if (c === '<') {
      const end = endOf(md, at)
      // Not an element after all: just a sign.
      if (end < 0) ((out += '&lt;'), at++)
      else ((out += md.slice(at, end)), (at = end))
    } else if (md.startsWith('**', at)) (flip('strong'), (at += 2))
    else if (md.startsWith('~~', at)) (flip('s'), (at += 2))
    else if (c === '*') (flip('em'), at++)
    else if (c === '`') {
      const end = md.indexOf('`', at + 1)
      if (end < 0) ((out += '`'), at++)
      else ((out += `<code>${esc(md.slice(at + 1, end))}</code>`), (at = end + 1))
    } else if (c === '[') {
      // The words of a link run to the first ] that isn't escaped or inside another pair.
      let end = at + 1
      for (let depth = 1; end < md.length; end++) {
        if (md[end] === '\\') end++
        else if (md[end] === '[') depth++
        else if (md[end] === ']' && !--depth) break
      }
      const url = /^\]\(([^\s()\\]+)\)/.exec(md.slice(end))
      if (!url) {
        out += '['
        at++
        continue
      }
      out += `<a target="_blank" rel="noopener noreferrer nofollow" href="${esc(url[1]).replace(/"/g, '&quot;')}">${inlineToHtml(md.slice(at + 1, end))}</a>`
      at = end + url[0].length
    } else ((out += esc(c)), at++)
  }
  return (
    out +
    open
      .reverse()
      .map((t) => `</${t}>`)
      .join('')
  )
}

const LIST = /^((?: {4})*)(- \[([ x])\] |- |\d+\. )(.*)$/
function listToHtml(lines: string[]): string {
  let at = 0
  const level = (depth: number): string => {
    const first = LIST.exec(lines[at])!
    const kind = first[3] ? 'task' : first[2] === '- ' ? 'ul' : 'ol'
    let out = kind === 'task' ? '<ul data-type="taskList">' : `<${kind}>`
    while (at < lines.length) {
      const m = LIST.exec(lines[at])!
      if (m[1].length / 4 !== depth) break
      at++
      const deeper = at < lines.length && LIST.exec(lines[at])![1].length / 4 > depth ? level(depth + 1) : ''
      const text = `<p>${inlineToHtml(m[4])}</p>${deeper}`
      out +=
        kind === 'task'
          ? `<li data-checked="${m[3] === 'x'}" data-type="taskItem"><label><input type="checkbox"${m[3] === 'x' ? ' checked="checked"' : ''}><span></span></label><div>${text}</div></li>`
          : `<li>${text}</li>`
    }
    return out + (kind === 'ol' ? '</ol>' : '</ul>')
  }
  let html = ''
  while (at < lines.length) html += level(LIST.exec(lines[at])![1].length / 4)
  return html
}

export function fromMarkdown(md: string): string {
  if (md.startsWith(WHOLE)) return md.slice(WHOLE.length + 1)
  const lines = md.split('\n')
  let html = ''
  for (let at = 0; at < lines.length;) {
    const line = lines[at]
    if (!line) at++
    else if (line.startsWith('```')) {
      let end = at + 1
      while (end < lines.length && lines[end] !== '```') end++
      const lang = line.slice(3)
      html += `<pre><code${lang ? ` class="language-${lang}"` : ''}>${esc(lines.slice(at + 1, end).join('\n'))}</code></pre>`
      at = end + 1
    } else if (line.startsWith('<')) ((html += line.replace(/&#10;/g, '\n')), at++)
    else if (/^#{1,4} /.test(line)) {
      const n = line.indexOf(' ')
      html += `<h${n}>${inlineToHtml(line.slice(n + 1))}</h${n}>`
      at++
    } else if (line === '---') ((html += '<hr>'), at++)
    else if (line.startsWith('>')) {
      html += '<blockquote>'
      for (; at < lines.length && lines[at].startsWith('>'); at++)
        if (lines[at] !== '>') html += `<p>${inlineToHtml(lines[at].slice(2))}</p>`
      html += '</blockquote>'
    } else if (LIST.test(line)) {
      let end = at
      while (end < lines.length && LIST.test(lines[end])) end++
      html += listToHtml(lines.slice(at, end))
      at = end
    } else ((html += `<p>${inlineToHtml(line)}</p>`), at++)
  }
  return html
}

/** Whether a note went into markdown as markdown, or had to stay HTML. For telling the person how a change went. */
export const keptWhole = (md: string) => md.startsWith(WHOLE)
