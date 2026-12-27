import {
  ArrowUpRight,
  Check,
  Ellipsis,
  FolderInput,
  Grid2x2,
  Grid3x3,
  MessageCircle,
  Move,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  TextCursorInput,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { BoardIcon, NewFolderIcon, WorkIcon } from '@/components/icons'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { toast } from 'sonner'
import { AddDialog, fromShots, fromText, readShots } from '@/board/AddDialog'
import { Canvas } from '@/board/Canvas'
import { DiscoverButton } from '@/board/DiscoverButton'
import { columns, find, titleOf, pictureOf } from '@/board/find'
import { lookUp, useLooking } from '@/lib/links'
import { FolderItems } from '@/board/FolderPicker'
import { Viewer } from '@/board/Viewer'
import { Blot } from '@/components/blot/Blot'
import { Button } from '@/components/ui/button'
import { Menu, MenuCheck, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Tip } from '@/components/ui/tooltip'
import { enter, leave } from '@/lib/motion'
import {
  addContext,
  addToBoard,
  CARDS,
  deleteFolder,
  fileInto,
  getState,
  newFolder,
  patchIn,
  removeFromBoard,
  update,
  useStore,
  type BoardItem,
  type BoardLook,
  type BoardSort,
  type Folder,
} from '@/lib/store'
import { isWork } from '@/lib/tree'
import { safeUrl } from '@/lib/utils'
import { putOn, takeOff, worksIn } from '@/lib/work'
import { ChooseDialog } from '@/board/ChooseDialog'
import { Sketch } from './Sketch'

const MINE = CARDS
const LOOKS: { id: BoardLook; label: string; Icon: LucideIcon; width: number }[] = [
  { id: 'small', label: 'Small', Icon: Grid3x3, width: 150 },
  { id: 'medium', label: 'Medium', Icon: Grid2x2, width: 210 },
  { id: 'large', label: 'Large', Icon: Square, width: 330 },
  { id: 'free', label: 'Arrange freely', Icon: Move, width: 0 },
]
const SORTS: Record<BoardSort, string> = { newest: 'Newest first', oldest: 'Oldest first', name: 'By name' }

const askAbout = (ids: string[]) => {
  const first = getState().board.find((b) => b.id === ids[0])
  if (first) addContext({ id: ids.join('+'), itemIds: ids, label: ids.length === 1 ? titleOf(first) : `${ids.length} board items` })
}

function Card({
  item,
  picked,
  choosing,
  onPick,
  onDrag,
}: {
  item: BoardItem
  picked: boolean
  choosing: boolean
  onPick: () => void
  onDrag: (e: DragEvent) => void
}) {
  const picture = pictureOf(item)
  const looking = useLooking(item.id)
  const url = item.type === 'link' ? safeUrl(item.url) : null
  return (
    <motion.li layout="position" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={enter}>
      <div className="card" data-card={item.id} data-type={item.type} data-picked={picked || undefined} draggable onDragStart={onDrag}>
        {picture && <img src={picture} alt="" width={item.size?.[0]} height={item.size?.[1]} draggable={false} />}
        {item.type === 'sketch' && <Sketch kind={item.sketch} />}
        {item.type === 'note' && <p>{titleOf(item)}</p>}
        {item.type === 'link' && (
          <div className="card-link" data-pictured={!!picture || undefined}>
            <strong>{item.text || url?.pathname.replace(/^\/|\/$/g, '').replace(/[-_]+/g, ' ') || url?.hostname}</strong>
            <span>
              <span className={looking ? 'shimmer' : 'truncate'}>{looking ? 'Getting a picture' : url?.hostname}</span>{' '}
              {!looking && <ArrowUpRight />}
            </span>
          </div>
        )}
        <button
          className="card-open"
          aria-label={`Open ${titleOf(item)}`}
          onClick={(e) => (choosing || e.shiftKey ? onPick() : update({ boardOpen: item.id }))}
        />
        <button className="card-pick" role="checkbox" aria-checked={picked} aria-label={`Select ${titleOf(item)}`} onClick={onPick}>
          {picked && <Check />}
        </button>
        {!choosing && (
          <div className="card-tools">
            {url && (
              <a href={url.href} target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open link">
                <ArrowUpRight />
              </a>
            )}
            <button aria-label={`Ask Blot about ${titleOf(item)}`} title="Ask Blot" onClick={() => askAbout([item.id])}>
              <MessageCircle />
            </button>
          </div>
        )}
      </div>
    </motion.li>
  )
}

function Grid({ items, width, picked, onPick }: { items: BoardItem[]; width: number; picked: string[]; onPick: (ids: string[]) => void }) {
  const [count, setCount] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setCount(Math.max(width > 300 ? 1 : 2, Math.round(e.contentRect.width / (width + 14)))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])
  const toggle = (id: string) => onPick(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id])
  return (
    <div className="grid-cols" ref={box}>
      {count > 0 &&
        columns(items, count).map((col, i) => (
          <ul key={i}>
            {col.map((item) => (
              <Card
                key={item.id}
                item={item}
                picked={picked.includes(item.id)}
                choosing={picked.length > 0}
                onPick={() => toggle(item.id)}
                onDrag={(e) => {
                  e.dataTransfer.setData(MINE, JSON.stringify(picked.includes(item.id) ? picked : [item.id]))
                  e.dataTransfer.effectAllowed = 'move'
                }}
              />
            ))}
          </ul>
        ))}
    </div>
  )
}

