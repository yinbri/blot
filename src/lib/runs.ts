import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { desktop } from './desktop'

export type Role = 'write' | 'tests' | 'review' | 'final' | 'pull'
/** A tester of its own is a choice, and the pull request is picked when you ask for one. */
export type Jobs = Record<'write' | 'review' | 'final', Job> & { tests?: Job; pull?: Job }
export type Pull = {
  repo: string
  base: string
  commit: string
  title: string
  body: string
  concerns: string[]
  fits: boolean
  check: 'none' | 'passes' | 'fails'
  extra: string[]
  secrets: string[]
  url: string
  closed?: boolean
  here?: boolean
}
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Job = { provider: string; model: string; effort: Effort }
export type Kind = 'bug' | 'feature' | 'small'
export type Access = 'ask' | 'auto' | 'own' | 'full'
export type Agent = { id: string; name: string; state: 'ready' | 'signed-out' | 'missing'; models: [string, string][] }
export type Code = {
  dir?: string
  name?: string
  branch?: string
  here?: boolean
  check: string
  shells: { id: string; name: string }[]
  boxed: boolean
  /** Code folders used lately, newest first. */
  recent?: { dir: string; name: string; here: boolean }[]
}
export type Finding = {
  id: number
  round: number
  by: Role
  state: 'open' | 'fixed' | 'aside' | 'unproven'
  title: string
  command: string
  expected: string
  got: string
  output: string
  why?: string
}
export type StageName = 'reproduce' | 'write' | 'tests' | 'review' | 'final' | 'prove' | 'pull'
export type RunAsk = {
  plan: string
  step: string
  title: string
  goal: string
  notes: string
  pictures: string[]
  check: string
  shell: string
  kind: Kind
  risky: boolean
  access: Access
  jobs: Jobs
  /** One of a few attempts at the same step, started together. */
  group?: string
  attempt?: number
  of?: number
}
/** A session started without a plan, with your message as its goal: one agent, or a team that checks each other. */
export type QuickAsk = {
  quick: true
  title: string
  goal: string
  pictures?: string[]
  shell: string
  access: Access
  /** The branch to start from, when it isn't the one the folder is on. */
  from?: string
  inplace?: boolean
  /** With a reviewer it's a team; a tester joins when there's a check to run. */
  check?: string
  jobs: { write: Job; review?: Job; tests?: Job; final?: Job }
}
export type Doing = { kind: 'command' | 'edit' | 'read' | 'look' | 'note' | 'find' | 'tool'; text: string }
/**
 * One line of what a session did. A line with a `kind` is something starting; one with `end` and the same `id` is
 * that thing finishing. Its own words are `said`, and a subagent it started is `agent`. `by` is the subagent that did it.
 */
export type LogLine = {
  at: number
  id?: string
  kind?: Doing['kind'] | 'said' | 'agent'
  text?: string
  role?: Role
  by?: string
  end?: 'ok' | 'failed' | 'denied'
  out?: string
}
/** A helper an agent started for part of its job. Codex's are `hidden`: it says they ran, and nothing more. */
export type Subagent = {
  id: string
  role: Role
  by?: string
  at: number
  ended?: number
  status: 'working' | 'done' | 'failed' | 'stopped'
  title?: string
  type?: string
  prompt?: string
  result?: string
  steps?: number
  tokens?: number
  background?: boolean
  hidden?: boolean
}
/** Tokens read fresh, read again from its cache, and written, with the cost when the tool gives one. */
export type Usage = { provider: string; in: number; cached: number; out: number; cost: number }
export type Run = Pick<RunAsk, 'plan' | 'step' | 'title' | 'check' | 'kind' | 'risky' | 'access' | 'jobs'> & {
  id: string
  /** Started without a plan, so it's nobody's step. */
  quick?: boolean
  /** One of a few attempts at the same step: which set it belongs to, which one it is, and out of how many. */
  group?: string
  attempt?: number
  of?: number
  status: 'running' | 'asking' | 'ready' | 'stopped' | 'failed' | 'merged' | 'discarded'
  round: number
  stages: Partial<Record<StageName, { state: 'working' | 'done' | 'failed' | 'skipped' | 'stopped'; note: string }>>
  findings: Finding[]
  files: { path: string; added: number; removed: number }[]
  doing: Doing | null
  /** Everything it did, in order. Sessions from before this was kept have none. */
  log?: LogLine[]
  agents?: Subagent[]
  usage?: Partial<Record<Role, Usage>>
  /** Each stretch of work, from when it started until it stopped. */
  turns?: { at: number; ended?: number }[]
  asking: { kind: 'retry' | 'look' | 'rounds' | 'baseline' | 'command' | 'question'; role?: Role; text: string; output?: string } | null
  notes: string[]
  /** What you and the session have said to each other. */
  talk?: { from: 'me' | 'session'; text: string; at: number }[]
  /** What it did, in its own words, and anything later steps should know. */
  did?: string[]
  heads_up?: string
  shots?: { n: number; by: Role; url: string }[]
  pull?: Pull | null
  /** The last commit of the finished work. */
  head?: string
  /** Kept so it can be picked up again. */
  saved?: object
  rule: string
  branch: string
  /** The code folder it started in. */
  repo?: string
  /** Something else was merged after it started, so it was checked against code that has since moved on. */
  behind?: boolean
  /** Carried on in the agent's own app, so what Blot proved may no longer be what's there. */
  handed?: 'claude' | 'codex'
  /** It works in that folder itself, not a copy. Each turn that changed something can be taken back, newest first. */
  inplace?: boolean
  steps?: { from: string; to: string }[]
  on?: string
  problem?: string
  clean?: boolean
  started: number
  ended?: number
}

