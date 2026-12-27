import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { fromText } from '@/board/AddDialog'
import { pictureOf } from '@/board/find'
import { desktop } from './desktop'
import { changeDrawing, drawingOf, isDraw, mapOf } from './drawing'
import { lookUp } from './links'
import { openMobbin } from './mobbin'
import { boardOf, currentNoteJob, noteHere, wordsOf } from './note-agent'
import { attempt, findAgents, getRuns, lastSetup, noteJob, onRunNews, why, type Run } from './runs'
import { addStep, aroundStep, changeStep, goalOf, nameSteps, removeStep, stepsOf, tickStep, type PlanStep } from './steps'
import {
  addToBoard,
  createPage,
  getState,
  openDoc,
  patchIn,
  update,
  type Context,
  type Message,
  type State,
  type Suggestion,
} from './store'
import { branches, plansOf, unfold, workOf } from './tree'
import { safeUrl, uid } from './utils'

/**
 * The chat for a piece of work. The lead is an agent that can only talk and suggest. Starting, stopping,
 * reporting and what comes next are decided here and by you, never by it.
 */
type Now = {
  /** The chat it's answering in. */
  thinking: string | null
  /** What it's busy with, when it isn't just thinking. */
  doing?: string
  /** The session your next message goes to, instead of the lead. */
  to: string | null
  /** The session open on the Sessions tab. */
  open: string | null
  /** The step whose setup should be open in the plan. */
  setup: string | null
  /** Starts the next step once you've merged one. */
  keepGoing: boolean
  /** Where what you write about a session goes. */
  feedbackTo: 'session' | 'note'
  /** The cards beside your work. Until you choose, they show when there's room. */
  cards: 'auto' | 'open' | 'closed'
}
const HABITS = 'workspace/sessions'
let now: Now = { thinking: null, to: null, open: null, setup: null, keepGoing: false, feedbackTo: 'session', cards: 'auto' }
try {
  const { keepGoing, feedbackTo, cards } = JSON.parse(localStorage.getItem(HABITS) ?? '{}') as Partial<Now>
  now = {
    ...now,
    keepGoing: keepGoing === true,
    feedbackTo: feedbackTo === 'note' ? 'note' : 'session',
    cards: cards === 'open' || cards === 'closed' ? cards : 'auto',
  }
} catch {
  // Unreadable settings mean the usual ones.
}
const listeners = new Set<() => void>()
export const setLead = (patch: Partial<Now>) => {
  now = { ...now, ...patch }
  if ('keepGoing' in patch || 'feedbackTo' in patch || 'cards' in patch)
    localStorage.setItem(HABITS, JSON.stringify({ keepGoing: now.keepGoing, feedbackTo: now.feedbackTo, cards: now.cards }))
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useLead = <T>(pick: (n: Now) => T) => useSyncExternalStore(subscribe, () => pick(now))

/** Which chat goes with what's open: a piece of work's own, or the shared one. */
export const chatHere = (s: State) => {
  const doc = noteHere(s)
  return doc ? workOf(s.docs, doc.id) : ''
}
const say = (work: string, m: Omit<Message, 'id' | 'work'>, id = uid()) =>
  update((s) => ({ messages: [...s.messages, { id, ...(work && { work }), ...m }] }))

/* ---- Sessions and steps ---- */
export const live = (r: Run) => r.status === 'running' || r.status === 'asking'
/** The runs of a step that count now: its newest one, or every attempt started along with it. */
export function triesOf(runs: Run[], step: string): Run[] {
  const newest = step ? runs.findLast((r) => r.step === step && r.status !== 'discarded') : undefined
  if (!newest?.group) return newest ? [newest] : []
  return runs
    .filter((r) => r.step === step && r.group === newest.group && r.status !== 'discarded')
    .sort((a, b) => (a.attempt ?? 0) - (b.attempt ?? 0))
}
const kept = new Map<string, Run[]>()
/** The same list as last time while nothing in it has changed, so a step only draws again for its own sessions. */
export function sameTries(runs: Run[], step: string) {
  const now = triesOf(runs, step)
  const was = kept.get(step)
  if (was && was.length === now.length && was.every((r, i) => r === now[i])) return was
  kept.set(step, now)
  return now
}
/** How many other attempts at the same step are still around. Keeping one removes them. */
export const othersOf = (runs: Run[], run: Run) =>
  run.group ? runs.filter((r) => r.group === run.group && r.id !== run.id && r.status !== 'discarded').length : 0
/** The one run that says how a step stands: the merged attempt, else one that's working, else one that's ready. */
export function lastRunOf(runs: Run[], step: string) {
  const tries = triesOf(runs, step)
  return tries.find((r) => r.status === 'merged') ?? tries.find(live) ?? tries.find((r) => r.status === 'ready') ?? tries.at(-1)
}
const STATUS: Record<Run['status'], string> = {
  running: 'working',
  asking: 'waiting for the person',
  ready: 'ready to merge',
  stopped: 'stopped',
  failed: 'failed',
  merged: 'merged',
  discarded: 'not started',
}
/** The plan being worked on: the open one if it's this work's, or its first unfinished one. */
export function planOf(work: string) {
  const { docs, planId } = getState()
  const plans = plansOf(docs, work)
  return plans.find((p) => p.id === planId) ?? plans.find((p) => stepsOf(p.id).some((s) => !s.finished)) ?? plans[0]
}
export const stepName = (run: Run) => {
  const n = stepsOf(run.plan).find((s) => s.id === run.step)?.n
  const which = run.group && run.attempt ? ` (attempt ${run.attempt})` : ''
  return `${n ? `Step ${n}: ${run.title}` : run.title}${which}`
}
/** The first step that isn't ticked off or merged. */
export const nextStep = (planId: string): PlanStep | undefined =>
  stepsOf(planId).find((s) => s.title && !s.finished && lastRunOf(getRuns().runs, s.id)?.status !== 'merged')

export function openSession(run: Run) {
  setLead({ open: run.id })
  update((s) => ({ workId: workOf(s.docs, run.plan) || s.workId, view: 'sessions', split: s.split === 'sessions' ? null : s.split }))
}
/** Opens a step in the plan, ready to choose who does it. */
export function openSetup(planId: string, stepId: string) {
  openDoc(planId)
  setLead({ setup: stepId })
  void findAgents()
  setTimeout(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    document
      .querySelector(`[data-step-id="${CSS.escape(stepId)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }, 200)
}

/** Who would do the next step, if nothing needs choosing first. */
export function usualSetup() {
  const { agents, code } = getRuns()
  const { jobs, access, shell, checks } = lastSetup()
  const has = (j?: { provider: string; model: string }) =>
    !!j && (!agents || agents.some((a) => a.id === j.provider && a.state === 'ready' && a.models.some(([m]) => m === j.model)))
  if (!jobs || !code?.here || !has(jobs.write) || !has(jobs.review) || !has(jobs.final) || (jobs.tests && !has(jobs.tests))) return null
  return { jobs, access: access ?? 'auto', shell: shell ?? code.shells[0].id, check: checks?.[code.dir!] ?? code.check }
}

/** Starts a step the way you set up the last one. Anything unsettled opens the setup instead. */
export async function startStep(planId: string, stepId: string) {
  const step = stepsOf(planId).find((s) => s.id === stepId)
  if (!desktop || !step) return void toast('That step isn’t in the plan any more')
  if (getRuns().runs.some((r) => live(r) && !r.quick && r.plan === planId))
    return void toast('Another step of this plan is still running', {
      description: 'Steps go in order, so each starts from what the last one finished.',
    })
  // It would start from code that doesn't have the last step in it.
  const away = getRuns().runs.find((r) => r.plan === planId && r.status === 'merged' && r.pull?.url && !r.pull.here)
  if (away)
    return void toast('The last step is only on GitHub so far', {
      description: 'Bring it into your code first, so this one can build on it.',
      action: { label: 'Bring it in', onClick: () => void attempt('It wasn’t brought in', () => desktop!.run('bring', away.id)) },
    })
  await findAgents()
  const usual = usualSetup()
  // An earlier try has work in it, so replacing that is a choice to make in the plan.
  if (!usual || lastRunOf(getRuns().runs, stepId)) return openSetup(planId, stepId)
  const goal = goalOf(planId)
  const drawing = await drawingOf(workOf(getState().docs, planId)).catch(() => null)
  await attempt('That step couldn’t start', () =>
    desktop!.run('start', null, {
      plan: planId,
      step: stepId,
      title: step.title,
      goal: step.words,
      kind: kindOf(step.title),
      risky: false,
      ...usual,
      notes: [aroundStep(planId, stepId), goal.words, drawing?.words && `What the drawing says\n${drawing.words}`]
        .filter(Boolean)
        .join('\n\n'),
      pictures: [...goal.pictures.map((p) => p.src), ...(drawing ? [drawing.src] : [])].slice(0, 8),
    }),
  )
}
export const kindOf = (title: string) => (/\b(fix|bug|broken|wrong|crash|error)/i.test(title) ? ('bug' as const) : ('feature' as const))

/** Merges a session. Keeping one of several attempts deletes the rest, so wherever it's asked from, that is agreed to first. */
export async function mergeRun(run: Run, sure = false) {
  const others = othersOf(getRuns().runs, run)
  if (others && !sure)
    return void toast(`Keep attempt ${run.attempt}?`, {
      id: `keep-${run.id}`,
      duration: 20_000,
      description: `It’s merged into ${run.on}, and the other ${others === 1 ? 'attempt is' : 'attempts are'} removed. This can’t be undone.`,
      action: { label: 'Merge this one', onClick: () => void mergeRun(run, true) },
    })
  const done = await attempt('It wasn’t merged', async () => (await desktop!.run('merge', run.id, others > 0), true))
  if (done) toast(`Merged into ${run.on}`, { description: others ? 'The other attempts are removed.' : 'The step’s boxes are ticked.' })
}

/** Sends your words to a session: an answer if it asked something, a request otherwise. */
export const tellSession = (run: Run, text: string) =>
  attempt('It wasn’t sent', async () => (await desktop!.run('tell', run.id, text), true))
/** Merged work is closed, and there's nothing to talk to once it's thrown away. */
export const canTell = (run: Run) => run.status !== 'merged' && run.status !== 'discarded'
/** Sends or keeps what you wrote, whichever you chose. A question always gets its answer. */
export async function giveFeedback(run: Run, text: string) {
  if (now.feedbackTo === 'session' || run.asking?.kind === 'question') return !!(await tellSession(run, text))
  keepFeedback(run, text)
  return true
}

/** Each session has one card in the chat. It moves to the bottom when there's something new to see. */
onRunNews((run, before) => {
  const { docs } = getState()
  if (!docs[run.plan] || run.status === 'discarded') return
  if (before && before.status !== 'merged' && run.status === 'merged') tickStep(run.plan, run.step)
  // Going back to work after you've answered isn't news.
  if (run.status === 'running' && getState().messages.some((m) => m.run === run.id)) return
  const work = workOf(docs, run.plan)
  // Said out loud only when you can't already see it.
  const { askOpen, view } = getState()
  const seen = (askOpen && chatHere(getState()) === work) || (view === 'sessions' && now.open === run.id)
  if (before && !seen && ['ready', 'failed', 'asking'].includes(run.status))
    toast(run.status === 'ready' ? 'Ready to look at' : run.status === 'asking' ? 'Waiting for you' : 'A step stopped early', {
      id: `run-${run.id}`,
      description: stepName(run),
      action: { label: 'Open', onClick: () => openSession(run) },
    })
  update((s) => ({
    messages: [...s.messages.filter((m) => m.run !== run.id), { id: uid(), from: 'blot', text: '', run: run.id, ...(work && { work }) }],
  }))
  if (before && run.status === 'merged' && before.status !== 'merged' && now.keepGoing && !run.pull?.url) {
    nameSteps(run.plan)
    const next = nextStep(run.plan)
    if (next) void startStep(run.plan, next.id)
  }
})

/* ---- Feedback you'd rather keep than send ---- */
export function keepFeedback(run: Run, text: string) {
  const { docs } = getState()
  const work = workOf(docs, run.plan)
  const known = (branches(docs).get(work) ?? []).find((d) => d.kind === 'page' && d.title === 'Feedback')
  const id = known?.id ?? createPage({ title: 'Feedback', ...(work && { parent: work }) })
  if (work) unfold(work)
  const body = new DOMParser().parseFromString(known?.html ?? '', 'text/html').body
  while (body.lastElementChild?.tagName === 'P' && !body.lastElementChild.textContent) body.lastElementChild.remove()
  const name = stepName(run)
  if ([...body.querySelectorAll('h3')].at(-1)?.textContent !== name)
    body.append(Object.assign(document.createElement('h3'), { textContent: name }))
  let list = body.lastElementChild
  if (!list?.matches('ul[data-type="taskList"]')) {
    list = body.appendChild(document.createElement('ul'))
    ;(list as HTMLElement).dataset.type = 'taskList'
  }
  const item = list.appendChild(document.createElement('li'))
  Object.assign(item.dataset, { type: 'taskItem', checked: 'false' })
  item.append(Object.assign(document.createElement('p'), { textContent: text }))
  update((s) => ({ docs: { ...s.docs, [id]: { ...s.docs[id], html: body.innerHTML, updated: Date.now() } }, synced: Date.now() }))
  toast('Kept in your feedback note', { action: { label: 'Open', onClick: () => openDoc(id) } })
}

/* ---- Talking to the lead ---- */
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
function planText(steps: PlanStep[], runs: Run[]) {
  return steps
    .map((s) => {
      const run = lastRunOf(runs, s.id)
      return `Step ${s.n}: ${s.title || '(no title)'} [${run ? STATUS[run.status] : s.finished ? 'ticked off by hand' : 'not started'}]\n${s.checks
        .filter((c) => c.text)
        .map((c) => `  - [${c.done ? 'x' : ' '}] ${c.text}`)
        .join('\n')}`
    })
    .join('\n')
}
function sessionText(steps: PlanStep[], runs: Run[]) {
  return steps
    .flatMap((s) => {
      const r = lastRunOf(runs, s.id)
      if (!r) return []
      const open = r.findings.filter((f) => f.state === 'open')
      return [
        [
          `Step ${s.n}: ${r.title} [${STATUS[r.status]}]`,
          r.did?.length && `Did: ${r.did.join(' ')}`,
          r.stages.prove?.note && `Checked by the app: ${r.stages.prove.note}`,
          r.files.length &&
            `Files changed: ${r.files
              .slice(0, 20)
              .map((f) => f.path)
              .join(', ')}`,
          open.length && `Problems still open: ${open.map((f) => f.title).join('; ')}`,
          r.asking && `Waiting because: ${r.asking.text}`,
          r.problem && `Stopped because: ${r.problem}`,
          r.heads_up && `For later steps: ${r.heads_up}`,
          r.talk?.length &&
            `Last messages:\n${r.talk
              .slice(-6)
              .map((t) => `  ${t.from === 'me' ? 'Person' : 'Session'}: ${clip(t.text, 600)}`)
              .join('\n')}`,
        ]
          .filter(Boolean)
          .join('\n'),
      ]
    })
    .join('\n\n')
}

/** Words that mean the drawing matters to this message, so its picture is worth sending. */
const ABOUT_DRAWING = /\b(draw|drawing|drew|diagram|sketch|box|boxes|arrow|arrows|map out|flow ?chart|canvas|excalidraw)/i
export async function askLead(message: string, context: Context[]) {
  if (!desktop || now.thinking !== null) return
  const work = chatHere(getState())
  const chat = chatSoFar(work)
  const about = context.map((c) => `- ${c.source?.quote ?? c.label}`).join('\n')
  say(work, { from: 'me', text: message, ...(context.length && { context }) })
  setLead({ thinking: work })
  const mine = {}
  asking = mine
  try {
    await findAgents()
    if (asking !== mine) return
    const job = noteJob(getRuns().agents, currentNoteJob() ?? undefined)
    if (!job) throw new Error('Sign in to Claude or Codex first. Press the model’s name below to see how.')
    const plan = work ? planOf(work) : undefined
    if (plan) nameSteps(plan.id)
    const { docs, tasks, decisions } = getState()
    const note = docs[work] ?? noteHere(getState())
    const { runs } = getRuns()
    const steps = plan ? stepsOf(plan.id) : []
    const kept = (x: { source?: { docId: string } }) => !!work && !!x.source && workOf(docs, x.source.docId) === work
    // Other notes inside this work, such as feedback, come along too.
    const inside = work ? (branches(docs).get(work) ?? []).filter((d) => d.kind === 'page') : []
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
      plan: plan ? `${plan.title}\n${planText(steps, runs)}\n\nEnd goal:\n${goalOf(plan.id).words}` : '',
      sessions: sessionText(steps, runs),
      chat,
      kept: [
        ...decisions.filter(kept).map((d) => `Decided: ${d.title}${d.why ? `. Why: ${d.why}` : ''}`),
        ...tasks.filter(kept).map((t) => `Task (${t.status}): ${t.title}`),
      ].join('\n'),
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
    const suggest: Suggestion[] = []
    if (answer.find.query) suggest.push({ id: uid(), state: 'open', kind: 'mobbin', ...answer.find })
    const at = (n: number) => steps[n - 1]
    const status = (n: number) => lastRunOf(runs, at(n)?.id ?? '')?.status
    if (plan) {
      for (const c of answer.changes) {
        // It's told not to, and can't: finished work stays as it is, and only real steps can be changed.
        if (c.kind !== 'add' && (!at(c.step) || status(c.step) === 'merged')) continue
        suggest.push({
          id: uid(),
          state: 'open',
          kind: 'plan',
          plan: plan.id,
          edit: c.kind,
          step: at(c.step)?.id ?? (c.step > steps.length ? (steps.at(-1)?.id ?? '') : ''),
          name: at(c.step)?.title ?? '',
          title: c.title,
          checks: c.checks,
          why: c.why,
        })
      }
      for (const t of answer.tell) {
        const run = lastRunOf(runs, at(t.step)?.id ?? '')
        if (run && run.status !== 'merged')
          suggest.push({ id: uid(), state: 'open', kind: 'tell', run: run.id, title: stepName(run), text: t.message })
      }
      const first = at(answer.start)
      if (first && status(answer.start) !== 'merged' && !runs.some((r) => live(r) && !r.quick && r.plan === plan.id))
        suggest.push({ id: uid(), state: 'open', kind: 'start', plan: plan.id, step: first.id })
    }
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
    setLead({ doing: 'Checking the drawing' })
    const now = mapOf(getState().drawings[work])
    const out = await drawingOf(work).catch(() => null)
    if (!out || asking !== mine) return
    const fix = await desktop
      .note('lead', { what: 'draw', job, title: '', text: '', message, drawing: now.text, pictures: [out.src] })
      .catch(() => null)
    if (fix && asking === mine && isDraw(fix)) await changeDrawing(work, id, fix, now.names)
  } catch (e) {
    if (asking === mine) say(work, { from: 'blot', text: why(e), failed: true })
  } finally {
    if (asking === mine) setLead({ thinking: null, doing: undefined })
  }
}
let asking: object | null = null
function drawn({ boxes, arrows, removed }: { boxes: number; arrows: number; removed: number }) {
  const some = (n: number, one: string, many: string) => n > 0 && `${n} ${n === 1 ? one : many}`
  const made = [some(boxes, 'box', 'boxes'), some(arrows, 'arrow', 'arrows')].filter(Boolean).join(' and ')
  return [made && `Drew ${made}`, removed > 0 && `took away ${removed}`].filter(Boolean).join(', ').replace(/^t/, 'T')
}
export function stopLead() {
  asking = null
  void desktop?.note('stop-lead')
  setLead({ thinking: null, doing: undefined })
}

/** Does something the lead suggested, now that you've said yes. */
export async function accept(m: Message, s: Suggestion) {
  const settle = (state: Suggestion['state']) =>
    update((st) => ({
      messages: st.messages.map((x) => (x.id === m.id ? { ...x, suggest: patchIn(x.suggest ?? [], s.id, { state }) } : x)),
    }))
  if (s.kind === 'start') {
    settle('done')
    return startStep(s.plan, s.step)
  }
  if (s.kind === 'mobbin') {
    settle('done')
    return openMobbin({ query: s.query, platform: s.platform, work: m.work })
  }
  if (s.kind === 'tell') {
    const run = getRuns().runs.find((r) => r.id === s.run)
    if (run && (await tellSession(run, s.text))) settle('done')
    return
  }
  const run = lastRunOf(getRuns().runs, s.step)
  if (!getState().docs[s.plan] || (s.step && !stepsOf(s.plan).some((x) => x.id === s.step)))
    return void toast('That step isn’t in the plan any more')
  if (s.edit === 'remove' && run && live(run)) return void toast('That step is still running', { description: 'Stop it first.' })
  const done =
    s.edit === 'add'
      ? addStep(s.plan, s.step, s.title, s.checks)
      : s.edit === 'change'
        ? changeStep(s.plan, s.step, s.title, s.checks)
        : removeStep(s.plan, s.step)
  if (!done) return
  settle('done')
  toast('Plan updated', {
    action: {
      label: 'Undo',
      onClick: () => {
        const doc = getState().docs[s.plan]
        if (!doc || doc.html !== done.after) return void toast('The plan has changed since, so it’s left as it is')
        update((st) => ({ docs: { ...st.docs, [s.plan]: { ...doc, html: done.before, updated: Date.now() } }, synced: Date.now() }))
        settle('open')
      },
    },
  })
}
export const refuse = (m: Message, s: Suggestion) =>
  update((st) => ({
    messages: st.messages.map((x) => (x.id === m.id ? { ...x, suggest: patchIn(x.suggest ?? [], s.id, { state: 'no' }) } : x)),
  }))
