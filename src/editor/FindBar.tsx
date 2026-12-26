import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

const BLOCKS = 'p, h1, h2, h3, pre, summary, td, th, small, button, strong, li'
/** Every place the words appear, even where part of them is bold or coloured. */
function search(root: Element, words: string): Range[] {
  const want = words.toLowerCase()
  if (!want.trim()) return []
  const runs = new Map<Element, Text[]>()
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const text = walk.currentNode as Text
    const block = text.parentElement?.closest(BLOCKS)
    if (block && text.data) runs.set(block, [...(runs.get(block) ?? []), text])
  }
  const found: Range[] = []
  for (const texts of runs.values()) {
    const all = texts
      .map((t) => t.data)
      .join('')
      .toLowerCase()
    const spot = (n: number, end: boolean): [Text, number] => {
      for (const t of texts) {
        if (end ? n <= t.length : n < t.length) return [t, n]
        n -= t.length
      }
      return [texts.at(-1)!, texts.at(-1)!.length]
    }
    for (let i = all.indexOf(want); i >= 0 && found.length < 1000; i = all.indexOf(want, i + want.length)) {
      const range = document.createRange()
      range.setStart(...spot(i, false))
      range.setEnd(...spot(i + want.length, true))
      if (range.getClientRects().length) found.push(range)
    }
  }
  return found
}

/** Find in the page. Matches are painted by the browser, so the note itself is never touched. */
export function FindBar({ onClose }: { onClose: () => void }) {
  const [words, setWords] = useState('')
  const [at, setAt] = useState(0)
  const [found, setFound] = useState<Range[]>([])
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    const pane = document.querySelector('.pane:first-child')
    if (!pane) return
    let timer = 0
    const look = () => setFound(search(pane, words))
    look()
    const watch = new MutationObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(look, 150)
    })
    watch.observe(pane, { subtree: true, childList: true, characterData: true })
    return () => {
      clearTimeout(timer)
      watch.disconnect()
    }
  }, [words])
  const now = found.length ? at % found.length : 0
  useEffect(() => {
    if (!CSS.highlights) return
    CSS.highlights.set('found', new Highlight(...found))
    if (found[now]) {
      CSS.highlights.set('found-now', new Highlight(found[now]))
      found[now].startContainer.parentElement?.scrollIntoView({ block: 'center' })
    } else CSS.highlights.delete('found-now')
    return () => {
      CSS.highlights.delete('found')
      CSS.highlights.delete('found-now')
    }
  }, [found, now])
  const step = (by: number) => found.length && setAt((now + by + found.length) % found.length)
  return (
    <div className="find-bar" role="search">
      <input
        ref={input}
        aria-label="Find in this page"
        placeholder="Find in this page"
        value={words}
        onChange={(e) => {
          setWords(e.target.value)
          setAt(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
          else if (e.key === 'Enter') step(e.shiftKey ? -1 : 1)
          else return
          e.preventDefault()
        }}
      />
      <span aria-live="polite">{words.trim() && (found.length ? `${now + 1} of ${found.length}` : 'Not found')}</span>
      <button type="button" className="side-tool" aria-label="Previous" disabled={!found.length} onClick={() => step(-1)}>
        <ChevronUp />
      </button>
      <button type="button" className="side-tool" aria-label="Next" disabled={!found.length} onClick={() => step(1)}>
        <ChevronDown />
      </button>
      <button type="button" className="side-tool" aria-label="Close" onClick={onClose}>
        <X />
      </button>
    </div>
  )
}
