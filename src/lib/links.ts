import type { Editor, JSONContent } from '@tiptap/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { desktop, type LinkInfo } from './desktop'
import { readPicture } from './image'
import { why } from './agents'
import { getState, patchDoc, patchIn, update } from './store'
import { safeUrl } from './utils'

/** Links being looked up right now. */
let looking: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()
const mark = (id: string, on: boolean) => {
  const next = new Set(looking)
  if (on) next.add(id)
  else next.delete(id)
  looking = next
  listeners.forEach((l) => l())
}
export const useLooking = (id: string) =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => looking.has(id),
  )

export const pictureFrom = (bytes: Uint8Array) => readPicture(new Blob([bytes as Uint8Array<ArrayBuffer>]))

/** Gets each link's title, words and picture. Your own title is never replaced. */
export async function lookUp(ids: string[], phone = false) {
  if (!desktop) return
  const links = getState().board.flatMap((b) => (ids.includes(b.id) && b.type === 'link' && !looking.has(b.id) ? [b] : []))
  let failed = ''
  await Promise.all(
    links.map(async ({ id, url }) => {
      mark(id, true)
      try {
        const { title, said, by, picture } = await desktop!.link(url, { phone })
        const shown = picture && (await pictureFrom(picture))
        update((s) => {
          const now = s.board.find((b) => b.id === id)
          if (now?.type !== 'link' || now.url !== url) return {}
          return { board: patchIn(s.board, id, { text: now.text || title, ...(said && { said }), ...(by && { by }), ...shown }) }
        })
      } catch (e) {
        failed = why(e)
      } finally {
        mark(id, false)
      }
    }),
  )
  if (failed) toast(links.length === 1 ? 'The link is saved, without a picture' : 'Some links have no picture', { description: failed })
}

/* ---- GitHub issues into notes ---- */
export const isIssue = (text: string) => {
  const url = safeUrl(text)
  return (
    url?.hostname.replace(/^www\./, '') === 'github.com' &&
    /^\/[\w.-]+\/[\w.-]+\/(issues|pull)\/\d+\/?$/.test(url.pathname) &&
    !/\s/.test(text.trim())
  )
}

/** One line of Markdown as text, keeping bold, code and links. Nothing in it is ever read as a web page. */
function words(line: string): JSONContent[] {
  const parts: JSONContent[] = []
  const put = (text: string, mark?: { type: string; attrs?: Record<string, unknown> }) =>
    text && parts.push({ type: 'text', text, ...(mark && { marks: [mark] }) })
  let at = 0
  for (const m of line.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*|!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)|(https?:\/\/[^\s<>)]+)/g)) {
    put(line.slice(at, m.index))
    at = m.index + m[0].length
    const href = safeUrl(m[4] ?? m[5] ?? '')?.href
    if (m[1]) put(m[1], { type: 'code' })
    else if (m[2]) put(m[2], { type: 'bold' })
    else if (href) put(m[3] || href, { type: 'link', attrs: { href } })
    else put(m[0])
  }
  put(line.slice(at))
  return parts
}
const block = (type: string, line: string, attrs?: Record<string, unknown>): JSONContent => ({
  type,
  ...(attrs && { attrs }),
  ...(line.trim() && { content: words(line.trim()) }),
})

/** An issue's Markdown as blocks of a note. */
export function blocksFrom(markdown: string): JSONContent[] {
  const out: JSONContent[] = []
  const lines = markdown.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = /^\s*(```|~~~)/.exec(line)?.[1]
    if (fence) {
      // What follows the fence: the language, and maybe the file it's from and its first line.
      const info = line.trim().slice(fence.length).trim()
      const language = /^[\w+#-]{1,24}/.exec(info)?.[0]
      const filename = /\bfilename=(?:"([^"]*)"|(\S+))/.exec(info)
      const first = Number(/\bline=(\d{1,6})\b/.exec(info)?.[1])
      const attrs = {
        ...(language && { language }),
        ...(filename && { filename: filename[1] ?? filename[2] }),
        ...(first > 0 && { line: first }),
      }
      const code: string[] = []
      while (++i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i])
      out.push({
        type: 'codeBlock',
        ...(Object.keys(attrs).length && { attrs }),
        ...(code.join('\n') && { content: [{ type: 'text', text: code.join('\n') }] }),
      })
      continue
    }
    if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    const task = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
    const number = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (heading) out.push(block('heading', heading[2], { level: Math.min(3, Math.max(2, heading[1].length)) }))
    else if (task || bullet || number) {
      const list = task ? 'taskList' : number ? 'orderedList' : 'bulletList'
      const item = {
        type: task ? 'taskItem' : 'listItem',
        ...(task && { attrs: { checked: task[1] !== ' ' } }),
        content: [block('paragraph', (task?.[2] ?? bullet?.[1] ?? number?.[1])!)],
      }
      const last = out.at(-1)
      if (last?.type === list) last.content!.push(item)
      else out.push({ type: list, content: [item] })
    } else if (quote) out.push({ type: 'blockquote', content: [block('paragraph', quote[1])] })
    else out.push(block('paragraph', line))
  }
  return out
}

/** Fills a note in from a GitHub issue whose link was just pasted. In a note with writing in it already, it asks first. */
export async function fillFromIssue(editor: Editor, docId: string, address: string, empty: boolean) {
  if (!desktop) return
  const note = toast.loading('Reading the issue')
  let issue: LinkInfo['issue']
  try {
    issue = (await desktop.link(address)).issue
  } catch (e) {
    return void toast.error('The issue couldn’t be read', { id: note, description: why(e) })
  }
  if (!issue || editor.isDestroyed) return void toast.dismiss(note)
  const { title, body, labels } = issue
  const put = () => {
    if (editor.isDestroyed) return
    const blocks = [
      ...(empty ? [] : [block('heading', title, { level: 2 })]),
      ...(labels.length ? [block('paragraph', `Labels: ${labels.join(', ')}`)] : []),
      ...blocksFrom(body),
    ]
    // Below the line the link is on, wherever that is by now.
    let after = editor.state.doc.content.size
    editor.state.doc.forEach((node, pos) => {
      if (node.textContent.includes(address)) after = pos + node.nodeSize
    })
    if (blocks.length) editor.chain().insertContentAt(after, blocks).run()
    if (empty && !getState().docs[docId]?.title) patchDoc(docId, { title })
  }
  if (empty) {
    put()
    toast.success('Filled in from the issue', { id: note, description: issue.closed ? 'It’s already closed on GitHub.' : undefined })
  } else
    toast(title, {
      id: note,
      description: 'Add what this issue says to your note?',
      duration: 12_000,
      action: { label: 'Add it', onClick: put },
    })
}
