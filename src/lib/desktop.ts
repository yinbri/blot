import type { Doc, PersonaId, Said, State, Verdict } from './store'
import type { Agent, Code, Job, QuickAsk, Role, Run, RunAsk } from './runs'

import type { Draw } from './drawing'
import type { Tidied } from './tidy'

export type LinkInfo = {
  site: string
  title: string
  said: string
  by: string
  picture?: Uint8Array
  issue?: { title: string; body: string; closed: boolean; labels: string[] }
}
export type Screen = { id: string; app: string; url: string; image: string; small: string }
type NoteAsk = { job: Job; title: string; text: string; board?: string; again?: boolean }
type Heard = { position: string; text: string }
/** `turn` is whose question this is, so that turn can be stopped without stopping another council's. */
type CouncilAsk = { turn: string; job: Job; question: string; earlier?: string; decided?: string; about?: string }
type Lists = Pick<State, 'board' | 'folders' | 'drawings' | 'tasks' | 'decisions' | 'messages' | 'councils'>
export type Content = Lists & { docs: Record<string, Doc> }
export type Changes = Partial<Lists> & { docs: Doc[]; gone: string[]; view: Partial<State> }
export type ProjectAction = 'open' | 'import' | 'show' | 'switch'
export type Loaded = {
  /** Which project this window opened, so its saves can't land in another. */
  token: string
  name: string
  recent: { dir: string; name: string }[]
  content: Content | null
  missing: number
  /** Why it couldn't be opened. */
  problem: string
  view: Partial<State>
  examples: boolean
}
type Desktop = {
  platform: string
  load: () => Promise<Loaded>
  save: (token: string, changes: Changes) => Promise<void>
  /** Waits for the disk, for the moment a window closes. Returns what went wrong, if anything. */
  saveNow: (token: string, changes: Changes) => string
  project: (action: ProjectAction, dir?: string) => Promise<void>
  paint: (theme: State['theme']) => void
  /** Which agents are installed and signed in. Takes a few seconds. */
  agents: () => Promise<Agent[]>
  /** The code folder: as it is, after asking for one (true), or one used before (its path). */
  code: (pick?: boolean | string) => Promise<Code>
  branches: () => Promise<string[]>
  openers: () => Promise<{ id: string; name: string }[]>
  /** The commands that let your own Claude Code or Codex read this project's notes. You run them, not Blot. */
  connect: () => Promise<{ name: string; claude: string; codex: string }>
  /** Opens the code folder itself in one of `openers`. */
  openCode: (id: string) => Promise<void>
  dictate: () => Promise<void>
  rules: (next?: string) => Promise<string>
  runs: () => Promise<Run[]>
  run: {
    (action: 'start', id: null, ask: RunAsk | QuickAsk): Promise<Run>
    (action: 'answer', id: string, more: { value: 'continue' | 'enough' | 'stop'; job?: Job; role?: Role }): Promise<void>
    (action: 'tell', id: string, text: string): Promise<void>
    /** Another model of the session's own agent, from its next turn. */
    (action: 'model', id: string, job: Job): Promise<void>
    (action: 'diff', id: string): Promise<string>
    (action: 'tree', id: string): Promise<string[]>
    (action: 'file', id: string, path: string): Promise<{ text: string; binary?: boolean; cut?: boolean }>
    /** Merging one of several attempts removes the others, so that has to be said. */
    (action: 'merge', id: string, sure?: boolean): Promise<void>
    /** `hand` opens a terminal in the session's folder with its conversation picked up in the agent's own program. */
    (action: 'discard' | 'undo' | 'push' | 'pull-news' | 'bring' | 'hand', id: string): Promise<void>
    (action: 'shot', id: string, n: number): Promise<Uint8Array | null>
    (action: 'draft', id: string, job: Job): Promise<void>
    (action: 'open-pull', id: string, words: { title: string; body: string }): Promise<void>
    (action: 'open', id: string, where: string): Promise<void>
  }
  /** A link's title, words and picture. Pages open in a window of their own that isn't signed in to anything. */
  link: (url: string, more?: { phone?: boolean }) => Promise<LinkInfo>
  mobbin: {
    (action: 'state' | 'connect' | 'cancel' | 'forget'): Promise<boolean>
    (action: 'search', ask: { query: string; platform: 'web' | 'ios' }): Promise<{ screens: Screen[]; notice: string }>
    (action: 'picture', url: string): Promise<Uint8Array>
  }
  note: {
    (action: 'ask', ask: NoteAsk & { what: 'tidy' }): Promise<{ blocks: Tidied[] }>
    (
      action: 'ask',
      ask: NoteAsk & { what: 'feedback' },
    ): Promise<{ summary: string; items: { kind: 'question' | 'gap' | 'risk' | 'idea'; text: string; quote: string }[] }>
    (
      action: 'ask',
      ask: NoteAsk & { what: 'plan' },
    ): Promise<{
      title: string
      summary: string
      steps: { title: string; checks: string[] }[]
      goal: string[]
      testing: string[]
      questions: string[]
    }>
    (
      action: 'lead',
      ask: NoteAsk & {
        what: 'lead'
        plan: string
        sessions: string
        kept: string
        chat: string
        message: string
        pictures: string[]
        drawing: string
        files: string
      },
    ): Promise<{
      reply: string
      start: number
      tell: { step: number; message: string }[]
      changes: { kind: 'add' | 'change' | 'remove'; step: number; title: string; checks: string[]; why: string }[]
      keep: string[]
      find: { query: string; platform: 'web' | 'ios' }
      draw: Draw
    }>
    /** A second look at what it drew, with a picture of how it came out. */
    (action: 'lead', ask: NoteAsk & { what: 'draw'; message: string; drawing: string; pictures: string[] }): Promise<Draw>
    (action: 'stop' | 'stop-lead'): Promise<void>
  }
  /** One seat of a council, asked one thing. Several can be asked at once, and 'stop' stops those of one turn. */
  council: {
    (action: 'ask', ask: CouncilAsk & { what: 'opinion'; persona: PersonaId }): Promise<Pick<Said, 'position' | 'text' | 'mind'>>
    (
      action: 'ask',
      ask: CouncilAsk & { what: 'rebuttal'; persona: PersonaId; mine: Heard; others: (Heard & { who: string })[] },
    ): Promise<Required<Pick<Said, 'position' | 'text' | 'moved' | 'agrees' | 'disputes'>>>
    (
      action: 'ask',
      ask: CouncilAsk & { what: 'verdict'; first: (Heard & { who: string })[]; others: (Heard & { who: string })[] },
    ): Promise<Verdict>
    (action: 'stop', turn: string): Promise<void>
  }
  /** A run with only the part of its log that's new, and where in the log that part starts. */
  onRun: (fn: (run: Run, from?: number) => void) => void
  onMenu: (fn: (action: ProjectAction) => void) => void
  /** What your own agent, working outside Blot, was seen doing or asks to change. */
  onOutside: (
    fn: (news: {
      seen?: { who: string; did: string; at: number }
      change?: { id: string; action: string; args: Record<string, unknown>; who: string }
    }) => void,
  ) => void
  outsideDone: (id: string, result: { done: string; problem: string }) => Promise<void>
}
declare global {
  interface Window {
    desktop?: Desktop
  }
}

/** The desktop app, or undefined in a browser. */
export const desktop = window.desktop
const apple = desktop ? desktop.platform === 'darwin' : /Mac|iP(hone|ad)/.test(navigator.userAgent)

/** Shortcut names for this computer: ⇧⌘S on a Mac, Ctrl+Shift+S elsewhere. */
export const keys = (mac: string) => (apple ? mac : mac.replace('⇧⌘', 'Ctrl+Shift+').replace('⌘', 'Ctrl+'))
