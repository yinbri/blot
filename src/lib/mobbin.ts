import { useSyncExternalStore } from 'react'

type Ask = { query: string; platform: 'web' | 'ios'; work: string; folder: string }
let now: Ask | null = null
const listeners = new Set<() => void>()
const set = (next: Ask | null) => {
  now = next
  listeners.forEach((l) => l())
}
export const useMobbin = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => now,
  )
export const openMobbin = (ask: Partial<Ask>) => set({ query: '', platform: 'web', work: '', folder: '', ...ask })
export const closeMobbin = () => set(null)
