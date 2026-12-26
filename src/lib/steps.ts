import { pictureOf, titleOf } from '@/board/find'
import { stepHtml } from './plan-html'
import { getState, update } from './store'
import { uid } from './utils'

/** Reads and edits a plan's steps from its saved page, so this works whether or not it's open. */
export type PlanStep = { n: number; id: string; title: string; words: string; checks: { text: string; done: boolean }[]; finished: boolean }

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body
const sections = (body: HTMLElement) => [...body.querySelectorAll<HTMLElement>(':scope > [data-step="step"]')]
const titleIn = (el: Element) => el.querySelector('[data-step-title]')?.textContent?.trim() ?? ''
const boxes = (el: Element) => [...el.querySelectorAll<HTMLElement>('li[data-checked]')]
const lines = (el: Element) =>
  [...el.querySelectorAll('p, h1, h2, h3, pre, summary')].flatMap((p) =>
    p.textContent?.trim() ? [`${p.closest('li') ? '- ' : ''}${p.textContent.trim()}`] : [],
  )

export function stepsOf(planId: string): PlanStep[] {
  const plan = getState().docs[planId]
  if (!plan) return []
  return sections(parse(plan.html)).map((el, i) => {
    const checks = boxes(el).map((li) => ({ text: li.querySelector('p')?.textContent?.trim() ?? '', done: li.dataset.checked === 'true' }))
    return {
      n: i + 1,
      id: el.dataset.stepId ?? '',
      title: titleIn(el),
      words: lines(el).join('\n'),
      checks,
      finished: checks.length > 0 && checks.every((c) => c.done),
    }
  })
}

/** Changes the saved page. Returns the page as it was, for undo. */
export function editPlan(planId: string, change: (body: HTMLElement) => void) {
  const before = getState().docs[planId]?.html
  if (before === undefined) return null
  const body = parse(before)
  change(body)
  const after = body.innerHTML
  if (after !== parse(before).innerHTML)
    update((s) => ({ docs: { ...s.docs, [planId]: { ...s.docs[planId], html: after, updated: Date.now() } }, synced: Date.now() }))
  return { before, after }
}
const find = (body: HTMLElement, id: string) => sections(body).find((el) => el.dataset.stepId === id)

/** Gives every step a name of its own, so a suggestion still means the same step after the plan moves around. */
export const nameSteps = (planId: string) => editPlan(planId, (body) => sections(body).forEach((el) => (el.dataset.stepId ||= uid())))
export const tickStep = (planId: string, id: string) =>
  editPlan(planId, (body) => boxes(find(body, id) ?? document.createElement('i')).forEach((li) => (li.dataset.checked = 'true')))

const fresh = (title: string, checks: string[], ticked: string[] = []) => {
  const el = parse(stepHtml(title, checks.length ? checks.map((c): [string, boolean] => [c, ticked.includes(c)]) : [['']]))
    .firstElementChild as HTMLElement
  el.dataset.stepId = uid()
  return el
}
/** `after` is the step it follows, or nothing to go first. */
export const addStep = (planId: string, after: string, title: string, checks: string[]) =>
  editPlan(planId, (body) => {
    const el = fresh(title, checks)
    const before = after ? find(body, after) : null
    if (before) before.after(el)
    else body.insertBefore(el, body.querySelector(':scope > [data-step]'))
  })
export const changeStep = (planId: string, id: string, title: string, checks: string[]) =>
  editPlan(planId, (body) => {
    const el = find(body, id)
    if (!el) return
    const ticked = boxes(el)
      .filter((li) => li.dataset.checked === 'true')
      .map((li) => li.querySelector('p')?.textContent?.trim() ?? '')
    const next = fresh(title, checks, ticked)
    el.querySelector('[data-step-title]')!.textContent = title
    if (!checks.length) return
    const list = el.querySelector(':scope > ul[data-type="taskList"]')
    const made = next.querySelector('ul')!
    if (list) list.replaceWith(made)
    else el.append(made)
  })
export const removeStep = (planId: string, id: string) => editPlan(planId, (body) => find(body, id)?.remove())

/** What a session is told about the plan around its step. */
export function aroundStep(planId: string, id: string) {
  const plan = getState().docs[planId]
  if (!plan) return ''
  const intro = [...parse(plan.html).children]
    .filter((el) => !(el instanceof HTMLElement && el.dataset.step))
    .flatMap(lines)
    .join('\n')
  const steps = stepsOf(planId).filter((s) => s.title)
  return [
    plan.title,
    intro,
    'All the steps, in order. Do only yours:',
    ...steps.map((s) => `${s.n}. ${s.title}${s.id && s.id === id ? ' (yours)' : s.finished ? ' (done)' : ''}`),
  ]
    .filter(Boolean)
    .join('\n')
}

/** The end goal's words and pictures. */
export function goalOf(planId: string) {
  const el = parse(getState().docs[planId]?.html ?? '').querySelector('[data-step="goal"]')
  const words = el ? lines(el) : []
  const ids = (el?.querySelector<HTMLElement>('[data-pictures]')?.dataset.pictures ?? '').split(' ').filter(Boolean)
  const pictures = getState().board.flatMap((b) => {
    const src = pictureOf(b)
    return ids.includes(b.id) && src ? [{ name: titleOf(b), src }] : []
  })
  return { words: words.length > 1 ? words.join('\n') : '', pictures }
}
