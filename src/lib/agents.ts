import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { desktop } from './desktop'

/** The agents Blot can talk through, and the code folder a project goes with. */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Job = { provider: string; model: string; effort: Effort }
export type Agent = { id: string; name: string; state: 'ready' | 'signed-out' | 'missing'; models: [string, string][] }
export type Code = {
  dir?: string
  name?: string
  branch?: string
  here?: boolean
  /** Code folders used lately, newest first. */
  recent?: { dir: string; name: string; here: boolean }[]
}

type State = {
  agents: Agent[] | null
  code: Code | null
  openers: { id: string; name: string }[]
}
let state: State = { agents: null, code: null, openers: [] }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const useAgents = <T>(pick: (s: State) => T) => useSyncExternalStore(subscribe, () => pick(state))
export const getAgents = () => state

/** Shows what went wrong without Electron's own words in front. */
export const why = (e: unknown) => String((e as Error)?.message ?? e).replace(/^.*?Error: /, '')
export async function attempt<T>(title: string, work: () => Promise<T>) {
  try {
    return await work()
  } catch (e) {
    toast.error(title, { description: why(e) })
  }
}

if (desktop) {
  void desktop.code().then(
    (code) => set({ code }),
    () => {},
  )
  void desktop.openers().then(
    (openers) => set({ openers }),
    () => {},
  )
}

/** Model names from last time, so they read well before the agents are asked for. */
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
export const pickCode = () => attempt('That folder can’t be used', async () => set({ code: await desktop!.code(true) }))
/** Back to a folder used before. */
export const chooseCode = (dir: string) => attempt('That folder can’t be used', async () => set({ code: await desktop!.code(dir) }))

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

/** The model you last picked for notes. Kept beside whatever else was saved under this name before. */
const LAST = 'workspace/run-setup'
type Setup = { note?: Job }
export const lastSetup = (): Setup => {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? '{}') as Setup
  } catch {
    return {}
  }
}
export const keepSetup = (s: Setup) => localStorage.setItem(LAST, JSON.stringify({ ...lastSetup(), ...s }))