function Chip({ id, label, count, on, pinned }: { id: string; label: string; count: number; on: boolean; pinned?: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <button
      className="folder-chip press"
      aria-pressed={on}
      data-over={over || undefined}
      onClick={() => update({ boardFolder: id })}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(MINE)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const ids = e.dataTransfer.getData(MINE)
        if (!ids) return
        e.preventDefault()
        e.stopPropagation()
        fileInto(JSON.parse(ids) as string[], id)
      }}
    >
      {pinned && <Pin />} {label} <span>{count}</span>
    </button>
  )
}

function FolderHead({ folder, count }: { folder: Folder; count: number }) {
  const name = useRef<HTMLInputElement>(null)
  const about = useRef<HTMLTextAreaElement>(null)
  const [describing, setDescribing] = useState(false)
  const save = (patch: Partial<Folder>) => update((s) => ({ folders: patchIn(s.folders, folder.id, patch) }))
  const fresh = !folder.name
  useEffect(() => {
    if (fresh) name.current?.focus()
    // Only when the folder is first opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <header className="folder-head">
      <input
        ref={name}
        aria-label="Folder name"
        value={folder.name}
        placeholder="Name this folder"
        onChange={(e) => save({ name: e.target.value })}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
      />
      <p className="folder-count">{count === 1 ? '1 item' : `${count} items`}</p>
      {(folder.about || describing) && (
        <textarea
          ref={about}
          autoFocus={describing}
          rows={1}
          aria-label="Folder description"
          value={folder.about ?? ''}
          placeholder="What belongs in here?"
          onChange={(e) => save({ about: e.target.value })}
          onBlur={() => setDescribing(false)}
        />
      )}
      <div className="folder-tools">
        <Button variant="outline" size="sm" onClick={() => save({ pinned: !folder.pinned })}>
          {folder.pinned ? <PinOff /> : <Pin />} {folder.pinned ? 'Unpin' : 'Pin'}
        </Button>
        <Button variant="outline" size="sm" onClick={() => name.current?.select()}>
          <Pencil /> Rename
        </Button>
        {!folder.about && !describing && (
          <Button variant="outline" size="sm" onClick={() => setDescribing(true)}>
            <TextCursorInput /> Add description
          </Button>
        )}
        <Menu>
          <MenuTrigger asChild>
            <Button variant="outline" size="icon" className="size-8" aria-label="More for this folder">
              <Ellipsis />
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem danger onSelect={() => deleteFolder(folder.id)}>
              <Trash2 /> Delete folder
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  )
}

/** The board of the piece of work opened last. */
export function WorkBoard({ beside }: { beside?: boolean }) {
  const work = useStore((s) => (isWork(s.docs, s.workId) ? s.workId : ''))
  // With both boards open, only the main one listens for pasting and opens things large.
  const quiet = useStore((s) => !!beside && s.view === 'board')
  if (!work)
    return (
      <div className="empty">
        <Blot size={72} watch />
        <h2>No work open</h2>
        <p>Open a piece of work to see its board.</p>
      </div>
    )
  return <BoardView key={work} work={work} quiet={quiet} />
}

function WorkMenu({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const docs = useStore((s) => s.docs)
  const works = worksIn(docs).filter((d) => !d.finished)
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="sm">
          <WorkIcon /> Use in
        </Button>
      </MenuTrigger>
      <MenuContent side="top" align="center">
        {!works.length && <p className="menu-label">Start a piece of work first.</p>}
        {works.map((d) => (
          <MenuItem
            key={d.id}
            onSelect={() => {
              putOn(ids, d.id)
              onDone()
            }}
          >
            {d.icon ? <i className="emoji">{d.icon}</i> : <WorkIcon />} <span className="menu-name">{d.title || 'Untitled'}</span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  )
}

/** Everything you've kept, or just what one piece of work uses. */
export function BoardView({ work = '', quiet }: { work?: string; quiet?: boolean }) {
  const everything = useStore((s) => s.board)
  const board = useMemo(() => (work ? everything.filter((b) => b.on?.includes(work)) : everything), [everything, work])
  const folders = useStore((s) => s.folders)
  const inFolder = useStore((s) => (work ? '' : s.boardFolder))
  const look = useStore((s) => s.boardLook)
  const sort = useStore((s) => s.boardSort)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [adding, setAdding] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [over, setOver] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)

  const folder = folders.find((f) => f.id === inFolder)
  const here = folder?.id ?? ''
  const items = find(board, folders, here, query, sort)
  const picked = selected.filter((id) => items.some((b) => b.id === id))
  const free = look === 'free'
  const chips = [...folders].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const countIn = (id: string) => board.filter((b) => b.folder === id).length

  /** On the canvas, new things land where you are looking. */
  const spot = (e?: { clientX: number; clientY: number }) => {
    const el = pane.current
    if (!free || !el) return undefined
    const box = el.getBoundingClientRect()
    return e
      ? { x: e.clientX - box.x + el.scrollLeft - 60, y: e.clientY - box.y + el.scrollTop - 30 }
      : { x: el.scrollLeft + 100, y: el.scrollTop + 100 }
  }
  const added = (ids: string[]) => {
    if (!ids.length) return
    void lookUp(ids)
    setQuery('')
    toast(`${ids.length === 1 ? 'Added' : `${ids.length} added`} to ${work ? 'this board' : folder?.name || 'Inspiration'}`, {
      action: { label: 'Open', onClick: () => update({ boardOpen: ids[0] }) },
    })
  }
  const mine = work ? { on: [work] } : {}
  const remove = (ids: string[]) => (work ? takeOff(ids, work) : removeFromBoard(ids))
  const addFiles = async (files: File[], at = spot()) =>
    added(addToBoard(fromShots(await readShots(files), here, at).map((x) => ({ ...x, ...mine }))))
  const addText = (text: string, at = spot()) => added(addToBoard([{ ...fromText(text, here, at), ...mine }]))

  useEffect(() => {
    if (quiet) return
    const typing = () => (document.activeElement as HTMLElement | null)?.matches('input, textarea, [contenteditable]')
    const covered = () => document.querySelector('[role=dialog], [role=menu]')
    const paste = (e: ClipboardEvent) => {
      if (typing() || covered() || !e.clipboardData) return
      const files = [...e.clipboardData.files]
      const text = e.clipboardData.getData('text/plain').trim()
      if (files.length) void addFiles(files)
      else if (text) addText(text)
    }
    const key = (e: globalThis.KeyboardEvent) => {
      if (typing() || covered() || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        search.current?.focus()
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && picked.length) remove(picked)
      if (e.key === 'Escape') setSelected([])
    }
    addEventListener('paste', paste)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('paste', paste)
      removeEventListener('keydown', key)
    }
  })

  return (
    <div
      className="board"
      data-work={work || undefined}
      ref={root}
      data-over={over || undefined}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(MINE)) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false)
        if (e.dataTransfer.types.includes(MINE)) return
        e.preventDefault()
        const at = spot(e)
        if (e.dataTransfer.files.length) void addFiles([...e.dataTransfer.files], at)
        else {
          const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
          if (text.trim()) addText(text, at)
        }
      }}
    >
      <div className="board-top">
        <label className="board-search">
          <Search />
          <input
            ref={search}
            value={query}
            placeholder={work ? 'Search this board' : folder ? `Search ${folder.name || 'this folder'}` : 'Search inspiration'}
            aria-label={work ? 'Search this board' : 'Search inspiration'}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              if (query) setQuery('')
              else e.currentTarget.blur()
            }}
          />
          {query ? (
            <button aria-label="Clear search" onClick={() => setQuery('')}>
              <X />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="sm" className="ml-auto">
              <SlidersHorizontal /> View
            </Button>
          </MenuTrigger>
          <MenuContent align="end">
            <p className="menu-label">Size</p>
            {LOOKS.map(({ id, label, Icon }) => (
              <MenuCheck key={id} checked={look === id} onCheckedChange={() => update({ boardLook: id })}>
                <Icon /> {label}
              </MenuCheck>
            ))}
            {!free && (
              <>
                <hr />
                <p className="menu-label">Order</p>
                {(Object.keys(SORTS) as BoardSort[]).map((s) => (
                  <MenuCheck key={s} checked={s === sort} onCheckedChange={() => update({ boardSort: s })}>
                    {SORTS[s]}
                  </MenuCheck>
                ))}
              </>
            )}
          </MenuContent>
        </Menu>
        {work && (
          <Button
            variant="outline"
            size="sm"
            className="from-kept"
            aria-label="From Inspiration"
            title="From Inspiration"
            onClick={() => setChoosing(true)}
          >
            <BoardIcon /> <span>From Inspiration</span>
          </Button>
        )}
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus /> Add
        </Button>
      </div>

      {!work && (
        <div className="board-filters">
          <div className="chips" role="group" aria-label="Folders">
            <Chip id="" label="Everything" count={board.length} on={!folder} />
            {chips.map((f, i) => (
              <span key={f.id}>
                {i > 0 && chips[i - 1].pinned && !f.pinned && <i />}
                <Chip id={f.id} label={f.name || 'Untitled folder'} count={countIn(f.id)} on={f.id === here} pinned={f.pinned} />
              </span>
            ))}
            <Tip label="New folder">
              <button className="folder-chip press" aria-label="New folder" onClick={() => newFolder()}>
                <NewFolderIcon />
              </button>
            </Tip>
          </div>
        </div>
      )}

      {free && items.length > 0 ? (
        <Canvas items={items} picked={picked} onPick={setSelected} pane={pane} work={work} />
      ) : (
        <div className="board-scroll" ref={pane}>
          {folder && <FolderHead key={folder.id} folder={folder} count={countIn(folder.id)} />}
          {items.length > 0 ? (
            <Grid items={items} width={LOOKS.find((l) => l.id === look)?.width || 210} picked={picked} onPick={setSelected} />
          ) : (
            <div className="empty">
              <Blot size={88} watch />
              <h2>{query ? 'Nothing looks like that' : folder ? 'Nothing in here yet' : 'Nothing pinned yet'}</h2>
              <p>
                {query
                  ? 'Try a tag, a folder name or a colour.'
                  : work
                    ? 'Drop in a screenshot, paste a link, or choose something you’ve already kept.'
                    : 'Drop in a screenshot, or paste a link.'}
              </p>
              {!query && (
                <DiscoverButton
                  label={folder ? 'Add the first one' : 'Add your first reference'}
                  Icon={Plus}
                  onClick={() => setAdding(true)}
                />
              )}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {picked.length > 0 && (
          <motion.div
            className="board-bar"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: enter }}
            exit={{ opacity: 0, y: 12, transition: leave }}
          >
            <span className="count">{picked.length} selected</span>
            <Button size="sm" onClick={() => askAbout(picked)}>
              <MessageCircle /> Ask Blot
            </Button>
            {!work && <WorkMenu ids={picked} onDone={() => setSelected([])} />}
            {!work && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="ghost" size="sm">
                    <FolderInput /> Move
                  </Button>
                </MenuTrigger>
                <MenuContent side="top" align="center">
                  <FolderItems
                    onPick={(id) => {
                      fileInto(picked, id)
                      setSelected([])
                    }}
                  />
                </MenuContent>
              </Menu>
            )}
            <Tip label={work ? 'Take off this board' : 'Delete'} side="top">
              <Button
                variant={work ? 'ghost' : 'dangerQuiet'}
                size="icon"
                aria-label={work ? 'Take off this board' : 'Delete'}
                onClick={() => remove(picked)}
              >
                <Trash2 />
              </Button>
            </Tip>
            <Tip label="Clear selection" side="top">
              <Button variant="ghost" size="icon" onClick={() => setSelected([])}>
                <X />
              </Button>
            </Tip>
          </motion.div>
        )}
      </AnimatePresence>
      <AddDialog open={adding} onOpenChange={setAdding} folder={here} work={work} />
      {work && <ChooseDialog open={choosing} onOpenChange={setChoosing} work={work} />}
      {!quiet && <Viewer items={items} />}
    </div>
  )
}
