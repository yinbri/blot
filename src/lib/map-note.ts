import { toast } from 'sonner'
import { changeDrawing } from './drawing'
import { drawOf, outlineOf, treeOf } from './mindmap'
import { getState, update } from './store'
import { isWork, workOf } from './tree'
import { uid } from './utils'
import { makeWork, openSide } from './work'

type Placed = { x: number; y: number; width: number; height: number; isDeleted?: boolean }

/**
 * Draws a note's headings and lists as a mind map in its work's drawing. Nothing is sent anywhere: the map is made
 * from the outline. It goes under whatever is already drawn, and can be undone from the chat.
 */
export async function mapNote(docId: string) {
  const doc = getState().docs[docId]
  if (!doc) return
  if (doc.kind === 'day') return void toast('Mind maps go in a note’s drawing', { description: 'Open a note, not a day in the journal.' })
  const lines = outlineOf(doc.html)
  if (!lines.length) return void toast('Nothing to map yet', { description: 'Give the note some headings or a list first.' })
  // A drawing belongs to a piece of work, so a loose note becomes one.
  if (!workOf(getState().docs, docId)) makeWork(docId)
  const { docs, drawings } = getState()
  const work = workOf(docs, docId)
  if (!work || !isWork(docs, work)) return
  const draw = drawOf(treeOf(doc.title, lines))
  const there = ((drawings[work]?.elements ?? []) as Placed[]).filter((e) => !e.isDeleted)
  const top = Math.min(...draw.boxes.map((b) => b.y))
  const under = there.length ? Math.max(...there.map((e) => e.y + e.height)) + 120 : 0
  const left = there.length ? Math.min(...there.map((e) => e.x)) : 0
  const boxes = draw.boxes.map((b) => ({ ...b, x: b.x + left, y: b.y - top + under }))
  const id = uid()
  const did = await changeDrawing(work, id, { ...draw, boxes }, new Map())
  if (!did) return void toast('The mind map couldn’t be drawn')
  const name = doc.title || 'Untitled'
  update((s) => ({
    askOpen: true,
    messages: [
      ...s.messages,
      { id: uid(), from: 'me', work, text: `Turn “${name}” into a mind map` },
      {
        id,
        from: 'blot',
        work,
        text: 'It’s in the drawing, made from the headings and lists in the note. Select a box and press Tab or Enter to grow it.',
        drew: `Drew a mind map of ${did.boxes} ${did.boxes === 1 ? 'box' : 'boxes'}`,
      },
    ],
  }))
  openSide(work, 'drawing')
}
