import { ChevronDown, Columns2, Copy, Download, Ellipsis, Moon, Search, Share, Sun, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Arrows } from '@/components/Arrows'
import { DocIcon, FolderIcon, Side, WorkIcon, WriteIcon } from '@/components/icons'
import { TabBar } from '@/components/TabBar'
import { VIEWS } from '@/components/Sidebar'
import { SIDES } from '@/components/WorkTabs'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Tip } from '@/components/ui/tooltip'
import { copyPage, PageOptions, savePage } from '@/editor/PageMenu'
import { desktop, keys } from '@/lib/desktop'
import { useRuns } from '@/lib/runs'
import { newPage, ofWork, openDoc, update, useStore } from '@/lib/store'
import { above } from '@/lib/tree'
import { fromDayKey } from '@/lib/utils'
import { besideWork, workHere } from '@/lib/work'

function Tool({
  label,
  hint,
  on,
  off,
  className,
  onClick,
  children,
}: {
  label: string
  hint?: string
  on?: boolean
  off?: boolean
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tip label={label} keys={hint}>
      <Button variant="ghost" size="icon" className={className} aria-pressed={on} disabled={off} onClick={onClick}>
        {children}
      </Button>
    </Tip>
  )
}

/** The page's name, after the page it's inside, and the menu of things to do with it. */
function Title({ phone }: { phone: boolean }) {
  const view = useStore((s) => s.view)
  const doc = useStore((s) =>
    s.view === 'today'
      ? s.docs[s.docId]
      : s.view === 'pages'
        ? s.docs[s.pageId]
        : s.view === 'plans'
          ? s.docs[s.planId]
          : ofWork(s.view)
            ? s.docs[s.workId]
            : undefined,
  )
  const folder = useStore((s) => (s.view === 'board' ? s.folders.find((f) => f.id === s.boardFolder) : undefined))
  const place = VIEWS.find((v) => v.id === view) ?? VIEWS[2]
  const sessionId = useStore((s) => (s.view === 'session' ? s.sessionId : ''))
  const session = useRuns((s) => (sessionId ? s.runs.find((r) => r.id === sessionId)?.title : undefined))
  const here = useStore((s) => workHere(s)?.id ?? '')
  const isHome = !!doc && doc.id === here
  const parent = useStore((s) => (doc ? above(s.docs, doc.id).at(-1) : undefined))
  const date =
    doc?.kind === 'day' ? new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'short' }).format(fromDayKey(doc.id)) : ''
  const name = doc ? doc.title || date || 'Untitled' : folder ? folder.name || 'Untitled folder' : session || place.label
  return (
    <>
      {parent && !phone && (
        <>
          <button className="top-parent" onClick={() => openDoc(parent.id)}>
            {parent.title || 'Untitled'}
          </button>
          <span className="top-slash">/</span>
        </>
      )}
      {doc ? (
        <Menu>
          <MenuTrigger className="top-title press" aria-label={`${name}, page options`}>
            {isHome && !doc.icon ? <WorkIcon /> : <DocIcon doc={doc} />} <span>{name}</span> <ChevronDown />
          </MenuTrigger>
          <PageOptions doc={doc} align="start" />
        </Menu>
      ) : (
        <p className="top-title">
          {folder ? <FolderIcon data-tone="board" /> : <place.Icon data-tone={place.tone} />} <span>{name}</span>
        </p>
      )}
    </>
  )
}

