import { createNodeFromContent, getSchema } from '@tiptap/react'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { titleOf } from '@/board/find'
import { extensions } from '@/editor/extensions'
import { desktop } from './desktop'
import { drawingWords } from './drawing'
import { goalHtml, stepHtml } from './plan-html'
import { findAgents, getRuns, keepSetup, lastSetup, noteJob, why, type Job } from './runs'
import { createPage, deletePage, getState, ofWork, openDoc, patchIn, update, type Doc, type Message, type State } from './store'
import { forAgent, read, rebuild, tooFar, type Json, type Result, type Tidied } from './tidy'
import { unfold, workOf } from './tree'
import { uid } from './utils'

export type What = 'tidy' | 'feedback' | 'plan'
export const DOING: Record<What, string> = { tidy: 'Cleaning up your note', feedback: 'Reading your note', plan: 'Making a plan' }
export type Review = Result & { docId: string; before: string }
type Now = { job: Job | null; working: { what: What; docId: string } | null; review: Review | null }

let now: Now = { job: lastSetup().note ?? null, working: null, review: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<Now>) => {
  now = { ...now, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useNoteAgent = <T>(pick: (n: Now) => T) => useSyncExternalStore(subscribe, () => pick(now))
export const currentNoteJob = () => now.job
export const pickNoteJob = (job: Job) => {
  set({ job })
  keepSetup({ note: job })
}

const schema = getSchema(extensions(''))
const toJson = (html: string) => createNodeFromContent(html, schema, { slice: false }).toJSON() as Json
/** The editor adds blank lines of its own, which don't count as writing. */
const sameNote = (a: string, b: string) => a === b || JSON.stringify(read(toJson(a)).units) === JSON.stringify(read(toJson(b)).units)

/** The note these act on: the one that's open, or the one behind the board or sessions that are. */
export function noteHere(s: State): Doc | undefined {
  const id = s.view === 'today' ? s.docId : s.view === 'pages' ? s.pageId : s.view === 'plans' ? s.planId : ofWork(s.view) ? s.workId : ''
  return s.docs[id]
}
/** A plan already has its shape, so it only gets feedback. */
export const canDo = (doc: Doc | undefined): What[] =>
  !desktop || !doc ? [] : doc.kind === 'plan' ? ['feedback'] : ['tidy', 'feedback', 'plan']

/** Goes in the chat of whichever piece of work the note is in. */
const sayAbout = (docId: string, m: Omit<Message, 'id' | 'from'>, from: Message['from'] = 'blot', id = uid()) =>
  update((s) => {
    const work = workOf(s.docs, docId)
    return { messages: [...s.messages, { id, from, ...(work && { work }), ...m }] }
  })
const nameOf = (doc: Doc) => doc.title || (doc.kind === 'day' ? 'Today' : 'Untitled')
/** Words from the board, without the pictures. */
export const boardOf = (docId: string) => {
  const { board, docs } = getState()
  const work = workOf(docs, docId)
  if (!work) return ''
  const pinned = board
    .filter((b) => b.on?.includes(work))
    .slice(0, 40)
    .map(
      (b) =>
        `- ${titleOf(b)}${b.about ? `: ${b.about}` : ''}${b.type === 'link' ? ` (${b.url})${b.said && b.said !== b.text ? `\n  It says: ${b.said.replace(/\s+/g, ' ').slice(0, 300)}` : ''}` : ''}`,
    )
  const drawn = drawingWords(work)
  return [...pinned, ...(drawn ? [`Their drawing shows:\n${drawn}`] : [])].join('\n').slice(0, 9000)
}

export async function askAbout(what: What, docId: string) {
  const doc = getState().docs[docId]
  if (!desktop || !doc) return
  if (now.working) return void toast('Blot is still working on something')
  const original = read(toJson(doc.html))
  const text = wordsOf(doc.html)
  if (!text || (what === 'tidy' && !original.units.some((u) => u.type !== 'keep'))) return void toast('Write something in the note first')
  set({ working: { what, docId }, ...(what === 'tidy' && { review: null }) })
  update({ askOpen: true })
  sayAbout(
    docId,
    {
      text: {
        tidy: `Clean up “${nameOf(doc)}”`,
        feedback: `Give me feedback on “${nameOf(doc)}”`,
        plan: `Make a plan from “${nameOf(doc)}”`,
      }[what],
      act: { what, docId },
    },
    'me',
  )
  const mine = now.working
  try {
    await findAgents()
    const job = noteJob(getRuns().agents, now.job ?? undefined)
    if (now.working !== mine) return
    if (!job) throw new Error('Sign in to Claude or Codex first. Press the model’s name below to see how.')
    const ask = { job, title: doc.title }
    if (what === 'tidy')
      await tidy(doc, original, {
        ...ask,
        text: forAgent(original)
          .map((l) => JSON.stringify(l))
          .join('\n'),
      })
    else await (what === 'plan' ? plan : feedback)(doc, { ...ask, text, board: boardOf(docId) })
  } catch (e) {
    // Stopping it is a choice, not a problem.
    if (now.working === mine) sayAbout(docId, { text: why(e), failed: true })
  } finally {
    if (now.working === mine) set({ working: null })
  }
}
export function stopNote() {
  void desktop?.note('stop')
  set({ working: null })
}

type Ask = { job: Job; title: string; text: string; board?: string }
/** Stopped, or the page was deleted, while it was being worked on. */
const over = (doc: Doc) => now.working?.docId !== doc.id || !getState().docs[doc.id]

/** A note as plain lines, with headings, lists and ticks kept. */
export function wordsOf(html: string) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  return [...body.querySelectorAll('p, h1, h2, h3, pre, summary')]
    .flatMap((el) => {
      const words = el.textContent?.trim()
      const item = el.closest<HTMLElement>('li')
      const before = /^H\d$/.test(el.tagName)
        ? '## '
        : item
          ? item.dataset.checked
            ? `- [${item.dataset.checked === 'true' ? 'x' : ' '}] `
            : '- '
          : ''
      return words ? [before + words] : []
    })
    .join('\n')
}

async function tidy(doc: Doc, original: ReturnType<typeof read>, ask: Ask) {
  let result: Result | null = null
  for (const again of [false, true]) {
    const { blocks } = await desktop!.note('ask', { ...ask, what: 'tidy', again })
    if (over(doc)) return
    const next = rebuild(original, blocks as Tidied[])
    if (tooFar(next, original)) continue
    result = next
    break
  }
  if (!result)
    return sayAbout(doc.id, {
      text: 'It kept rewriting your words instead of tidying them, so I threw that away. Your note hasn’t changed. A different model might do better.',
      failed: true,
    })
  if (result.same) return sayAbout(doc.id, { text: 'This one’s already tidy. I wouldn’t change anything.' })
  if (!sameNote(getState().docs[doc.id].html, doc.html))
    return sayAbout(doc.id, {
      text: 'You kept writing while I worked, so mine is out of date and I threw it away. Ask again when you’re ready.',
    })
  set({ review: { ...result, docId: doc.id, before: doc.html } })
  openNote(doc.id)
  const { missing, putBack } = result
  sayAbout(doc.id, {
    text: [
      'Here’s a tidier version to look over. Nothing changes until you press Use this.',
      missing.length && `Check ${missing.slice(0, 6).join(', ')}. I can’t find ${missing.length === 1 ? 'it' : 'them'} in the new version.`,
      putBack && `I put back ${putBack === 1 ? 'one line' : `${putBack} lines`} that would have been lost.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  })
}
const openNote = (id: string) => {
  if (noteHere(getState())?.id !== id || !['today', 'pages'].includes(getState().view)) openDoc(id)
  if (innerWidth < 1100) update({ askOpen: false })
}

export const closeReview = () => set({ review: null })
/** `put` writes it through the open editor, so undo works there too. */
export function acceptReview(review: Review, put: (json: Json) => void) {
  const doc = getState().docs[review.docId]
  set({ review: null })
  if (!doc || !sameNote(doc.html, review.before))
    return void toast('The note changed since then', { description: 'Clean it up again to include what’s new.' })
  put(review.after)
  const id = uid()
  sayAbout(
    doc.id,
    {
      text: 'Done. I’ve kept your version in case you want it back.',
      tidy: { docId: doc.id, before: review.before, at: getState().docs[doc.id].updated },
    },
    'blot',
    id,
  )
  toast('Note cleaned up', { action: { label: 'Undo', onClick: () => putBack(id) } })
}
/** Your own version again. If you've written more since, it opens beside the note as a copy instead. */
export function putBack(messageId: string) {
  const { messages, docs } = getState()
  const tidied = messages.find((m) => m.id === messageId)?.tidy
  if (!tidied || tidied.back) return
  const doc = docs[tidied.docId]
  if (doc && doc.updated === tidied.at) {
    update((s) => ({ docs: { ...s.docs, [doc.id]: { ...doc, html: tidied.before, updated: Date.now() } }, synced: Date.now() }))
    openDoc(doc.id)
    toast('Your version is back')
  } else {
    openDoc(
      createPage({
        html: tidied.before,
        title: `${doc?.title || 'Untitled'}, before clean up`,
        ...(doc && doc.kind !== 'day' && { parent: doc.id }),
      }),
    )
    toast('Opened your version as a copy', { description: doc ? 'You’ve changed the note since, so both are kept.' : undefined })
  }
  update((s) => ({ messages: patchIn(s.messages, messageId, { tidy: { ...tidied, before: '', back: true } }) }))
}

const flat = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
const inNote = (doc: Doc, quote: string) =>
  !!flat(quote) && flat(new DOMParser().parseFromString(doc.html, 'text/html').body.textContent ?? '').includes(flat(quote))
const points = (doc: Doc, list: { kind: 'question' | 'gap' | 'risk' | 'idea'; text: string; quote: string }[]): Message['points'] => ({
  docId: doc.id,
  // Only quotes that are really in the note are shown as quotes.
  list: list.map((p) => ({ ...p, id: uid(), quote: inNote(doc, p.quote) ? p.quote : '' })),
})

async function feedback(doc: Doc, ask: Ask) {
  const { summary, items } = await desktop!.note('ask', { ...ask, what: 'feedback' })
  if (over(doc)) return
  sayAbout(doc.id, {
    text: summary || (items.length ? 'Here’s what I’d look at.' : 'Nothing worth raising. I’d go ahead.'),
    ...(items.length && { points: points(doc, items) }),
  })
}

const topOf = (docs: State['docs'], id: string): string => (docs[id].parent && docs[docs[id].parent!] ? topOf(docs, docs[id].parent!) : id)
async function plan(doc: Doc, ask: Ask) {
  const made = await desktop!.note('ask', { ...ask, what: 'plan' })
  if (over(doc)) return
  if (!made.steps.length) throw new Error('There isn’t enough in the note to plan from yet. Try asking for feedback first.')
  const box = document.createElement('p')
  box.textContent = made.summary
  const html = `${box.outerHTML}${made.steps.map((s) => stepHtml(s.title, s.checks.length ? s.checks.map((c): [string] => [c]) : [['']])).join('')}${goalHtml(made.goal.length ? made.goal : [''])}${stepHtml('Testing', made.testing.length ? made.testing.map((c): [string] => [c]) : [['']], 'testing')}`
  const { docs } = getState()
  // A plan goes in the piece of work the note belongs to. A note at the top becomes one by having a plan.
  let home: string | undefined = workOf(docs, doc.id) || undefined
  if (!home && doc.kind === 'page') home = topOf(docs, doc.id)
  const id = createPage({ kind: 'plan', title: made.title, html, parent: home })
  if (home) unfold(home)
  // What was said about the note comes along to the chat its new piece of work has.
  if (home && !workOf(docs, doc.id))
    update((s) => {
      const asked = s.messages.findLast((m) => m.from === 'me')?.id
      return {
        messages: s.messages.map((m) =>
          !m.work && (m.id === asked || [m.points?.docId, m.tidy?.docId].includes(doc.id)) ? { ...m, work: home } : m,
        ),
      }
    })
  openDoc(id)
  const name = made.title || 'the plan'
  sayAbout(doc.id, {
    text: `I made “${name}” with ${made.steps.length === 1 ? 'one step' : `${made.steps.length} steps`}. Your note is unchanged.${made.questions.length ? ' Before you start, it’s worth settling:' : ''}`,
    made: id,
    ...(made.questions.length && {
      points: points(
        doc,
        made.questions.map((text) => ({ kind: 'question' as const, text, quote: '' })),
      ),
    }),
  })
  toast('Plan made', { action: { label: 'Undo', onClick: () => getState().docs[id] && deletePage(id) } })
}

/** Feedback as a note of its own, beside the one it's about. */
export function saveFeedback(m: Message) {
  const { docs } = getState()
  const doc = docs[m.points!.docId]
  const box = document.createElement('div')
  const add = (tag: string, text: string, into: HTMLElement = box) =>
    into.appendChild(Object.assign(document.createElement(tag), { textContent: text }))
  add('p', m.text)
  const list = box.appendChild(document.createElement('ul'))
  list.dataset.type = 'taskList'
  for (const p of m.points!.list) {
    const item = list.appendChild(document.createElement('li'))
    Object.assign(item.dataset, { type: 'taskItem', checked: String(!!p.done) })
    add('p', p.quote ? `${p.text} (“${p.quote}”)` : p.text, item)
  }
  const work = doc ? workOf(docs, doc.id) : ''
  const id = createPage({
    title: `Feedback on ${doc ? nameOf(doc) : 'a deleted note'}`,
    html: box.innerHTML,
    ...(work ? { parent: work } : doc?.kind === 'page' && { parent: doc.id }),
  })
  update((s) => ({ messages: patchIn(s.messages, m.id, { points: { ...m.points!, saved: id } }) }))
  toast('Saved as its own note', { action: { label: 'Open', onClick: () => openDoc(id) } })
}

/** Goes to the words a point is about and lights them up. */
export function showQuote(docId: string, quote: string) {
  openDoc(docId)
  if (innerWidth < 1100) update({ askOpen: false })
  setTimeout(() => {
    const page = [...document.querySelectorAll<HTMLElement>('.prose')].find((p) => p.dataset.doc === docId)
    const block = [...(page?.querySelectorAll<HTMLElement>('p, h1, h2, h3, pre, summary') ?? [])].find((el) =>
      flat(el.textContent ?? '').includes(flat(quote)),
    )
    if (!block) return void toast('Those words have changed since')
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    block.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    block.animate(
      [
        { backgroundColor: 'var(--accent)', boxShadow: '0 0 0 6px var(--accent)' },
        { backgroundColor: 'var(--accent)', boxShadow: '0 0 0 6px var(--accent)', offset: 0.7 },
        {},
      ],
      { duration: 2200, easing: 'ease' },
    )
  }, 180)
}
