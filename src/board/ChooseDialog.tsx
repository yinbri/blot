import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Sheet } from '@/components/run/dialogs'
import { Button } from '@/components/ui/button'
import { useStore } from '@/lib/store'
import { putOn } from '@/lib/work'
import { Sketch } from '@/views/Sketch'
import { find, titleOf, pictureOf } from './find'

/** Picks things you've already kept for this piece of work's board. */
export function ChooseDialog({ open, onOpenChange, work }: { open: boolean; onOpenChange: (o: boolean) => void; work: string }) {
  const board = useStore((s) => s.board)
  const folders = useStore((s) => s.folders)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => {
    if (open) return
    setQuery('')
    setPicked([])
  }, [open])
  const left = board.filter((b) => !b.on?.includes(work))
  const items = find(left, folders, '', query, 'newest')
  const flip = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <Sheet
      wide
      open={open}
      onOpenChange={onOpenChange}
      title="From Inspiration"
      about="Pick what you want on this board. It stays in Inspiration too."
    >
      <div className="choose-body">
        <input
          className="choose-search"
          autoFocus
          aria-label="Search inspiration"
          placeholder="Search by name, tag or colour"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="choose">
          {items.map((b) => (
            <button key={b.id} aria-pressed={picked.includes(b.id)} title={titleOf(b)} aria-label={titleOf(b)} onClick={() => flip(b.id)}>
              {pictureOf(b) ? (
                <img src={pictureOf(b)} alt="" />
              ) : b.type === 'sketch' ? (
                <Sketch kind={b.sketch} />
              ) : (
                <span>{titleOf(b)}</span>
              )}
              {picked.includes(b.id) && (
                <i>
                  <Check />
                </i>
              )}
            </button>
          ))}
          {!items.length && <p>{left.length ? 'Nothing looks like that.' : 'Everything you’ve kept is already here.'}</p>}
        </div>
      </div>
      <footer>
        <Button
          disabled={!picked.length}
          onClick={() => {
            putOn(picked, work)
            onOpenChange(false)
          }}
        >
          {picked.length > 1 ? `Add ${picked.length}` : 'Add'}
        </Button>
      </footer>
    </Sheet>
  )
}
