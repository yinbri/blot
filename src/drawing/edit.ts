import { convertToExcalidrawElements, exportToCanvas, restoreElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Draw, Drawing } from '@/lib/drawing'

type El = ExcalidrawElement & {
  text?: string
  originalText?: string
  containerId?: string | null
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
}
type Skeletons = Parameters<typeof convertToExcalidrawElements>[0]
type Box = { x: number; y: number; width: number; height: number; type: string }

const PAINT: Record<string, [string, string]> = {
  plain: ['transparent', '#1e1e1e'],
  gray: ['#e9ecef', '#1e1e1e'],
  red: ['#ffc9c9', '#e03131'],
  orange: ['#ffd8a8', '#e8590c'],
  yellow: ['#ffec99', '#f08c00'],
  green: ['#b2f2bb', '#2f9e44'],
  blue: ['#a5d8ff', '#1971c2'],
  purple: ['#d0bfff', '#6741d9'],
}
const BOXES = ['rectangle', 'ellipse', 'diamond', 'text']
const make = (skeleton: object) =>
  convertToExcalidrawElements([skeleton] as unknown as Skeletons, { regenerateIds: false }) as unknown as El[]

/** Where a line from the middle of a box towards a point leaves the box, with a little air. */
function edge(b: Box, to: { x: number; y: number }) {
  const [a, h] = [b.width / 2 + 6, b.height / 2 + 6]
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  const [dx, dy] = [to.x - c.x, to.y - c.y]
  if (!dx && !dy) return c
  const t =
    b.type === 'ellipse'
      ? 1 / Math.hypot(dx / a, dy / h)
      : b.type === 'diamond'
        ? 1 / (Math.abs(dx) / a + Math.abs(dy) / h)
        : Math.min(a / Math.abs(dx), h / Math.abs(dy))
  return { x: c.x + dx * t, y: c.y + dy * t }
}
/** Making a picture is the only way to have Excalidraw load its font while no drawing is open. */
async function loadFont(text: string) {
  const elements = restoreElements(
    [
      { type: 'text', id: 'font', x: 0, y: 0, width: 10, height: 25, fontSize: 20, fontFamily: 5, text, originalText: text },
    ] as unknown as ExcalidrawElement[],
    null,
  )
  await exportToCanvas({ elements: elements as Parameters<typeof exportToCanvas>[0]['elements'], files: null })
}
/** Whether a line passes through a box, not counting one that only brushes its edge. */
function crosses(b: Box, a: { x: number; y: number }, z: { x: number; y: number }) {
  let [from, to] = [0, 1]
  for (const [start, by, low, high] of [
    [a.x, z.x - a.x, b.x + 4, b.x + b.width - 4],
    [a.y, z.y - a.y, b.y + 4, b.y + b.height - 4],
  ]) {
    if (!by) {
      if (start < low || start > high) return false
      continue
    }
    const [p, q] = [(low - start) / by, (high - start) / by]
    from = Math.max(from, Math.min(p, q))
    to = Math.min(to, Math.max(p, q))
  }
  return from < to
}
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Makes the changes on a copy. Ids it doesn't know are ignored, and only plain shapes and words are ever made. */
export async function applyDraw(
  before: Drawing | undefined,
  draw: Draw,
  names: Map<string, string>,
): Promise<{ drawing: Drawing; did: { boxes: number; arrows: number; removed: number } }> {
  // Words are measured to fit their boxes, so the font has to be there first.
  await loadFont([...draw.boxes, ...draw.arrows].map((x) => x.text).join(' ') || ' ').catch(() => {})
  let els = ((before?.elements ?? []) as unknown as El[]).filter((e) => !e.isDeleted)
  const find = (id?: string | null) => els.find((e) => e.id === id)
  const real = new Map(names)
  const labelOf = (id: string) => els.find((e) => e.type === 'text' && e.containerId === id)
  const said = (e?: El) => e?.originalText ?? e?.text ?? ''
  const drop = (id: string) => (els = els.filter((e) => e.id !== id && e.containerId !== id))
  const ends = (e: El) => [e.startBinding?.elementId, e.endBinding?.elementId]
  const arrows = () => els.filter((e) => e.type === 'arrow')

  const did = { boxes: 0, arrows: 0, removed: 0 }
  for (const name of draw.remove) {
    const id = names.get(name)
    if (!id || !find(id)) continue
    arrows()
      .filter((a) => ends(a).includes(id))
      .forEach((a) => drop(a.id))
    drop(id)
    did.removed++
  }

  const moved = new Set<string>()
  for (const b of draw.boxes) {
    const old = find(real.get(b.id))
    // Gone since it was asked, or something that isn't a box, such as a picture.
    if ((names.has(b.id) && !old) || (old && !BOXES.includes(old.type))) continue
    const id = old?.id ?? crypto.randomUUID()
    real.set(b.id, id)
    const text = b.text || (old?.type === 'text' ? said(old) : said(old && labelOf(old.id)))
    const [fill, stroke] = PAINT[b.color] ?? (old ? [old.backgroundColor, old.strokeColor] : PAINT.plain)
    const at = old ? els.indexOf(old) : els.length
    const base = {
      id,
      x: b.x,
      y: b.y,
      strokeColor: stroke,
      roughness: old?.roughness ?? 1,
      strokeWidth: old?.strokeWidth ?? 2,
      fillStyle: old?.fillStyle ?? 'solid',
    }
    const type = BOXES.includes(b.form) ? b.form : 'rectangle'
    if (type === 'text' && !text) continue
    const made = make(
      type === 'text'
        ? { ...base, type, text, fontSize: 20 }
        : {
            ...base,
            type,
            width: b.w,
            height: b.h,
            backgroundColor: fill,
            ...(type === 'rectangle' && { roundness: { type: 3 } }),
            ...(text && { label: { text, fontSize: 18, strokeColor: stroke } }),
          },
    )
    const held = (old?.boundElements ?? []).filter((x) => x.type === 'arrow')
    const next = made.map((e) =>
      e.id === id ? { ...e, version: (old?.version ?? 0) + 1, boundElements: [...(e.boundElements ?? []), ...held] } : e,
    ) as El[]
    if (old) drop(id)
    els.splice(Math.min(at, els.length), 0, ...next)
    moved.add(id)
    did.boxes++
  }

  const join = (from: El, to: El, text: string, old?: El) => {
    let [a, z] = [edge(from, middle(to)), edge(to, middle(from))]
    // An arrow that skips a box goes round it: over the top of a row, or to the right of a column.
    const over = els.filter((e) => e !== from && e !== to && ['rectangle', 'ellipse', 'diamond'].includes(e.type) && crosses(e, a, z))
    let via: { x: number; y: number } | undefined
    if (over.length) {
      const [mid, room] = [{ x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 }, 60 * over.length]
      via =
        Math.abs(z.x - a.x) >= Math.abs(z.y - a.y)
          ? { x: mid.x, y: Math.min(...over.map((e) => e.y)) - room }
          : { x: Math.max(...over.map((e) => e.x + e.width)) + room, y: mid.y }
      ;[a, z] = [edge(from, via), edge(to, via)]
    }
    const id = old?.id ?? crypto.randomUUID()
    const made = make({
      type: 'arrow',
      id,
      x: a.x,
      y: a.y,
      width: z.x - a.x,
      height: z.y - a.y,
      points: [[0, 0], ...(via ? [[via.x - a.x, via.y - a.y]] : []), [z.x - a.x, z.y - a.y]],
      strokeColor: old?.strokeColor ?? '#1e1e1e',
      strokeWidth: old?.strokeWidth ?? 2,
      roughness: old?.roughness ?? 1,
      endArrowhead: 'arrow',
      ...(via && { roundness: { type: 2 } }),
      ...(text && { label: { text, fontSize: 16 } }),
    })
    if (old) drop(id)
    els.push(
      ...(made.map((e) =>
        e.id === id
          ? {
              ...e,
              version: (old?.version ?? 0) + 1,
              startBinding: { elementId: from.id, focus: 0, gap: 6 },
              endBinding: { elementId: to.id, focus: 0, gap: 6 },
            }
          : e,
      ) as El[]),
    )
    els = els.map((e) =>
      (e.id === from.id || e.id === to.id) && !e.boundElements?.some((x) => x.id === id)
        ? ({ ...e, version: e.version + 1, boundElements: [...(e.boundElements ?? []), { id, type: 'arrow' }] } as El)
        : e,
    )
  }
  // Arrows follow the boxes they were joined to.
  for (const a of arrows()) {
    const [from, to] = ends(a).map(find)
    if (from && to && (moved.has(from.id) || moved.has(to.id))) join(from, to, said(labelOf(a.id)), a)
  }
  for (const l of draw.arrows) {
    const [from, to] = [find(real.get(l.from)), find(real.get(l.to))]
    if (!from || !to || from === to || !BOXES.includes(from.type) || !BOXES.includes(to.type)) continue
    join(
      from,
      to,
      l.text,
      arrows().find((a) => ends(a)[0] === from.id && ends(a)[1] === to.id),
    )
    did.arrows++
  }
  const elements = restoreElements(els.slice(0, 3000) as ExcalidrawElement[], null, { repairBindings: true })
  return {
    drawing: {
      elements: elements as unknown as object[],
      files: before?.files ?? {},
      background: before?.background ?? '#ffffff',
      updated: Date.now(),
    },
    did,
  }
}
