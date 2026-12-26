import { getState, type Context, type Message, type Source } from './store'

/**
 * Stand-in for the real agent. It never invents an answer: it searches your own
 * notes by shared words, links what it finds, and asks a question back.
 * Replace `reply` when an agent is connected.
 */
const COMMON = new Set(
  'about after again all also and any are because been but can come could did does doing dont each feels find for from get had has have here how into its just keep know like make many maybe more most much need not now only open other our out over really same should some still such than that the their them then there these they thing think this those through today use very want was were what when where which while who why will with would you your'.split(
    ' ',
  ),
)
const words = (s: string) =>
  new Set((s.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.replace(/(ing|ed|s)$/, '')))

const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body

function recall(query: string, skip: Set<string>): Source[] {
  const want = words(query)
  if (!want.size) return []
  const found: { score: number; source: Source }[] = []
  for (const doc of Object.values(getState().docs)) {
    for (const p of plain(doc.html).querySelectorAll('p, summary')) {
      const quote = p.textContent?.trim() ?? ''
      const traceId = p.querySelector('[data-trace]')?.getAttribute('data-trace') ?? ''
      if (!quote || skip.has(quote) || skip.has(traceId)) continue
      const score = [...words(quote)].filter((w) => want.has(w)).length
      if (score) found.push({ score, source: { docId: doc.id, traceId, quote } })
    }
  }
  return found
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((f) => f.source)
}

const tidy = (s: string) => {
  const t = s
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!,;:]+$/, '')
  return t.charAt(0).toUpperCase() + (t.length > 80 ? t.slice(1, 77) + '…' : t.slice(1))
}

export function reply(text: string, context: Context[]): Omit<Message, 'id' | 'from'> {
  const s = getState()
  const quotes = context.flatMap((c) => (c.source ? [c.source] : []))
  const pinned = context.flatMap((c) => c.itemIds ?? []).flatMap((id) => s.board.filter((b) => b.id === id))
  const about = [text, ...quotes.map((q) => q.quote), ...pinned.map((p) => p.text)].join(' ')

  if (/\b(task|todo|to-do|remind)\b/i.test(text)) {
    const asked = text.replace(/^.*?\b(task|todo|to-do|remind me)\b\s*(to|for|:|about|from this)?\s*/i, '')
    const title = tidy(asked.length > 3 ? asked : (quotes[0]?.quote ?? pinned[0]?.text ?? text))
    return { text: 'Here’s the task I’d write down. Want to keep it?', proposal: { title, source: quotes[0], state: 'open' } }
  }

  const want = words(about)
  const decision = s.decisions.find((d) => [...words(`${d.title} ${d.why} ${d.rejected}`)].filter((w) => want.has(w)).length > 1)
  if (/\bwhy\b/i.test(text) && decision)
    return {
      text: `You decided this one: “${decision.title}”. Your reason was: ${decision.why}`,
      sources: decision.source ? [decision.source] : [],
    }

  const sources = recall(about, new Set(quotes.flatMap((q) => [q.quote, q.traceId]).filter(Boolean)))
  if (pinned.length > 1)
    return { text: `You picked ${pinned.length} things that sit apart on the board. What do they share that the others don’t?`, sources }
  if (sources.length) return { text: 'You’ve been near this before. Does the older note still hold, or has something changed?', sources }
  return { text: 'I can’t find this anywhere else in your notes, so it’s new. What made you think of it now?' }
}
