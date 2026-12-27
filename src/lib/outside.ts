import type { JSONContent } from '@tiptap/core'
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { desktop } from './desktop'
import { blocksFrom } from './links'
import { editPlan, stepsOf } from './steps'
import { createPage, getState, update, type Status } from './store'
import { uid } from './utils'

/**
 * Changes asked for by your own Claude Code or Codex, outside Blot. They arrive as plain words and are made here,
 * through the same store your typing goes through, so an open note never loses what you're writing.
 */
export type Visit = { who: string; did: string; at: number }

/** After this long with nothing heard, it's taken to have gone. A stopped program never says goodbye. */
const QUIET = 5 * 60_000
let visit: Visit | null = null
const heard = new Set<() => void>()
const tell = () => heard.forEach((l) => l())
let fade = 0
function see(v: Visit) {
  visit = v
  window.clearTimeout(fade)
  fade = window.setTimeout(() => ((visit = null), tell()), QUIET)
  tell()
}
/** The agent that's connected from outside, and the last thing it did. */
export const useVisit = () =>
  useSyncExternalStore(
    (l) => (heard.add(l), () => heard.delete(l)),
    () => visit,
  )

const STATUSES: Status[] = ['idea', 'next', 'doing', 'done']
const words = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '')
const escape = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const MARKS: Record<string, string> = { bold: 'strong', italic: 'em', code: 'code', strike: 's' }
/** Blocks as the HTML a note is kept in. Written out by hand so nothing but these few shapes can come through. */
function html(node: JSONContent): string {
  const inside = () => (node.content ?? []).map(html).join('')
  switch (node.type) {
    case 'text': {
      let out = escape(node.text ?? '')
      for (const m of node.marks ?? []) {
        const href = m.type === 'link' && /^https?:\/\//i.test(String(m.attrs?.href ?? '')) ? String(m.attrs!.href) : ''
        if (href) out = `<a href="${escape(href)}">${out}</a>`
        else if (MARKS[m.type]) out = `<${MARKS[m.type]}>${out}</${MARKS[m.type]}>`
      }
      return out
    }
    case 'heading':
      return `<h${Number(node.attrs?.level) === 3 ? 3 : 2}>${inside()}</h${Number(node.attrs?.level) === 3 ? 3 : 2}>`
    case 'bulletList':
      return `<ul>${inside()}</ul>`
    case 'orderedList':
      return `<ol>${inside()}</ol>`
    case 'taskList':
      return `<ul data-type="taskList">${inside()}</ul>`
    case 'listItem':
      return `<li>${inside()}</li>`
    case 'taskItem':
      return `<li data-type="taskItem" data-checked="${node.attrs?.checked === true}">${inside()}</li>`
    case 'blockquote':
      return `<blockquote>${inside()}</blockquote>`
    case 'codeBlock': {
      const { language, filename, line } = node.attrs ?? {}
      const about = [
        typeof language === 'string' && /^[\w+#-]{1,24}$/.test(language) && `class="language-${language}"`,
        typeof filename === 'string' && filename && `data-filename="${escape(filename.slice(0, 200))}"`,
        Number.isInteger(line) && line > 0 && `data-line="${line}"`,
      ].filter(Boolean)
      return `<pre><code${about.length ? ` ${about.join(' ')}` : ''}>${inside()}</code></pre>`
    }
    default:
      return `<p>${inside()}</p>`
  }
}
const htmlOf = (text: string) => blocksFrom(text.slice(0, 40_000)).map(html).join('')
const find = (id: string) => {
  const { docs } = getState()
  const doc = docs[id] ?? Object.values(docs).find((d) => d.title.trim().toLowerCase() === id.trim().toLowerCase())
  if (!doc) throw new Error('There’s no note with that id or title. Use list_notes to see them.')
  return doc
}

type Args = Record<string, unknown>
const actions: Record<string, (a: Args, who: string) => string> = {
  add_note(a, who) {
    const title = words(a.title, 200)
    const text = words(a.text, 40_000)
    if (!title || !text) throw new Error('A note needs a title and some text')
    const inside = words(a.inside, 200)
    const parent = inside ? find(inside).id : undefined
    const id = createPage({ title, html: htmlOf(text), by: who, ...(parent && { parent }) })
    return `Added the note “${title}” (${id})${parent ? ` inside ${parent}` : ''}`
  },
  append_to_note(a, who) {
    const doc = find(words(a.id, 200))
    // A plan is made of steps, and loose words after them would be lost the next time it's opened.
    if (doc.kind === 'plan')
      throw new Error('A plan can’t be added to from outside. Tick its steps with tick_step, or add a note beside it')
    const more = htmlOf(words(a.text, 40_000))
    if (!more) throw new Error('Give some text to add')
    // Marked, so it's plain later which part wasn't yours.
    const html = `${doc.html}<blockquote><p>Added by ${who}:</p></blockquote>${more}`
    update((s) => ({ docs: { ...s.docs, [doc.id]: { ...s.docs[doc.id], html, updated: Date.now() } }, synced: Date.now() }))
    return `Added to the end of “${doc.title || 'Untitled'}”`
  },
  add_task(a, who) {
    const title = words(a.title, 300)
    if (!title) throw new Error('A task needs a title')
    const status = STATUSES.includes(a.status as Status) ? (a.status as Status) : 'next'
    update((s) => ({ tasks: [{ id: uid(), title, status, by: who }, ...s.tasks] }))
    return `Added the task “${title}” as ${status}`
  },
  set_task_status(a) {
    const title = words(a.title, 300).toLowerCase()
    const status = a.status as Status
    if (!STATUSES.includes(status)) throw new Error('The status is one of idea, next, doing or done')
    const task = getState().tasks.find((t) => t.title.trim().toLowerCase() === title)
    if (!task) throw new Error('There’s no task with exactly that title. Use list_tasks to see them.')
    update((s) => ({ tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, status } : t)) }))
    return `“${task.title}” is now ${status}`
  },
  add_decision(a, who) {
    const title = words(a.title, 300)
    if (!title) throw new Error('A decision needs a title')
    update((s) => ({
      decisions: [{ id: uid(), title, why: words(a.why, 2000), rejected: words(a.rejected, 2000), by: who }, ...s.decisions],
    }))
    return `Recorded the decision “${title}”`
  },
  tick_step(a) {
    const plan = find(words(a.plan, 200))
    if (plan.kind !== 'plan') throw new Error('That note isn’t a plan')
    const step = stepsOf(plan.id)[Number(a.step) - 1]
    if (!step) throw new Error('That plan has no step with that number')
    const box = words(a.box, 500).toLowerCase()
    let ticked = 0
    editPlan(plan.id, (body) => {
      const section = [...body.querySelectorAll<HTMLElement>(':scope > [data-step="step"]')][step.n - 1]
      for (const li of section?.querySelectorAll<HTMLElement>('li[data-checked]') ?? []) {
        if (box && li.querySelector('p')?.textContent?.trim().toLowerCase() !== box) continue
        if (li.dataset.checked !== 'true') ticked++
        li.dataset.checked = 'true'
      }
    })
    if (box && !ticked && !step.checks.some((c) => c.text.toLowerCase() === box))
      throw new Error('That step has no box with exactly those words')
    return ticked
      ? `Ticked ${ticked === 1 ? 'one box' : `${ticked} boxes`} in step ${step.n} of “${plan.title}”`
      : 'Those were ticked already'
  },
}

/** Makes one change. What it returns, or throws, is what the agent is told. */
export function change(action: string, args: Args, who: string) {
  if (!Object.hasOwn(actions, action)) throw new Error('There’s no such change')
  return actions[action](args, who)
}

/** Listens for the app passing on what an outside agent asked for. */
export function listenOutside() {
  desktop?.onOutside(({ seen, change: asked }) => {
    if (seen) see(seen)
    if (!asked) return
    let done = ''
    let problem = ''
    try {
      done = change(asked.action, asked.args, asked.who)
      toast(`${asked.who}: ${done}`)
    } catch (error) {
      problem = error instanceof Error ? error.message : 'It couldn’t be done'
    }
    void desktop!.outsideDone(asked.id, { done, problem })
  })
}
