import { getState, openDoc, update, createPage, type Doc, type Task } from './store'
import { toast } from 'sonner'
import { unfold } from './tree'
import { goalHtml, stepHtml } from './plan-html'

export type Progress = { done: number; all: number }

const blank = () => `<p></p>${stepHtml()}${goalHtml()}${stepHtml('Testing', [['']], 'testing')}`

export const newPlan = () => openDoc(createPage({ kind: 'plan', html: blank() }))
export function newPlanInside(parent: string, title = '') {
  const id = createPage({ kind: 'plan', html: blank(), parent, title })
  unfold(parent)
  openDoc(id)
}

const seen = new WeakMap<Doc, Progress>()
/** How far a plan has got, from the checkboxes in its steps. Testing is counted apart. */
export function progressOf(doc: Doc): Progress {
  const known = seen.get(doc)
  if (known) return known
  const body = new DOMParser().parseFromString(doc.html, 'text/html').body
  const all = body.querySelectorAll('[data-step="step"] li[data-checked]').length
  const progress = { all, done: body.querySelectorAll('[data-step="step"] li[data-checked="true"]').length }
  seen.set(doc, progress)
  return progress
}

/** Moves a task into a plan as its next step, ahead of the end goal. */
export function taskToStep(task: Task, planId?: string) {
  const id = planId ?? createPage({ kind: 'plan', html: `<p></p>${goalHtml()}${stepHtml('Testing', [['']], 'testing')}` })
  const plan = getState().docs[id]
  if (!plan) return
  const body = new DOMParser().parseFromString(plan.html, 'text/html').body
  const step = new DOMParser().parseFromString(stepHtml(task.title), 'text/html').body.firstElementChild!
  if (task.source) {
    const quote = document.createElement('blockquote')
    quote.append(Object.assign(document.createElement('p'), { textContent: task.source.quote }))
    step.firstElementChild!.after(quote)
  }
  const steps = body.querySelectorAll(':scope > [data-step="step"]')
  const last = steps[steps.length - 1]
  if (last) last.after(step)
  else body.insertBefore(step, body.querySelector(':scope > [data-step]'))
  const html = body.innerHTML
  const put = (next: string) => (s: ReturnType<typeof getState>) => ({
    docs: { ...s.docs, [id]: { ...s.docs[id], html: next, updated: Date.now() } },
    synced: Date.now(),
  })
  update((s) => ({ ...put(html)(s), tasks: s.tasks.filter((t) => t.id !== task.id) }))
  toast(`Moved to ${plan.title || 'a new plan'}`, {
    action: { label: 'Open', onClick: () => openDoc(id) },
    cancel: {
      label: 'Undo',
      onClick: () =>
        update((s) => ({
          tasks: s.tasks.some((t) => t.id === task.id) ? s.tasks : [task, ...s.tasks],
          // If the plan was edited since, leave it as it is now.
          ...(s.docs[id]?.html === html ? put(plan.html)(s) : {}),
        })),
    },
  })
}