/** Sharing the page, and opening something beside it. */
function PageTools({ phone, onTheme }: { phone: boolean; onTheme?: () => void }) {
  const view = useStore((s) => s.view)
  const split = useStore((s) => s.split)
  const dark = useStore((s) => s.theme === 'dark')
  const doc = useStore((s) =>
    s.view === 'today'
      ? s.docs[s.docId]
      : s.view === 'pages'
        ? s.docs[s.pageId]
        : s.view === 'plans'
          ? s.docs[s.planId]
          : ofWork(s.view)
            ? s.docs[s.workId]
            : undefined,
  )
  const here = useStore((s) => workHere(s)?.id ?? '')
  const name = doc ? doc.title || 'Untitled' : ''
  return (
    <div className="top-tools">
      {/* A phone has these on the page's name. */}
      {doc && !phone && (
        <Menu>
          <Tip label="Page options">
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`${name}, page options`}>
                <Ellipsis />
              </Button>
            </MenuTrigger>
          </Tip>
          <PageOptions doc={doc} align="end" />
        </Menu>
      )}
      {doc && (
        <Menu>
          <Tip label="Share">
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <Share />
              </Button>
            </MenuTrigger>
          </Tip>
          <MenuContent align="end">
            <MenuItem onSelect={() => void copyPage(doc)}>
              <Copy /> Copy to paste elsewhere
            </MenuItem>
            <MenuItem onSelect={() => savePage(doc, name)}>
              <Download /> Save as a web page
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
      {!phone && (
        <Menu>
          <Tip label="Open beside">
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <Columns2 />
              </Button>
            </MenuTrigger>
          </Tip>
          <MenuContent align="end">
            {here && (
              <>
                <p className="menu-label">This work</p>
                {SIDES.filter((x) => x.view !== view).map(({ side, view: v, label, tone, Icon: Each }) => (
                  <MenuItem key={v} onSelect={() => besideWork(here, side)}>
                    <Each data-tone={tone} /> {label}
                  </MenuItem>
                ))}
                <hr />
              </>
            )}
            {VIEWS.filter((v) => v.id !== view && v.id !== 'session' && !(here && (v.id === 'pages' || v.id === 'plans'))).map(
              ({ id, label, tone, Icon: Each }) => (
                <MenuItem key={id} onSelect={() => update({ split: id })}>
                  <Each data-tone={tone} /> {label}
                </MenuItem>
              ),
            )}
            {split && (
              <>
                <hr />
                <MenuItem onSelect={() => update({ split: null })}>
                  <X /> Close split
                </MenuItem>
              </>
            )}
          </MenuContent>
        </Menu>
      )}
      {phone && onTheme && (
        <Tool label={dark ? 'Light mode' : 'Dark mode'} className="theme-button" onClick={onTheme}>
          {dark ? <Sun /> : <Moon />}
        </Tool>
      )}
    </div>
  )
}

/**
 * One bar across the window, which in the desktop app you also drag the window by. It holds the tabs and the page's
 * tools; a phone, which has no tabs, gets the page's name here instead.
 */
export function TopBar({
  phone,
  navOpen,
  onNav,
  onSearch,
  onTheme,
}: {
  phone: boolean
  navOpen: boolean
  onNav: () => void
  onSearch: () => void
  onTheme: () => void
}) {
  const askOpen = useStore((s) => s.askOpen)
  return (
    <header className="topbar" data-open={navOpen || undefined} data-chat={askOpen || undefined}>
      <div className="top-left">
        {/* Open, the sidebar has these beside the project's name. */}
        {!navOpen && !phone && (
          <>
            <Tool label="Show sidebar" hint={keys('⌘\\')} onClick={onNav}>
              <Side />
            </Tool>
            <Arrows className="top-arrow" />
            <Tool label="Search" hint={keys('⌘K')} onClick={onSearch}>
              <Search />
            </Tool>
            <Tool label="New note" hint={desktop && keys('⌘N')} onClick={newPage}>
              <WriteIcon />
            </Tool>
          </>
        )}
      </div>
      {phone ? <Title phone /> : <TabBar />}
      <div className="top-right">
        <PageTools phone={phone} onTheme={phone ? onTheme : undefined} />
        {/* The chat puts its name here, over its own column. */}
        <div className="top-chat" id="chat-head" hidden={!askOpen} />
        <Tool label={askOpen ? 'Hide Blot' : 'Show Blot'} hint={keys('⌘J')} onClick={() => update({ askOpen: !askOpen })}>
          <Side right />
        </Tool>
      </div>
    </header>
  )
}
