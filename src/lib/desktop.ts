import type { Doc, State } from './store'
import type { Agent, Code, Job } from './agents'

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
type Lists = Pick<State, 'board' | 'folders' | 'drawings' | 'tasks' | 'decisions' | 'messages'>
export type Content = Lists & { docs: Record<string, Doc> }
export type Changes = Partial<Lists> & { docs: Doc[]; gone: string[]; view: Partial<State> }
export type ProjectAction = 'open' | 'import' | 'show' | 'switch' | 'format'
export type Loaded = {
  /** Which project this window opened, so its saves can't land in another. */
  token: string
  name: string
  recent: { dir: string; name: string }[]
  content: Content | null
  /** Whether this project keeps its notes as markdown files. */
  markdown?: boolean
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
  openers: () => Promise<{ id: string; name: string }[]>
  /** The commands that let your own Claude Code or Codex read this project's notes. You run them, not Blot. */
  connect: () => Promise<{ name: string; claude: string; codex: string }>
  /** Opens the code folder itself in one of `openers`. */
  openCode: (id: string) => Promise<void>
  dictate: () => Promise<void>
  /** A link's title, words and picture. Pages open in a window of their own that isn't signed in to anything. */
  link: (url: string, more?: { phone?: boolean }) => Promise<LinkInfo>
  /** Every project you've opened, read from its folder: open tasks, latest notes, latest saves. */
  overview: () => Promise<Overview[]>
  /** Blot's own browser, which you sign in to yourself. Gives whether it holds any sign-ins. */
  browser: (action: 'state' | 'open' | 'forget', url?: string) => Promise<boolean>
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
      action: 'lead',
      ask: NoteAsk & {
        what: 'lead'
        kept: string
        chat: string
        message: string
        pictures: string[]
        drawing: string
        files: string
      },
    ): Promise<{
      reply: string
      keep: string[]
      find: { query: string; platform: 'web' | 'ios' }
      draw: Draw
    }>
    /** A second look at what it drew, with a picture of how it came out. */
    (action: 'lead', ask: NoteAsk & { what: 'draw'; message: string; drawing: string; pictures: string[] }): Promise<Draw>
    (action: 'stop' | 'stop-lead'): Promise<void>
  }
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

/** One project on the dashboard. */
export type Overview = {
  dir: string
  name: string
  current: boolean
  counts: { open: number; done: number; notes: number; saved: number }
  tasks: { id: string; title: string; status: 'doing' | 'next' | 'idea'; n?: number; priority?: string }[]
  notes: { id: string; kind: 'day' | 'page' | 'plan'; title: string; updated: number }[]
  saved: { id: string; type: 'link' | 'image' | 'note'; title: string; site?: string; thumb?: string }[]
}
