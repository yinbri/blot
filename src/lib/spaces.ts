import { go, openDay, openFolder, type State } from './store'

/**
 * The app has two jobs, and the sidebar shows one at a time: writing and keeping track.
 * Inspiration sits on the rail with them and shares the writing sidebar. Which one you're in follows the page in front.
 */
export type Space = 'write' | 'track' | 'board'

export const spaceOf = (s: State): Space => (s.view === 'tasks' ? 'track' : s.view === 'board' ? 'board' : 'write')

/** Where each space starts. */
export function openSpace(space: Space) {
  if (space === 'write') return openDay()
  if (space === 'board') return openFolder('')
  go('tasks')
}
