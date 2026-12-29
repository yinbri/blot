import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { readSaved, type SavedFile } from '@/lib/import-saved'
import { addToBoard, getState } from '@/lib/store'
import { FolderPicker } from './FolderPicker'

const MOST = 20_000_000
const day = (ms?: number) => (ms ? new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(ms) : '')

/**
 * Brings in the posts you saved on Instagram or TikTok, from the file they give you when you ask for your own
 * data. Only the links and captions come in. No picture is fetched here: opening that many posts at once is the
 * kind of thing those sites lock accounts for, so each one's picture is taken when you ask for it.
 */
export function ImportDialog({ open, onOpenChange, folder }: { open: boolean; onOpenChange: (o: boolean) => void; folder: string }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim scrim-blur" />
        <Dialog.Content className="add-box import-box" aria-describedby={undefined}>
          <Form folder={folder} onDone={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Form({ folder, onDone }: { folder: string; onDone: () => void }) {
  const [found, setFound] = useState<SavedFile | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [into, setInto] = useState(folder)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const have = new Set(getState().board.flatMap((b) => (b.type === 'link' ? [b.url.replace(/[/?#]+$/, '')] : [])))
  const isNew = (url: string) => !have.has(url.replace(/[/?#]+$/, ''))

  const take = async (f?: File) => {
    if (!f) return
    if (f.size > MOST)
      return void toast('That file is too big', { description: 'Choose the saved posts file on its own, not the whole download.' })
    try {
      const got = readSaved(await f.text(), f.name)
      setFound(got)
      setPicked(new Set(got.posts.filter((p) => isNew(p.url)).map((p) => p.url)))
    } catch (e) {
      toast('Couldn’t use that file', { description: (e as Error).message })
    }
  }
  const save = () => {
    if (!found || !picked.size) return
    const posts = found.posts.filter((p) => picked.has(p.url))
    addToBoard(
      posts.map((p) => ({
        type: 'link' as const,
        w: 240,
        url: p.url,
        text: p.title,
        ...(p.by && { by: p.by }),
        tags: [found.from],
        folder: into || undefined,
      })),
    )
    toast(`${posts.length} ${posts.length === 1 ? 'post' : 'posts'} from ${found.from} added`, {
      description: 'They’re saved as links. Open one and choose New picture to get its picture.',
    })
    onDone()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <header>
        <Dialog.Title>Bring in saved posts</Dialog.Title>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" aria-label="Close">
            <X />
          </Button>
        </Dialog.Close>
      </header>
      {!found ? (
        <>
          <button
            type="button"
            className="drop"
            data-over={over || undefined}
            onClick={() => file.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              void take(e.dataTransfer.files[0])
            }}
          >
            <strong>Choose the file</strong> or drop it here
          </button>
          <ol className="import-how">
            <li>
              <strong>Instagram:</strong> in Accounts Centre, ask to download your information and pick Saved. In the download, the file is{' '}
              <code>saved_posts.json</code> in the <code>saved</code> folder.
            </li>
            <li>
              <strong>TikTok:</strong> in Settings, ask to download your data as JSON. The file is <code>user_data_tiktok.json</code>.
            </li>
            <li>
              Both take a while to arrive. The file stays on this computer: Blot reads the links and captions out of it and nothing else.
            </li>
          </ol>
        </>
      ) : (
        <>
          <p className="import-count">
            {found.posts.length} saved {found.posts.length === 1 ? 'post' : 'posts'} from {found.from}
            {found.posts.length > 0 && (
              <button type="button" onClick={() => setPicked(picked.size ? new Set() : new Set(found.posts.map((p) => p.url)))}>
                {picked.size ? 'Untick all' : 'Tick all'}
              </button>
            )}
          </p>
          <ul className="import-list">
            {found.posts.map((p) => (
              <li key={p.url}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.has(p.url)}
                    onChange={(e) => {
                      const next = new Set(picked)
                      if (e.target.checked) next.add(p.url)
                      else next.delete(p.url)
                      setPicked(next)
                    }}
                  />
                  <span>
                    <strong>{p.title}</strong>
                    <small>
                      {[p.by, day(p.saved), !isNew(p.url) && 'already saved'].filter(Boolean).join(' · ') || new URL(p.url).pathname}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="field-row">
            <span>Put them in</span>
            <FolderPicker value={into} onPick={setInto} />
          </div>
        </>
      )}
      <footer>
        {found && (
          <Button type="button" variant="ghost" onClick={() => setFound(null)}>
            Another file
          </Button>
        )}
        <Dialog.Close asChild>
          <Button variant="ghost">Cancel</Button>
        </Dialog.Close>
        <Button type="submit" disabled={!found || !picked.size}>
          {picked.size ? `Add ${picked.size}` : 'Add'}
        </Button>
      </footer>
      <input ref={file} type="file" accept=".json,.html,.htm,.txt" hidden onChange={(e) => void take(e.target.files?.[0])} />
    </form>
  )
}
