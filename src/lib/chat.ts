import { useSyncExternalStore } from 'react'
import { fromText } from '@/board/AddDialog'
import { pictureOf } from '@/board/find'
import { findAgents, getAgents, noteJob, why } from './agents'
import { desktop } from './desktop'
import { changeDrawing, drawingOf, isDraw, mapOf } from './drawing'
import { lookUp } from './links'
import { openMobbin } from './mobbin'
import { boardOf, currentNoteJob, noteHere, wordsOf } from './note-agent'
import { addToBoard, getState, patchIn, update, type Context, type Message, type Suggestion } from './store'
import { branches, workOf } from './tree'
import { safeUrl, uid } from './utils'

/**
 * The chat for a piece of work. Blot has read its notes and what's on its board. It can talk, suggest and draw,
 * and nothing else.
 */
type Now = {
  /** The chat it's answering in. */
  thinking: string | null
  /** What it's busy with, when it isn't just thinking. */
  doing?: string
  /** The cards beside your work. Until you choose, they show when there's room. */
  cards: 'auto' | 'open' | 'closed'
}
const HABITS = 'workspace/sessions'
let now: Now = { thinking: null, cards: 'auto' }
try {
  const { cards } = JSON.parse(localStorage.getItem(HABITS) ?? '{}') as Partial<Now>
  now = { ...now, cards: cards === 'open' || cards === 'closed' ? cards : 'auto' }
} catch {
  // Unreadable settings mean the usual ones.
}
const listeners = new Set<() => void>()
export const setChat = (patch: Partial<Now>) => {
  now = { ...now, ...patch }
  if ('cards' in patch) localStorage.setItem(HABITS, JSON.stringify({ cards: now.cards }))
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useChat = <T>(pick: (n: Now) => T) => useSyncExternalStore(subscribe, () => pick(now))

/** Which chat goes with what's open: a piece of work's own, or the shared one. */
export const chatHere = (s: ReturnType<typeof getState>) => {
  const doc = noteHere(s)
  return doc ? workOf(s.docs, doc.id) : ''
}
const say = (work: string, m: Omit<Message, 'id' | 'work'>, id = uid()) =>
  update((s) => ({ messages: [...s.messages, { id, ...(work && { work }), ...m }] }))

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)
function chatSoFar(work: string) {
  const { messages } = getState()
  return messages
    .filter((m) => (m.work ?? '') === work && m.text && !m.failed)
    .slice(-16)
    .map(
      (m) =>
        `${m.from === 'me' ? 'Person' : 'You'}: ${clip(m.text, 1500)}${m.points ? `\n${m.points.list.map((p) => `- ${p.text}`).join('\n')}` : ''}`,
    )
    .join('\n\n')
}