type State = {
  runs: Run[]
  agents: Agent[] | null
  code: Code | null
  openers: { id: string; name: string }[]
  /** The branch the next session starts from, when it isn't the one the folder is on. */
  from: string
  /** The next session works in your folder itself, not a copy (Worktree off). */
  inplace: boolean
}
const INPLACE = 'blot:session-inplace'
let state: State = { runs: [], agents: null, code: null, openers: [], from: '', inplace: localStorage.getItem(INPLACE) === '1' }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useRuns = <T>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state))
export const getRuns = () => state

/** Shows what went wrong without Electron's own words in front. */
export const why = (e: unknown) => String((e as Error)?.message ?? e).replace(/^.*?Error: /, '')
export async function attempt<T>(title: string, work: () => Promise<T>) {
  try {
    return await work()
  } catch (e) {
    toast.error(title, { description: why(e) })
  }
}

const place = (run: Run) => (list: Run[]) =>
  list.some((r) => r.id === run.id) ? list.map((r) => (r.id === run.id ? run : r)) : [...list, run]
/** A run you've just started, in case its first news hasn't arrived yet. */
export const knowRun = (run: Run) => state.runs.some((r) => r.id === run.id) || set({ runs: place(run)(state.runs) })
/** Told whenever a session needs you, ends or is merged. */
const watchers = new Set<(run: Run, before?: Run) => void>()
export const onRunNews = (fn: (run: Run, before?: Run) => void) => void watchers.add(fn)
if (desktop) {
  void desktop.runs().then(
    (runs) => set({ runs }),
    () => {},
  )
  void desktop.code().then(
    (code) => set({ code }),
    () => {},
  )
  void desktop.openers().then(
    (openers) => set({ openers }),
    () => {},
  )
  desktop.onRun((news, from = 0) => {
    const before = state.runs.find((r) => r.id === news.id)
    const had = before?.log ?? []
    // News that starts past what's here means something was missed, so everything is asked for again.
    if (from > had.length) return void desktop!.runs().then((runs) => set({ runs }))
    const run = { ...news, log: from ? [...had.slice(0, from), ...(news.log ?? [])] : news.log }
    set({ runs: place(run)(state.runs) })
    if (before?.status !== run.status || before.asking?.text !== run.asking?.text) watchers.forEach((w) => w(run, before))
  })
}

