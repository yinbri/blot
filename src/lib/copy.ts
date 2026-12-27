import { getState } from './store'
import { dayKey } from './utils'

/** Everything you made, as one file the desktop app can bring in. */
export function saveCopy() {
  const { docs, board, folders, tasks, decisions, messages, councils } = getState()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ workspace: 1, docs, board, folders, tasks, decisions, messages, councils })], { type: 'application/json' }),
  )
  const link = Object.assign(document.createElement('a'), { href: url, download: `blot-${dayKey()}.json` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
