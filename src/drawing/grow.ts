import { openDrawings, putDrawing, type Draw } from '@/lib/drawing'
import { place, sizeFor, type Sized } from '@/lib/mindmap'
import { getState } from '@/lib/store'
import { applyDraw } from './edit'

type El = {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  isDeleted?: boolean
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
}
const BOXES = ['rectangle', 'ellipse', 'diamond']
export const NEW_IDEA = 'New idea'

const read = (work: string) => {
  openDrawings.get(work)?.flush()
  const drawing = getState().drawings[work]
  const els = ((drawing?.elements ?? []) as El[]).filter((e) => !e.isDeleted)
  const boxes = new Map(els.filter((e) => BOXES.includes(e.type)).map((e) => [e.id, e]))
  const up = new Map<string, string>()
  const down = new Map<string, string[]>()
  for (const a of els) {
    const [from, to] = [a.startBinding?.elementId, a.endBinding?.elementId]
    if (a.type !== 'arrow' || !from || !to || from === to || !boxes.has(from) || !boxes.has(to) || up.has(to)) continue
    up.set(to, from)
    down.set(from, [...(down.get(from) ?? []), to])
  }
  return { drawing, boxes, up, down }
}

/** Whether a box has a box it grew from, so Enter can add one beside it. */
export const hasParent = (work: string, id: string) => read(work).up.has(id)
export const isBox = (work: string, id: string) => read(work).boxes.has(id)

/**
 * Adds a box to a mind map: under the one given, or beside it. Every box in that map is then put back in its
 * place, so nothing has to be moved by hand. Gives the new box's id, or null when there is nowhere to add it.
 */
export async function grow(work: string, id: string, how: 'child' | 'sibling') {
  const { drawing, boxes, up, down } = read(work)
  const parent = how === 'child' ? id : up.get(id)
  if (!drawing || !parent || !boxes.has(parent) || !boxes.has(id)) return null
  // Up to the top of this map. A loop of arrows stops where it started.
  let root = parent
  for (const seen = new Set([root]); up.has(root) && !seen.has(up.get(root)!); seen.add(root)) root = up.get(root)!
  const ADD = '+new'
  const seen = new Set<string>()
  const size = (at: string): Sized => {
    seen.add(at)
    const box = boxes.get(at)!
    const kids = (down.get(at) ?? [])
      .filter((k) => !seen.has(k))
      .sort((a, b) => boxes.get(a)!.y - boxes.get(b)!.y)
      .map(size)
    if (at === parent) {
      const fresh = { id: ADD, ...sizeFor(NEW_IDEA), kids: [] }
      const after = how === 'sibling' ? kids.findIndex((k) => k.id === id) : kids.length - 1
      kids.splice(after + 1, 0, fresh)
    }
    return { id: at, w: box.width, h: box.height, kids }
  }
  const top = boxes.get(root)!
  const tree = size(root)
  const where = place(tree, { x: top.x, y: top.y })
  const names = new Map([...seen].map((k) => [k, k]))
  const draw: Draw = { boxes: [], arrows: [{ from: parent, to: ADD, text: '' }], remove: [] }
  for (const [name, at] of where) {
    const old = boxes.get(name)
    if (!old) draw.boxes.push({ id: ADD, form: 'rectangle', text: NEW_IDEA, color: 'plain', ...at, ...sizeFor(NEW_IDEA) })
    else if (Math.abs(old.x - at.x) > 1 || Math.abs(old.y - at.y) > 1)
      draw.boxes.push({ id: name, form: old.type, text: '', color: '', ...at, w: old.width, h: old.height })
  }
  const { drawing: next } = await applyDraw(drawing, draw, names)
  const made = (next.elements as El[]).find((e) => BOXES.includes(e.type) && !boxes.has(e.id))
  if (!made) return null
  putDrawing(work, next, false)
  return made.id
}

/** Gives a box its words, keeping its place and colour. */
export async function rename(work: string, id: string, text: string) {
  const { drawing, boxes } = read(work)
  const box = boxes.get(id)
  if (!drawing || !box || !text.trim()) return
  const size = sizeFor(text.trim())
  const { drawing: next } = await applyDraw(
    drawing,
    {
      boxes: [{ id, form: box.type, text: text.trim(), color: '', x: box.x, y: box.y, w: size.w, h: Math.max(box.height, size.h) }],
      arrows: [],
      remove: [],
    },
    new Map([[id, id]]),
  )
  putDrawing(work, next, false)
}