/** Model names from last time, so old runs read well before the agents are asked for. */
const NAMES = 'workspace/model-names'
const names = (() => {
  try {
    return JSON.parse(localStorage.getItem(NAMES) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
})()

let looking: Promise<void> | null = null
/** Asked for only when someone is about to use an agent, because it starts each tool. */
export const findAgents = (again = false) => {
  if (!desktop || (state.agents && !again)) return Promise.resolve()
  return (looking ??= desktop
    .agents()
    .then(
      (agents) => {
        set({ agents })
        localStorage.setItem(NAMES, JSON.stringify(Object.fromEntries(agents.flatMap((a) => a.models))))
      },
      () => set({ agents: [] }),
    )
    .finally(() => (looking = null)))
}
/** The branch can change in a terminal while this is open. */
export const refreshCode = () =>
  void desktop?.code().then(
    (code) => set({ code }),
    () => {},
  )
export const pickCode = () => attempt('That folder can’t be used', async () => set({ code: await desktop!.code(true), from: '' }))
/** Back to a folder used before. */
export const chooseCode = (dir: string) =>
  attempt('That folder can’t be used', async () => set({ code: await desktop!.code(dir), from: '' }))
export const startFrom = (branch: string) => set({ from: branch === state.code?.branch ? '' : branch })
/** Worktree on: a copy of its own. Off: your folder itself, where a branch can't be chosen. */
export const setInPlace = (inplace: boolean) => {
  localStorage.setItem(INPLACE, inplace ? '1' : '0')
  set({ inplace, ...(inplace && { from: '' }) })
}

/** Starts with each company's model in the job it suits, skipping any you don't have. */
const WISH: Record<Role, [string, string | null, Effort][]> = {
  write: [
    ['claude', 'opus', 'medium'],
    ['codex', null, 'medium'],
    ['gemini', null, 'medium'],
  ],
  review: [
    ['gemini', null, 'medium'],
    ['codex', null, 'low'],
    ['claude', 'sonnet', 'medium'],
  ],
  tests: [
    ['codex', null, 'medium'],
    ['gemini', null, 'medium'],
    ['claude', 'sonnet', 'medium'],
  ],
  pull: [
    ['codex', null, 'medium'],
    ['claude', 'sonnet', 'medium'],
    ['gemini', null, 'medium'],
  ],
  final: [
    ['codex', null, 'high'],
    ['gemini', null, 'high'],
    ['claude', 'opus', 'high'],
  ],
}
export function usualJobs(agents: Agent[]): Record<Role, Job> {
  const pick = (role: Role): Job => {
    for (const [provider, model, effort] of WISH[role]) {
      const agent = agents.find((a) => a.id === provider && a.state === 'ready')
      const chosen = model ?? agent?.models[0]?.[0]
      if (agent && chosen) return { provider, model: chosen, effort }
    }
    return { provider: 'claude', model: 'opus', effort: 'medium' }
  }
  return { write: pick('write'), tests: pick('tests'), review: pick('review'), final: pick('final'), pull: pick('pull') }
}
/** As many as can work at once, and so as many attempts as one step can have. */
export const MOST = 3
/** Who writes each attempt: the one you picked, then your other agents, so the attempts really are different. */
export function writersFor(agents: Agent[] | null, write: Job, n: number): Job[] {
  const others = (agents ?? [])
    .filter((a) => a.state === 'ready' && a.id !== write.provider && a.models.length)
    .map((a) => ({ provider: a.id, model: WISH.write.find(([p]) => p === a.id)?.[1] ?? a.models[0][0], effort: write.effort }))
  const all = [write, ...others]
  return Array.from({ length: n }, (_, i) => all[i % all.length])
}
/** One attempt's team. Whoever writes it is never also the one who reviews it, when there's someone else to. */
export function attemptJobs(jobs: Jobs, write: Job): Jobs {
  const other = [jobs.review, jobs.final, jobs.write, jobs.tests].find((j) => j && j.provider !== write.provider)
  return { ...jobs, write, ...(jobs.review.provider === write.provider && other && { review: other }) }
}
/** Notes need a good reader more than a deep thinker, and it answers sooner. Only tools that can be kept away from your files. */
export const NOTE_AGENTS = ['claude', 'codex']
export function noteJob(agents: Agent[] | null, wanted?: Job): Job | null {
  const ready = agents?.filter((a) => a.state === 'ready' && NOTE_AGENTS.includes(a.id))
  if (!ready) return wanted ?? { provider: 'claude', model: 'sonnet', effort: 'medium' }
  if (wanted && ready.some((a) => a.id === wanted.provider && a.models.some(([m]) => m === wanted.model))) return wanted
  const agent = ready.find((a) => a.id === 'claude') ?? ready[0]
  const model = agent?.id === 'claude' ? 'sonnet' : agent?.models[0]?.[0]
  return agent && model ? { provider: agent.id, model, effort: agent.id === 'claude' ? 'medium' : 'low' } : null
}
export const modelName = (agents: Agent[] | null, job: Job) =>
  agents?.find((a) => a.id === job.provider)?.models.find(([id]) => id === job.model)?.[1] ??
  names[job.model] ??
  (job.provider === 'claude' ? `Claude ${job.model[0].toUpperCase()}${job.model.slice(1)}` : job.model)
export const EFFORTS: [Effort, string][] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['xhigh', 'Extra high'],
  ['max', 'Max'],
]
export const effortName = (e: Effort) => EFFORTS.find(([id]) => id === e)![1]

/** How you last set things up, for the next step. */
const LAST = 'workspace/run-setup'
type Setup = {
  /** The command that checks each code folder. */ checks?: Record<string, string>
  note?: Job
  pull?: Job
  jobs?: Jobs
  access?: Access
  shell?: string
}
export const lastSetup = (): Setup => {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST) ?? '{}') as Setup
    // Full access, or your own setup, is a choice for one step, never a habit.
    return { ...saved, access: saved.access === 'full' || saved.access === 'own' ? 'auto' : saved.access }
  } catch {
    return {}
  }
}
export const keepSetup = (s: Setup) => localStorage.setItem(LAST, JSON.stringify({ ...lastSetup(), ...s }))
