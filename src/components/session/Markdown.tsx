import { Check, Copy } from 'lucide-react'
import { Fragment, memo, useState, type ReactNode } from 'react'

/*
 * What an agent wrote, drawn the way a chat draws it: paragraphs, lists, headings, quotes, code set apart with a copy
 * button, and `code`, **bold**, *italic* and links inside a line. Only what agents actually write; anything else stays as typed.
 */

type Block =
  | { kind: 'p'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'h'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: { text: string; inner: Block[] }[] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'rule' }

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

function blocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    const fence = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) body.push(lines[i++])
      i++
      out.push({ kind: 'code', lang: fence[2], text: body.join('\n') })
      continue
    }
    const head = /^(#{1,6})\s+(.*)$/.exec(line)
    if (head) {
      out.push({ kind: 'h', level: head[1].length, text: head[2].replace(/\s+#+\s*$/, '') })
      i++
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ kind: 'rule' })
      i++
      continue
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''))
      out.push({ kind: 'quote', text: body.join('\n') })
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      const indent = item[1].length
      const ordered = /\d/.test(item[2])
      const items: { text: string; inner: Block[] }[] = []
      while (i < lines.length) {
        const next = ITEM.exec(lines[i])
        if (!next || next[1].length !== indent || /\d/.test(next[2]) !== ordered) break
        const text = [next[3]]
        const deeper: string[] = []
        i++
        // What's indented under an item belongs to it: a wrapped line, a list of its own, or code set apart.
        while (i < lines.length) {
          const l = lines[i]
          if (!l.trim()) {
            const next = lines.slice(i + 1).find((x) => x.trim())
            if (next === undefined || next.search(/\S/) <= indent) break
            deeper.push('')
          } else if (l.search(/\S/) <= indent) break
          else if (deeper.length || ITEM.test(l) || /^\s*(```|~~~)/.test(l)) deeper.push(l)
          else text.push(l.trim())
          i++
        }
        // Read on its own, without the indent that put it under the item.
        const least = Math.min(...deeper.filter((l) => l.trim()).map((l) => l.search(/\S/)))
        items.push({ text: text.join(' '), inner: deeper.length ? blocks(deeper.map((l) => l.slice(least)).join('\n')) : [] })
        if (i < lines.length && !lines[i].trim() && ITEM.exec(lines[i + 1] ?? '')?.[1].length === indent) i++
      }
      out.push({ kind: 'list', ordered, start: ordered ? parseInt(item[2]) || 1 : 1, items })
      continue
    }
    // Whatever it is, this line is taken, so nothing can leave the loop standing still.
    const body = [lines[i++]]
    while (i < lines.length && lines[i].trim() && !/^\s*(```|~~~|#{1,6}\s|>)/.test(lines[i]) && !ITEM.test(lines[i])) body.push(lines[i++])
    out.push({ kind: 'p', text: body.join('\n') })
  }
  return out
}

// A lone * only counts when it hugs a word, so `src/*.ts and desktop/*.mjs` stays as typed.
const INLINE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|(?<![\w*/\\])\*(?=[^\s*])[^*\n]*[^\s*]\*(?![\w*])|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/

/** A line's own marks: `code`, **bold**, *italic*, and links, which open outside the app. */
export function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.length > 2 && part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    if (part.length > 4 && part.startsWith('**')) return <strong key={i}>{inline(part.slice(2, -2))}</strong>
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={i}>{inline(part.slice(1, -1))}</em>
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part)
    if (link || /^https?:\/\//.test(part))
      return (
        <a key={i} href={link?.[2] ?? part} target="_blank" rel="noreferrer">
          {link?.[1] ?? part}
        </a>
      )
    return <Fragment key={i}>{part}</Fragment>
  })
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="md-code">
      <button onClick={copy} aria-label={copied ? 'Copied' : 'Copy the code'} title={copied ? 'Copied' : 'Copy'}>
        {copied ? <Check /> : <Copy />}
      </button>
      <pre data-lang={lang || undefined}>
        <code>{text}</code>
      </pre>
    </div>
  )
}

const draw = (list: Block[]): ReactNode[] =>
  list.map((b, i) => {
    if (b.kind === 'p') return <p key={i}>{inline(b.text)}</p>
    if (b.kind === 'quote') return <blockquote key={i}>{draw(blocks(b.text))}</blockquote>
    if (b.kind === 'rule') return <hr key={i} />
    if (b.kind === 'code') return <CodeBlock key={i} lang={b.lang} text={b.text} />
    if (b.kind === 'h') {
      const H = `h${Math.min(b.level + 1, 4)}` as 'h2' | 'h3' | 'h4'
      return <H key={i}>{inline(b.text)}</H>
    }
    const items = b.items.map((it, n) => (
      <li key={n}>
        {inline(it.text)}
        {draw(it.inner)}
      </li>
    ))
    return b.ordered ? (
      <ol key={i} start={b.start}>
        {items}
      </ol>
    ) : (
      <ul key={i}>{items}</ul>
    )
  })

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return <div className="md">{draw(blocks(text))}</div>
})
