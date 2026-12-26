import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const uid = () => crypto.randomUUID().slice(0, 8)

/** Only http(s) links are ever opened; anything else pasted in is treated as text. */
export function safeUrl(text: string): URL | null {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

export const pad = (n: number) => String(n).padStart(2, '0')

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const fromDayKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** "now", "4m", "3h", "2d", then a date. */
export function ago(time: number) {
  const m = Math.floor((Date.now() - time) / 6e4)
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  if (m < 1440) return `${Math.floor(m / 60)}h`
  if (m < 10080) return `${Math.floor(m / 1440)}d`
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(time)
}
