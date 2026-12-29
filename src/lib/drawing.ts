import { getState, update } from './store'

export type Drawing = { elements: object[]; files: Record<string, object>; background: string; updated: number }
/** Changes to a drawing, as an agent gives them. Everything goes by short names, never by real ids. */
export type Draw = {
  boxes: { id: string; form: string; text: string; color: string; x: number; y: number; w: number; h: number }[]
  arrows: { from: string; to: string; text: string }[]
  remove: string[]
}
type Shape = {
  x: number
  y: number
  width: number
  height: number
  strokeColor?: string
  id: string
  type: string
  isDeleted?: boolean
  text?: string
  originalText?: string
  containerId?: string | null
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
}

/** What a drawing says, for an agent that reads better than it sees: which boxes there are and what leads to what. */
export function wordsIn({ elements }: Drawing) {
  const shapes = (elements as Shape[]).filter((e) => !e.isDeleted)
  const text = (e: Shape) => (e.originalText ?? e.text ?? '').replace(/\s+/g, ' ').trim()
  const label = (id?: string) => {
    const own = shapes.find((e) => e.id === id)
    return own?.type === 'text'
      ? text(own)
      : shapes
          .filter((e) => e.type === 'text' && e.containerId === id)
          .map(text)
          .join(' ')
  }
  const arrows = shapes.filter((e) => e.type === 'arrow' && (e.startBinding || e.endBinding))
  const joins = arrows.map(
    (a) =>
      `${label(a.startBinding?.elementId) || '(unnamed)'} → ${label(a.endBinding?.elementId) || '(unnamed)'}${label(a.id) ? `: ${label(a.id)}` : ''}`,
  )
  const loose = shapes
    .filter((e) => e.type === 'text' && !arrows.some((a) => a.id === e.containerId))
    .map(text)
    .filter(Boolean)
  return [...new Set([...joins, ...loose])].join('\n').slice(0, 6000)
}
export const drawingWords = (work: string) => {
  const drawing = getState().drawings[work]
  return drawing?.elements.length ? wordsIn(drawing) : ''
}

/** A picture of a piece of work's drawing, to go with a step. */
export async function drawingOf(work: string) {
  const drawing = getState().drawings[work]
  if (!drawing?.elements.length) return null
  const { picture } = await import('@/drawing/Editor')
  const blob = await picture(drawing)
  const src = await new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(String(reader.result))
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })
  return { src, words: wordsIn(drawing) }
}

/** The drawing as a list with places and short names, and which real shape each name stands for. */
export function mapOf(drawing: Drawing | undefined) {
  const names = new Map<string, string>()
  const shapes = ((drawing?.elements ?? []) as Shape[]).filter((e) => !e.isDeleted)
  const text = (e?: Shape) => (e?.originalText ?? e?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  const label = (id: string) => text(shapes.find((e) => e.type === 'text' && e.containerId === id))
  const known = new Map<string, string>()
  const name = (e: Shape, letter: string) => {
    const n = `${letter}${[...names.keys()].filter((k) => k[0] === letter).length + 1}`
    names.set(n, e.id)
    known.set(e.id, n)
    return n
  }
  const at = (e: Shape) => `at ${Math.round(e.x)},${Math.round(e.y)}, ${Math.round(e.width)} wide, ${Math.round(e.height)} high`
  const lines = shapes
    .filter((e) => ['rectangle', 'ellipse', 'diamond', 'image'].includes(e.type) || (e.type === 'text' && !e.containerId))
    .slice(0, 150)
    .map((e) =>
      e.type === 'text'
        ? `${name(e, 't')} text "${text(e)}" ${at(e)}`
        : `${name(e, e.type === 'image' ? 'p' : 'b')} ${e.type} "${label(e.id)}" ${at(e)}`,
    )
  const arrows = shapes
    .filter((e) => e.type === 'arrow')
    .slice(0, 150)
    .map(
      (e) =>
        `${name(e, 'a')} arrow from ${known.get(e.startBinding?.elementId ?? '') ?? 'nothing'} to ${known.get(e.endBinding?.elementId ?? '') ?? 'nothing'}${label(e.id) ? ` "${label(e.id)}"` : ''}`,
    )
  return { names, text: [...lines, ...arrows].join('\n') }
}

/** Drawings open on screen, which have to be told about changes they didn't make. */
export const openDrawings = new Map<string, { flush: () => void; show: (d: Drawing, fit?: boolean) => void }>()
/** Saves a drawing changed from outside the editor, and shows it there if it's open. `fit` moves the view to show all of it. */
export const putDrawing = (work: string, drawing: Drawing, fit = true) => {
  update((s) => ({ drawings: { ...s.drawings, [work]: drawing } }))
  openDrawings.get(work)?.show(drawing, fit)
}
const put = putDrawing
/** Real changes only: opening a drawing can touch its time without touching the drawing. */
const print = (d?: Drawing) =>
  ((d?.elements ?? []) as (Shape & { version?: number })[])
    .filter((e) => !e.isDeleted)
    .map((e) => `${e.id} ${Math.round(e.x)} ${Math.round(e.y)} ${Math.round(e.width)} ${e.strokeColor} ${e.text ?? ''}`)
    .sort()
    .join('|')
/** As they were before Blot drew, for as long as the app is open. */
const undo = new Map<string, { work: string; before: Drawing | undefined; after: string }>()
export const canUndraw = (message: string) => undo.has(message)

export const isDraw = (d?: Draw) => !!d && d.boxes.length + d.arrows.length + d.remove.length > 0
export async function changeDrawing(work: string, message: string, draw: Draw, names: Map<string, string>) {
  const { applyDraw } = await import('@/drawing/edit')
  openDrawings.get(work)?.flush()
  const now = getState().drawings[work]
  const { drawing: next, did } = await applyDraw(now, draw, names)
  if (!did.boxes && !did.arrows && !did.removed) return null
  put(work, next)
  undo.set(message, { work, before: undo.has(message) ? undo.get(message)!.before : now, after: print(next) })
  return did
}
/** False if you've drawn since, because putting it back would lose that. */
export function undraw(message: string) {
  const was = undo.get(message)
  if (!was) return false
  openDrawings.get(was.work)?.flush()
  if (print(getState().drawings[was.work]) !== was.after) return false
  put(
    was.work,
    was.before ? { ...was.before, updated: Date.now() } : { elements: [], files: {}, background: '#ffffff', updated: Date.now() },
  )
  undo.delete(message)
  return true
}
