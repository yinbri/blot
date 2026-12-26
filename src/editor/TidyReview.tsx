import { EditorContent, Mark, useEditor } from '@tiptap/react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { acceptReview, closeReview, type Review } from '@/lib/note-agent'
import type { Json } from '@/lib/tidy'
import { extensions } from './extensions'

/** New words in the comparison. It's never saved in a note. */
const Added = Mark.create({ name: 'added', renderHTML: () => ['ins', { 'data-added': '' }, 0] })
const VIEWS = [
  ['before', 'Before'],
  ['changes', 'Changes'],
  ['after', 'After'],
] as const

function Sheet({ content }: { content: string | Json }) {
  const editor = useEditor({
    extensions: [...extensions(''), Added],
    content,
    editable: false,
    editorProps: { attributes: { class: 'prose', 'aria-label': 'Suggested version' } },
  })
  return <EditorContent editor={editor} />
}

/** The tidied note in place of yours, until you pick one. */
export function TidyReview({ review, put }: { review: Review; put: (json: Json) => void }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('changes')
  const kept = Math.floor(review.kept * 100)
  return (
    <>
      <Sheet key={view} content={view === 'before' ? review.before : review[view]} />
      <div className="review-bar" role="region" aria-label="Cleaned up note">
        <div role="group" aria-label="Version">
          {VIEWS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <span>{kept === 100 ? 'All your words kept' : `${kept}% of your words kept`}</span>
        <Button variant="outline" size="sm" onClick={closeReview}>
          Keep mine
        </Button>
        <Button size="sm" onClick={() => acceptReview(review, put)}>
          Use this
        </Button>
      </div>
    </>
  )
}
