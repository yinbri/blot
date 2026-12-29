/**
 * Mind maps: a note's headings and lists as a tree, and where each box of a tree goes. No agent is asked; the same
 * note always gives the same map.
 */
export type Line = { depth: number; text: string }
export type Branch = { text: string; kids: Branch[] }
/** A box with its size, for placing. */
export type Sized = { id: string; w: number; h: number; kids: Sized[] }
export type MapDraw = {
  boxes: { id: string; form: string; text: string; color: string; x: number; y: number; w: number; h: number }[]
  arrows: { from: string; to: string; text: string }[]
  remove: string[]
}

const MOST = 60
const clip = (text: string) => (text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text)

/** Lines with depths, as a tree under the note's title. A line deeper than the one before sits inside it. */
export function treeOf(title: string, lines: Line[]): Branch {
  const root: Branch = { text: clip(title.trim() || 'Untitled'), kids: [] }
  const open: { depth: number; at: Branch }[] = [{ depth: 0, at: root }]
  let made = 1
  for (const line of lines) {
    const text = clip(line.text.replace(/\s+/g, ' ').trim())
    if (!text || made >= MOST) continue
    const depth = Math.max(1, line.depth)
    while (open.length > 1 && open[open.length - 1].depth >= depth) open.pop()
    const branch: Branch = { text, kids: [] }
    open[open.length - 1].at.kids.push(branch)
    open.push({ depth, at: branch })
    made++
  }
  return root
}

/** A note's headings and list items, in order. Paragraphs are left out: a map is its outline. */
export function outlineOf(html: string): Line[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  const lines: Line[] = []
  let under = 0
  const own = (li: Element) =>
    [...li.childNodes]
      .filter((n) => !(n instanceof Element && ['UL', 'OL'].includes(n.tagName)))
      .map((n) => (n instanceof Element && n.querySelector('ul, ol') ? '' : (n.textContent ?? '')))
      .join(' ')
  const list = (el: Element, depth: number) => {
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue
      lines.push({ depth, text: own(li) })
      for (const inner of li.querySelectorAll(':scope > ul, :scope > ol, :scope > div > ul, :scope > div > ol')) list(inner, depth + 1)
    }
  }
  const walk = (el: Element) => {
    for (const child of el.children) {
      const heading = /^H([1-4])$/.exec(child.tagName)
      if (heading) {
        under = Number(heading[1])
        lines.push({ depth: under, text: child.textContent ?? '' })
      } else if (child.tagName === 'UL' || child.tagName === 'OL') list(child, under + 1)
      else if (child.tagName === 'SECTION' || child.tagName === 'DIV') walk(child)
    }
  }
  walk(body)
  return lines
}

const GAP_X = 72
const GAP_Y = 20
/** How much room a box and everything under it takes, top to bottom. */
const tall = (n: Sized): number => Math.max(n.h, n.kids.reduce((sum, k) => sum + tall(k), 0) + GAP_Y * Math.max(0, n.kids.length - 1))

/**
 * Where every box goes: children in a column to the right of their parent, each parent level with the middle of
 * its children. The root stays where it is told, so a map that is redrawn doesn't jump.
 */
export function place(root: Sized, at = { x: 0, y: 0 }) {
  const where = new Map<string, { x: number; y: number }>()
  const put = (n: Sized, x: number, top: number) => {
    const room = tall(n)
    where.set(n.id, { x, y: Math.round(top + room / 2 - n.h / 2) })
    let y = top + (room - (n.kids.reduce((sum, k) => sum + tall(k), 0) + GAP_Y * Math.max(0, n.kids.length - 1))) / 2
    for (const k of n.kids) {
      put(k, x + n.w + GAP_X, y)
      y += tall(k) + GAP_Y
    }
  }
  put(root, at.x, at.y - tall(root) / 2 + root.h / 2)
  return where
}

/** A box big enough for its words, which wrap inside it. */
export function sizeFor(text: string) {
  const w = Math.min(220, Math.max(120, 36 + text.length * 9))
  const rows = Math.max(1, Math.ceil((text.length * 9) / (w - 28)))
  return { w, h: Math.max(48, 22 + rows * 23) }
}

const COLOURS = ['purple', 'blue', 'plain']
/** A tree as boxes and arrows, ready to be drawn. */
export function drawOf(tree: Branch): MapDraw {
  const draw: MapDraw = { boxes: [], arrows: [], remove: [] }
  const texts = new Map<string, { text: string; depth: number }>()
  let n = 0
  const size = (b: Branch, depth: number, parent?: string): Sized => {
    const id = `m${++n}`
    texts.set(id, { text: b.text, depth })
    if (parent) draw.arrows.push({ from: parent, to: id, text: '' })
    return { id, ...sizeFor(b.text), kids: b.kids.map((k) => size(k, depth + 1, id)) }
  }
  const root = size(tree, 0)
  const where = place(root)
  const add = (s: Sized) => {
    const { text, depth } = texts.get(s.id)!
    draw.boxes.push({ id: s.id, form: 'rectangle', text, color: COLOURS[Math.min(depth, 2)], ...where.get(s.id)!, w: s.w, h: s.h })
    s.kids.forEach(add)
  }
  add(root)
  return draw
}
