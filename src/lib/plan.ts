import type { Doc } from './store'

export type Progress = { done: number; all: number }

const seen = new WeakMap<Doc, Progress>()
/** How far a plan from before has got, from the checkboxes in its steps. Testing is counted apart. */
export function progressOf(doc: Doc): Progress {
  const known = seen.get(doc)
  if (known) return known
  const body = new DOMParser().parseFromString(doc.html, 'text/html').body
  const all = body.querySelectorAll('[data-step="step"] li[data-checked]').length
  const progress = { all, done: body.querySelectorAll('[data-step="step"] li[data-checked="true"]').length }
  seen.set(doc, progress)
  return progress
}
