import { getRuns } from './runs'
import { isLive, openQuick, quickRuns } from './sessions'
import { go, openDay, openFolder, type State } from './store'
import { workHere } from './work'

/**
 * The app has three jobs, and the sidebar shows one at a time: writing, building with agents, and keeping track.
 * Inspiration sits on the rail with them and shares the writing sidebar. Which one you're in follows the page in front.
 */
export type Space = 'write' | 'build' | 'track' | 'board'

export const spaceOf = (s: State): Space =>
  s.view === 'tasks' || s.view === 'decisions' || s.view === 'council'
    ? 'track'
    : s.view === 'board'
      ? 'board'
      : s.view === 'session' || s.view === 'sessions' || s.view === 'plans' || workHere(s)
        ? 'build'
        : 'write'

/** Where each space starts. Build opens on whatever is working, or a new session. */
export function openSpace(space: Space) {
  if (space === 'write') return openDay()
  if (space === 'board') return openFolder('')
  if (space === 'track') return go('tasks')
  openQuick(quickRuns(getRuns().runs).find(isLive)?.id)
}
