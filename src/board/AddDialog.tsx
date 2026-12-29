import { Download, Globe, Search, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { lookUp } from '@/lib/links'
import { openMobbin } from '@/lib/mobbin'
import { readPicture, type Picture } from '@/lib/image'
import { addToBoard } from '@/lib/store'
import { safeUrl } from '@/lib/utils'
import { FolderPicker } from './FolderPicker'
import { ImportDialog } from './ImportDialog'

export type Shot = Picture & { name: string }

/** Reads whatever images are in a drop, paste or file picker, and says which ones it couldn't. */
export async function readShots(files: Iterable<File>): Promise<Shot[]> {
  const shots: Shot[] = []
  for (const f of files) {
    if (!f.type.startsWith('image/')) toast(`${f.name} isn’t an image`)
    else
      try {
        const name = /^image\.\w+$/i.test(f.name) ? '' : f.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ')
        shots.push({ ...(await readPicture(f)), name })
      } catch {
        toast(`Couldn’t read ${f.name}`)
      }
  }
  return shots
}

export const fromShots = (shots: Shot[], folder: string, at?: { x: number; y: number }) =>
  shots.map(({ name, ...picture }, i) => ({
    type: 'image' as const,
    w: 280,
    text: name,
    folder: folder || undefined,
    ...picture,
    ...(at && { x: at.x + i * 32, y: at.y + i * 32 }),
  }))

export function fromText(raw: string, folder: string, at?: { x: number; y: number }) {
  const text = raw.trim()
  const url = safeUrl(text)
  const place = { folder: folder || undefined, ...at }
  return url
    ? { type: 'link' as const, w: 240, url: url.href, text: '', ...place }
    : { type: 'note' as const, w: 220, text: text.slice(0, 2000), ...place }
}

export function AddDialog({
  open,
  onOpenChange,
  folder,
  work,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  folder: string
  work?: string
}) {
  const [bringing, setBringing] = useState(false)
  return (
    <>
      <ImportDialog open={bringing} onOpenChange={setBringing} folder={folder} />
      <Dialog.Root open={open} onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim scrim-blur" />
          <Dialog.Content className="add-box" aria-describedby={undefined}>
            <Form
              folder={folder}
              work={work}
              onDone={() => onOpenChange(false)}
              onImport={() => (onOpenChange(false), setBringing(true))}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

function Form({ folder, work, onDone, onImport }: { folder: string; work?: string; onDone: () => void; onImport: () => void }) {
  const [shots, setShots] = useState<Shot[]>([])
  const [text, setText] = useState('')
  const [into, setInto] = useState(folder)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  /** Whether Blot's browser holds any sign-ins. */
  const [signed, setSigned] = useState(false)
  useEffect(() => void desktop?.browser('state').then(setSigned, () => {}), [])
  const count = shots.length + (text.trim() ? 1 : 0)
  const take = async (files: Iterable<File>) => {
    const more = await readShots(files)
    setShots((s) => [...s, ...more])
  }
  const save = () => {
    if (!count) return
    const ids = addToBoard(
      [...fromShots(shots, into), ...(text.trim() ? [fromText(text, into)] : [])].map((x) => ({ ...x, ...(work && { on: [work] }) })),
    )
    void lookUp(ids)
    onDone()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onPaste={(e) => {
        const files = [...e.clipboardData.files]
        if (!files.length) return
        e.preventDefault()
        void take(files)
      }}
    >
      <header>
        <Dialog.Title>{work ? 'Add to this board' : 'Add to Inspiration'}</Dialog.Title>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" aria-label="Close">
            <X />
          </Button>
        </Dialog.Close>
      </header>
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
          const dropped = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
          if (e.dataTransfer.files.length) void take([...e.dataTransfer.files])
          else if (dropped) setText(dropped)
        }}
      >
        <strong>Choose images</strong> or drop them here
      </button>
      {shots.length > 0 && (
        <ul className="shots">
          {shots.map((s, i) => (
            <li key={i}>
              <img src={s.src} alt={s.name || 'Image to add'} />
              <button
                type="button"
                aria-label={`Leave out ${s.name || 'image'}`}
                onClick={() => setShots((all) => all.filter((x) => x !== s))}
              >
                <X />
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        autoFocus
        rows={1}
        aria-label="Link or note"
        value={text}
        placeholder="Or paste a link from X, Instagram, Pinterest or anywhere, or write a note"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            save()
          }
        }}
      />
      <div className="field-row">
        <span>Put it in</span>
        <FolderPicker value={into} onPick={setInto} />
      </div>
      {desktop && (
        <div className="field-row">
          <span>Find app screens</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onDone()
              openMobbin({ work: work ?? '', folder: into })
            }}
          >
            <Search /> Search Mobbin
          </Button>
        </div>
      )}
      {!work && (
        <div className="field-row">
          <span>Saved posts</span>
          <Button type="button" variant="outline" size="sm" onClick={onImport}>
            <Download /> Bring in from Instagram or TikTok
          </Button>
        </div>
      )}
      {desktop && (
        <div className="field-row">
          <span>Sign-ins</span>
          <div className="field-tools">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const url = safeUrl(text.trim())?.href
                void desktop!.browser('open', url).then(
                  () => setSigned(true),
                  (e: Error) => toast(e.message),
                )
              }}
            >
              <Globe /> Open Blot’s browser
            </Button>
            {signed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  void desktop!.browser('forget').then(() => (setSigned(false), toast('Signed out everywhere in Blot’s browser')))
                }
              >
                Sign out everywhere
              </Button>
            )}
          </div>
          <p className="field-help">
            For posts on X, Instagram or TikTok that only show when you’re signed in. Sign in there yourself, once. Blot never sees your
            password, and saves a link from that site the way you’d see it.
          </p>
        </div>
      )}
      <footer>
        <Dialog.Close asChild>
          <Button variant="ghost">Cancel</Button>
        </Dialog.Close>
        <Button type="submit" disabled={!count}>
          {count > 1 ? `Add ${count} items` : 'Add'}
        </Button>
      </footer>
      <input
        ref={file}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void take([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </form>
  )
}
