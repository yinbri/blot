import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  Copy,
  Download,
  MessageCircle,
  Monitor,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { lookUp, useLooking } from '@/lib/links'
import { palette } from '@/lib/image'
import { addContext, fileInto, patchIn, removeFromBoard, update, useStore, type BoardItem } from '@/lib/store'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { WorkIcon } from '@/components/icons'
import { openSide, putOn, worksIn } from '@/lib/work'
import { safeUrl } from '@/lib/utils'
import { SKETCH_SIZE, Sketch } from '@/views/Sketch'
import { FolderPicker } from './FolderPicker'
import { kindOf, pictureOf, titleOf } from './find'

const save = (id: string, patch: Partial<BoardItem>) => update((s) => ({ board: patchIn(s.board, id, patch) }))
const bytes = (src: string) => {
  const n = (src.length - src.indexOf(',')) * 0.75
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`
}

function Swatch({ hex }: { hex: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1400)
    return () => clearTimeout(t)
  }, [copied])
  return (
    <button
      type="button"
      className="swatch press"
      onClick={() =>
        void navigator.clipboard.writeText(hex.toUpperCase()).then(
          () => setCopied(true),
          () => toast('Couldn’t copy that'),
        )
      }
      aria-label={copied ? 'Copied' : `Copy ${hex.toUpperCase()}`}
    >
      <i style={{ background: hex }}>{copied && <Check />}</i>
      <code>{copied ? 'Copied' : hex.slice(1).toUpperCase()}</code>
    </button>
  )
}

function Tags({ item }: { item: BoardItem }) {
  const [draft, setDraft] = useState('')
  const tags = item.tags ?? []
  const add = () => {
    const tag = draft.trim().replace(/^#/, '').toLowerCase()
    if (tag && !tags.includes(tag)) save(item.id, { tags: [...tags, tag] })
    setDraft('')
  }
  return (
    <div className="tags">
      {tags.map((t) => (
        <span key={t} className="tag">
          {t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => save(item.id, { tags: tags.filter((x) => x !== t) })}>
            <X />
          </button>
        </span>
      ))}
      <input
        value={draft}
        aria-label="Add a tag"
        placeholder={tags.length ? 'Add' : 'Add a tag'}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
            e.preventDefault()
            add()
          }
          if (e.key === 'Backspace' && !draft && tags.length) save(item.id, { tags: tags.slice(0, -1) })
        }}
      />
    </div>
  )
}

/** The pieces of work whose boards it's on. */
function UsedIn({ item }: { item: BoardItem }) {
  const docs = useStore((s) => s.docs)
  const works = worksIn(docs)
  const on = works.filter((d) => item.on?.includes(d.id))
  const off = works.filter((d) => !d.finished && !item.on?.includes(d.id))
  return (
    <div className="tags">
      {on.map((d) => (
        <span key={d.id} className="tag">
          <button
            type="button"
            className="tag-name"
            onClick={() => {
              update({ boardOpen: null })
              openSide(d.id, 'refs')
            }}
          >
            {d.title || 'Untitled'}
          </button>
          <button
            type="button"
            aria-label={`Take off the board for ${d.title || 'Untitled'}`}
            onClick={() => save(item.id, { on: item.on?.filter((w) => w !== d.id) })}
          >
            <X />
          </button>
        </span>
      ))}
      {off.length > 0 ? (
        <Menu>
          <MenuTrigger className="tag-add press">Add to work</MenuTrigger>
          <MenuContent align="start">
            {off.map((d) => (
              <MenuItem key={d.id} onSelect={() => putOn([item.id], d.id, true)}>
                {d.icon ? <i className="emoji">{d.icon}</i> : <WorkIcon />} <span className="menu-name">{d.title || 'Untitled'}</span>
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      ) : (
        !on.length && <span className="tag-none">No work yet</span>
      )}
    </div>
  )
}

/** Opens one reference large, with everything known about it beside it. Arrow keys move through the grid. */
export function Viewer({ items }: { items: BoardItem[] }) {
  const id = useStore((s) => s.boardOpen)
  const item = useStore((s) => s.board.find((b) => b.id === s.boardOpen))
  const from = useRef<string | null>(null)
  useEffect(() => {
    if (id) from.current = id
  }, [id])
  const at = items.findIndex((b) => b.id === id)
  const step = (by: number) => {
    const next = items[at + by]
    if (next && at >= 0) update({ boardOpen: next.id })
  }
  return (
    <Dialog.Root open={!!item} onOpenChange={(o) => !o && update({ boardOpen: null })}>
      <Dialog.Portal>
        <Dialog.Content
          className="viewer"
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            document.querySelector<HTMLElement>(`[data-card="${CSS.escape(from.current ?? '')}"] .card-open`)?.focus()
          }}
          onKeyDown={(e) => {
            if ((e.target as HTMLElement).matches('input, textarea') || document.querySelector('[role=menu]')) return
            if (e.key === 'ArrowRight') step(1)
            if (e.key === 'ArrowLeft') step(-1)
          }}
        >
          {item && (
            <>
              <Stage key={item.id} item={item} />
              <div className="viewer-nav">
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full"
                  aria-label="Previous"
                  disabled={at <= 0}
                  onClick={() => step(-1)}
                >
                  <ArrowLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full"
                  aria-label="Next"
                  disabled={at < 0 || at >= items.length - 1}
                  onClick={() => step(1)}
                >
                  <ArrowRight />
                </Button>
                {at >= 0 && (
                  <span>
                    {at + 1} / {items.length}
                  </span>
                )}
              </div>
              <Details key={`d-${item.id}`} item={item} />
              <Dialog.Close asChild>
                <Button variant="outline" size="icon" className="viewer-close rounded-full" aria-label="Close">
                  <X />
                </Button>
              </Dialog.Close>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Stage({ item }: { item: BoardItem }) {
  return (
    <div className="viewer-stage" onClick={(e) => e.target === e.currentTarget && update({ boardOpen: null })}>
      {pictureOf(item) && <img src={pictureOf(item)} alt={titleOf(item)} />}
      {item.type === 'sketch' && (
        <div
          className="stage-sketch"
          style={{ '--ratio': SKETCH_SIZE[item.sketch][0] / SKETCH_SIZE[item.sketch][1], aspectRatio: 'var(--ratio)' } as CSSProperties}
        >
          <Sketch kind={item.sketch} />
        </div>
      )}
      {item.type === 'note' && (
        <textarea
          aria-label="Note"
          className="stage-note"
          value={item.text}
          placeholder="Write a note"
          onChange={(e) => save(item.id, { text: e.target.value })}
        />
      )}
      {item.type === 'link' && !item.src && (
        <a className="stage-link" href={safeUrl(item.url)?.href} target="_blank" rel="noopener noreferrer">
          <span>{safeUrl(item.url)?.hostname}</span>
          <strong>{titleOf(item)}</strong>
          <ArrowUpRight />
        </a>
      )}
    </div>
  )
}

function Details({ item }: { item: BoardItem }) {
  // Pictures pinned before colours were read get theirs the first time they are opened.
  const { id } = item
  const src = item.type === 'image' && !item.colors ? item.src : null
  useEffect(() => {
    if (!src) return
    const img = new Image()
    img.onload = () => save(id, { colors: palette(img), size: [img.naturalWidth, img.naturalHeight] })
    img.src = src
  }, [id, src])

  const url = item.type === 'link' ? safeUrl(item.url) : null
  const picture = pictureOf(item)
  const looking = useLooking(id)
  const size = picture ? item.size : undefined
  const facts = [
    ['Type', kindOf(item)],
    size && ['Size', `${size[0]} × ${size[1]}`],
    picture && ['File size', bytes(picture)],
    item.type === 'link' && item.by && ['From', item.by],
    url && ['Address', url.hostname + (url.pathname === '/' ? '' : url.pathname)],
    item.added && ['Added', new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(item.added)],
  ].filter((f): f is string[] => !!f)

  return (
    <aside className="details">
      <h3>Folder</h3>
      <FolderPicker value={item.folder ?? ''} onPick={(f) => fileInto([id], f)} />
      <Dialog.Title className="sr-only">{titleOf(item)}</Dialog.Title>
      {item.type !== 'note' && (
        <textarea
          className="details-title"
          rows={1}
          aria-label="Title"
          value={item.text}
          placeholder="Untitled"
          onChange={(e) => save(id, { text: e.target.value.replace(/\n/g, '') })}
        />
      )}
      <textarea
        className="details-about"
        rows={1}
        aria-label="Why you kept it"
        value={item.about ?? ''}
        placeholder="Why did you keep this?"
        onChange={(e) => save(id, { about: e.target.value })}
      />
      {item.type === 'link' && item.said && item.said !== item.text && <blockquote className="details-said">{item.said}</blockquote>}
      <h3>Used in</h3>
      <UsedIn item={item} />
      <h3>Tags</h3>
      <Tags item={item} />
      {!!item.colors?.length && (
        <>
          <h3>Colours</h3>
          <div className="swatches">
            {item.colors.map((c) => (
              <Swatch key={c} hex={c} />
            ))}
          </div>
        </>
      )}
      <dl>
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <footer>
        <Button
          size="sm"
          className="rounded-full"
          onClick={() => {
            addContext({ id, itemIds: [id], label: titleOf(item) })
            update({ boardOpen: null })
          }}
        >
          <MessageCircle /> Ask Blot
        </Button>
        {url && (
          <Button size="sm" variant="outline" className="rounded-full" asChild>
            <a href={url.href} target="_blank" rel="noopener noreferrer">
              <ArrowUpRight /> Open link
            </a>
          </Button>
        )}
        {url && desktop && (
          <Menu>
            <MenuTrigger asChild>
              <Button size="sm" variant="outline" className="rounded-full" disabled={looking}>
                <Camera /> {looking ? 'Taking a picture' : picture ? 'New picture' : 'Take a picture'}
              </Button>
            </MenuTrigger>
            <MenuContent align="start">
              <MenuItem onSelect={() => void lookUp([id])}>
                <Monitor /> As on a computer
              </MenuItem>
              <MenuItem onSelect={() => void lookUp([id], true)}>
                <Smartphone /> As on a phone
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
        {picture && (
          <Button size="sm" variant="outline" className="rounded-full" asChild>
            <a href={picture} download={`${titleOf(item).replace(/[^\w -]+/g, '') || 'image'}.webp`}>
              <Download /> Download
            </a>
          </Button>
        )}
        {item.type === 'note' && (
          <Button
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => void navigator.clipboard.writeText(item.text).then(() => toast('Note copied'))}
          >
            <Copy /> Copy
          </Button>
        )}
        <Button size="sm" variant="dangerQuiet" className="rounded-full" onClick={() => removeFromBoard([id])}>
          <Trash2 /> Delete
        </Button>
      </footer>
    </aside>
  )
}