/** Words that mean the drawing matters to this message, so its picture is worth sending. */
const ABOUT_DRAWING = /\b(draw|drawing|drew|diagram|sketch|box|boxes|arrow|arrows|map out|flow ?chart|canvas|excalidraw)/i
export async function askBlot(message: string, context: Context[]) {
  if (!desktop || now.thinking !== null) return
  const work = chatHere(getState())
  const chat = chatSoFar(work)
  const about = context.map((c) => `- ${c.source?.quote ?? c.label}`).join('\n')
  say(work, { from: 'me', text: message, ...(context.length && { context }) })
  setChat({ thinking: work })
  const mine = {}
  asking = mine
  try {
    await findAgents()
    if (asking !== mine) return
    const job = noteJob(getAgents().agents, currentNoteJob() ?? undefined)
    if (!job) throw new Error('Sign in to Claude or Codex first. Press the model’s name below to see how.')
    const { docs, tasks } = getState()
    const note = docs[work] ?? noteHere(getState())
    const kept = (x: { source?: { docId: string } }) => !!work && !!x.source && workOf(docs, x.source.docId) === work
    // Other notes inside this work, such as feedback, come along too.
    const inside = work ? (branches(docs).get(work) ?? []).filter((d) => d.kind !== 'day') : []
    const text = [note && wordsOf(note.html), ...inside.map((d) => `## ${d.title || 'Untitled'}\n${clip(wordsOf(d.html), 6000)}`)]
      .filter(Boolean)
      .join('\n\n')
    const { view, split, drawings } = getState()
    const map = mapOf(work ? drawings[work] : undefined)
    const seen =
      work && (view === 'drawing' || split === 'drawing' || ABOUT_DRAWING.test(message)) ? await drawingOf(work).catch(() => null) : null
    const attached = context.flatMap(
      (c) =>
        c.src ??
        (c.itemIds ?? []).flatMap((id) => {
          const item = getState().board.find((b) => b.id === id)
          return (item && pictureOf(item)) || []
        }),
    )
    const files = context.flatMap((c) => (c.text !== undefined ? [`File: ${c.label}\n${clip(c.text, 40_000)}`] : [])).join('\n\n')
    const answer = await desktop.note('lead', {
      what: 'lead',
      job,
      title: note?.title ?? '',
      text: clip(text, 100_000),
      board: note ? boardOf(note.id) : '',
      chat,
      kept: tasks
        .filter(kept)
        .map((t) => `Task (${t.status}): ${t.title}`)
        .join('\n'),
      pictures: [...attached.slice(0, seen ? 3 : 4), ...(seen ? [seen.src] : [])],
      drawing: map.text,
      files,
      message: about ? `${message}\n\nAbout:\n${about}` : message,
    })
    if (asking !== mine) return
    // Only a link you wrote yourself, in this message.
    const keep = answer.keep.flatMap((k) =>
      message.includes(k) && safeUrl(k) ? [{ ...fromText(k, ''), ...(work && { on: [work] }) }] : [],
    )
    if (keep.length) void lookUp(addToBoard(keep))
    const suggest: Suggestion[] = answer.find.query ? [{ id: uid(), state: 'open', kind: 'mobbin', ...answer.find }] : []
    const id = uid()
    let drew = ''
    if (work && isDraw(answer.draw)) {
      const did = await changeDrawing(work, id, answer.draw, map.names)
      if (did) drew = drawn(did)
    }
    say(
      work,
      {
        from: 'blot',
        ...(drew && { drew }),
        text: answer.reply || (suggest.length ? 'Here’s what I’d do.' : 'I don’t have an answer to that.'),
        ...(suggest.length && { suggest }),
      },
      id,
    )
    if (!drew) return
    // It works from positions alone, so it gets one look at the real picture to put things right.
    setChat({ doing: 'Checking the drawing' })
    const after = mapOf(getState().drawings[work])
    const out = await drawingOf(work).catch(() => null)
    if (!out || asking !== mine) return
    const fix = await desktop
      .note('lead', { what: 'draw', job, title: '', text: '', message, drawing: after.text, pictures: [out.src] })
      .catch(() => null)
    if (fix && asking === mine && isDraw(fix)) await changeDrawing(work, id, fix, after.names)
  } catch (e) {
    if (asking === mine) say(work, { from: 'blot', text: why(e), failed: true })
  } finally {
    if (asking === mine) setChat({ thinking: null, doing: undefined })
  }
}
let asking: object | null = null
function drawn({ boxes, arrows, removed }: { boxes: number; arrows: number; removed: number }) {
  const some = (n: number, one: string, many: string) => n > 0 && `${n} ${n === 1 ? one : many}`
  const made = [some(boxes, 'box', 'boxes'), some(arrows, 'arrow', 'arrows')].filter(Boolean).join(' and ')
  return [made && `Drew ${made}`, removed > 0 && `took away ${removed}`].filter(Boolean).join(', ').replace(/^t/, 'T')
}
export function stopBlot() {
  asking = null
  void desktop?.note('stop-lead')
  setChat({ thinking: null, doing: undefined })
}

const settle = (m: Message, s: Suggestion, state: Suggestion['state']) =>
  update((st) => ({
    messages: st.messages.map((x) => (x.id === m.id ? { ...x, suggest: patchIn(x.suggest ?? [], s.id, { state }) } : x)),
  }))
/** Does something Blot suggested, now that you've said yes. */
export function accept(m: Message, s: Suggestion) {
  settle(m, s, 'done')
  openMobbin({ query: s.query, platform: s.platform, work: m.work })
}
export const refuse = (m: Message, s: Suggestion) => settle(m, s, 'no')
