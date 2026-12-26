import { colorName } from '@/lib/image'
import type { BoardItem, BoardSort, Folder } from '@/lib/store'
import { safeUrl } from '@/lib/utils'
import { SKETCH_SIZE } from '@/views/Sketch'

export const titleOf = (item: BoardItem) =>
  item.text || (item.type === 'link' ? (safeUrl(item.url)?.hostname ?? 'Link') : item.type === 'note' ? 'Empty note' : 'Untitled')
/** The picture on it: your own, or the one taken of a link. */
export const pictureOf = (item: BoardItem) => (item.type === 'image' || item.type === 'link' ? item.src : undefined)
export const kindOf = (item: BoardItem) => ({ note: 'Note', link: 'Link', image: 'Image', sketch: 'Drawing' })[item.type]

/** Every word must appear somewhere: title, notes, tags, folder, link or colour. */
export function find(board: BoardItem[], folders: Folder[], folder: string, query: string, sort: BoardSort) {
  const names = new Map(folders.map((f) => [f.id, f.name]))
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = board.filter((item) => {
    if (folder && item.folder !== folder) return false
    if (!terms.length) return true
    const text = [
      item.text,
      item.about,
      kindOf(item),
      names.get(item.folder ?? ''),
      item.type === 'link' && [item.url, item.said, item.by].join(' '),
      ...(item.tags ?? []),
      ...(item.colors ?? []).flatMap((c) => [c, colorName(c)]),
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((t) => text.includes(t))
  })
  if (sort === 'name') return hits.sort((a, b) => titleOf(a).localeCompare(titleOf(b)))
  return hits.sort((a, b) => ((b.added ?? 0) - (a.added ?? 0)) * (sort === 'newest' ? 1 : -1))
}

/** Roughly how tall a card will be next to its width, to keep the columns level. */
function shape(item: BoardItem) {
  const size = item.type === 'sketch' ? SKETCH_SIZE[item.sketch] : item.size
  if (size) return size[1] / size[0]
  if (item.type === 'image') return 0.75
  return item.type === 'link' ? 0.62 : 0.3 + Math.ceil(item.text.length / 16) * 0.13
}

/** Reads left to right like a page: each card goes to whichever column is shortest. */
export function columns(items: BoardItem[], count: number) {
  const cols = Array.from({ length: count }, () => ({ height: 0, items: [] as BoardItem[] }))
  for (const item of items) {
    const next = cols.reduce((a, b) => (b.height < a.height - 0.01 ? b : a))
    next.items.push(item)
    next.height += shape(item) + 0.06
  }
  return cols.map((c) => c.items)
}
