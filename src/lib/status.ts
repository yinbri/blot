import { useMemo } from 'react'
import { useRuns, type Run } from './runs'
import { useStore, type Doc } from './store'
import { plansOf } from './tree'

/** How a piece of work stands, said the same way on its row, its tab and its page. */
export type Tone = 'working' | 'needs' | 'ready' | 'failed' | 'quiet'
export type WorkStatus = {
  tone: Tone
  label: string
  /** Steps with a name, and how many are ticked off or merged. */
  steps: { done: number; all: number }
  /** Sessions that have stopped for you: a question, or work ready to merge. */
  waiting: Run[]
}

/** Worth a mark where there's no room for words. */
export const loud = (s: WorkStatus | null): s is WorkStatus => !!s && s.tone !== 'quiet'

type Step = { id: string; done: boolean }
const seen = new WeakMap<Doc, Step[]>()
/** A plan's named steps, read from its saved page. */
function stepsIn(doc: Doc): Step[] {
  const known = seen.get(doc)
  if (known) return known
  const body = new DOMParser().parseFromString(doc.html, 'text/html').body
  const steps = [...body.querySelectorAll<HTMLElement>(':scope > [data-step="step"]')].flatMap((el) => {
    if (!el.querySelector('[data-step-title]')?.textContent?.trim()) return []
    const boxes = [...el.querySelectorAll<HTMLElement>('li[data-checked]')]
    return [{ id: el.dataset.stepId ?? '', done: boxes.length > 0 && boxes.every((li) => li.dataset.checked === 'true') }]
  })
  seen.set(doc, steps)
  return steps
}

/** Nothing for a page that isn't being built: no plan yet, or finished. */
export function workStatus(docs: Record<string, Doc>, runs: Run[], id: string): WorkStatus | null {
  if (!docs[id] || docs[id].finished) return null
  const plans = plansOf(docs, id)
  const steps = plans.flatMap(stepsIn)
  // Only the last try at a step says how it stands.
  const last = new Map<string, Run>()
  for (const r of runs) if (r.status !== 'discarded' && plans.some((p) => p.id === r.plan)) last.set(r.step, r)
  const mine = [...last.values()]
  const finished = (s: Step) => s.done || last.get(s.id)?.status === 'merged'
  const count = { done: steps.filter(finished).length, all: steps.length }
  const nth = (r: Run) => steps.findIndex((s) => s.id && s.id === r.step) + 1
  const waiting = mine.filter((r) => r.status === 'asking' || r.status === 'ready')
  const is = (status: Run['status']) => mine.find((r) => r.status === status)
  const say = (tone: Tone, label: string): WorkStatus => ({ tone, label, steps: count, waiting })
  const running = is('running')
  if (is('asking')) return say('needs', 'Needs you')
  if (is('failed')) return say('failed', 'Couldn’t finish')
  if (running) return say('working', nth(running) ? `Step ${nth(running)} of ${count.all}` : 'Working')
  if (is('ready')) return say('ready', 'Ready to merge')
  if (is('stopped')) return say('quiet', 'Stopped')
  if (!count.all) return null
  if (count.done === count.all) return say('quiet', 'All steps done')
  if (!count.done) return say('quiet', 'Not started')
  return say('quiet', `Step ${steps.findIndex((s) => !finished(s)) + 1} of ${count.all}`)
}

export function useWorkStatus(id: string) {
  const docs = useStore((s) => s.docs)
  const runs = useRuns((s) => s.runs)
  return useMemo(() => (id ? workStatus(docs, runs, id) : null), [docs, runs, id])
}
