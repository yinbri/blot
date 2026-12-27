import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { listenOutside } from '@/lib/outside'
import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { Toaster } from 'sonner'
import { MobbinDialog } from '@/board/MobbinDialog'
import { Appearance } from '@/components/Appearance'
import { SidePanel } from '@/components/session/Panes'
import { Blot } from '@/components/blot/Blot'
import { CommandMenu } from '@/components/CommandMenu'
import { IconPicker } from '@/components/IconPicker'
import { PhoneTabs, Sidebar } from '@/components/Sidebar'
import { useProjectMenus } from '@/components/ProjectMenu'
import { WorkTabs } from '@/components/WorkTabs'
import { Summary } from '@/components/Summary'
import { FindBar } from '@/editor/FindBar'
import { workHere } from '@/lib/work'
import { TopBar } from '@/components/TopBar'
import { Resizer } from '@/components/Resizer'
import { Tip, TooltipProvider } from '@/components/ui/tooltip'
import { desktop, keys } from '@/lib/desktop'
import { travel } from '@/lib/history'
import { enter, leave, panel, useMedia } from '@/lib/motion'
import { getState, newPage, update, useStore, type View } from '@/lib/store'
import { BoardView, WorkBoard } from '@/views/BoardView'
import { CouncilView } from '@/views/CouncilView'
import { DecisionsView } from '@/views/DecisionsView'
import { DocView } from '@/views/DocView'
import { DrawingView } from '@/views/DrawingView'
import { SessionsView } from '@/views/SessionsView'
import { SessionView } from '@/views/SessionView'
import { TasksView } from '@/views/TasksView'

// The rail of spaces is part of it.
const NAV = { min: 260, max: 420, normal: 304 }
const ASK = { min: 280, max: 720, normal: 320 }
const clamp = (n: number, { min, max }: { min: number; max: number }) => Math.round(Math.max(min, Math.min(max, n)))

const Pane = memo(function Pane({ view, beside }: { view: View; beside?: boolean }) {
  if (view === 'today') return <DocView kind="day" beside={beside} />
  if (view === 'pages') return <DocView kind="page" beside={beside} />
  if (view === 'plans') return <DocView kind="plan" beside={beside} />
  if (view === 'board') return <BoardView />
  if (view === 'refs') return <WorkBoard beside={beside} />
  if (view === 'drawing') return <DrawingView />
  if (view === 'sessions') return <SessionsView />
  if (view === 'session') return <SessionView beside={beside} />
  if (view === 'tasks') return <TasksView />
  if (view === 'council') return <CouncilView />
  return <DecisionsView />
})

/** Swaps black and white, opening the new paper out from the button that was pressed. */
function flipTheme() {
  const root = document.documentElement
  const next = getState().theme === 'dark' ? 'light' : 'dark'
  const swap = () => {
    root.classList.toggle('dark', next === 'dark')
    desktop?.paint(next)
    flushSync(() => update({ theme: next }))
  }
  const from = document.querySelector('.theme-button')?.getBoundingClientRect()
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return swap()
  const x = from ? from.x + from.width / 2 : innerWidth / 2
  const y = from ? from.y + from.height / 2 : 0
  root.style.setProperty('--flip-x', `${x}px`)
  root.style.setProperty('--flip-y', `${y}px`)
  root.style.setProperty('--flip-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`)
  root.classList.add('is-flipping')
  const flip = document.startViewTransition(swap)
  // Skipped when the window is hidden; the colours still change.
  flip.ready.catch(() => {})
  void flip.finished.catch(() => {}).finally(() => root.classList.remove('is-flipping'))
}

export function App() {
  const view = useStore((s) => s.view)
  const split = useStore((s) => s.split)
  const askOpen = useStore((s) => s.askOpen)
  const navOpen = useStore((s) => s.navOpen)
  const navWidth = useStore((s) => Math.max(s.navWidth, NAV.min))
  const askWidth = useStore((s) => s.askWidth)
  const dark = useStore((s) => s.theme === 'dark')
  const wide = useMedia('(min-width: 1100px)')
  const phone = useMedia('(max-width: 720px)')
  const [command, setCommand] = useState(false)
  const [finding, setFinding] = useState(false)
  const work = useStore((s) => workHere(s)?.id ?? '')
  const [held, setHeld] = useState(false)
  /** On smaller windows the sidebar slides over the page and goes once you've picked something. */
  const [peek, setPeek] = useState(false)
  const toggleNav = () => (matchMedia('(min-width: 1100px)').matches ? update((s) => ({ navOpen: !s.navOpen })) : setPeek((p) => !p))
  const place = useStore((s) => [s.tab, s.view, s.docId, s.pageId, s.planId, s.workId, s.boardFolder].join())
  useEffect(() => setPeek(false), [place, wide])
  useEffect(() => setFinding(false), [place])
  const askStart = useRef(askWidth)
  const [ratio, setRatio] = useState(50)
  const panes = useRef<HTMLDivElement>(null)
  useProjectMenus()
  useEffect(() => listenOutside(), [])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      // The drawing has a find of its own.
      if (key === 'f' && !e.shiftKey && getState().view !== 'drawing') setFinding(true)
      else if (key === 'k') setCommand((o) => !o)
      else if (key === 'n' && desktop && !e.shiftKey) newPage()
      else if (key === '[' && desktop) travel(-1)
      else if (key === ']' && desktop) travel(1)
      else if (key === 'j') update((s) => ({ askOpen: !s.askOpen }))
      else if (key === '\\') toggleNav()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  const resize = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !panes.current) return
    const box = panes.current.getBoundingClientRect()
    setRatio(Math.max(28, Math.min(72, ((e.clientX - box.x) / box.width) * 100)))
  }
  const navOpenNow = wide ? navOpen : peek
  const navRoom = wide && navOpen ? navWidth : 0
  // Dragged thin enough, a panel folds away and remembers its last comfortable width.
  const resizeNav = (w: number) => update(w < 130 ? { navOpen: false } : { navOpen: true, navWidth: clamp(w, NAV) })
  const resizeAsk = (w: number) => update(w < 220 ? { askOpen: false, askWidth: askStart.current } : { askWidth: clamp(w, ASK) })
  const second = phone ? null : split

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={400} skipDelayDuration={300}>
        <div
          className="app"
          data-resizing={held || undefined}
          data-nav={navRoom ? '' : undefined}
          style={
            {
              '--nav-w': `${navRoom}px`,
              '--nav-full': `${navWidth}px`,
              '--ask-now': !askOpen || phone ? '0px' : wide ? `min(${askWidth}px, 100vw - ${navRoom}px - 400px)` : '400px',
            } as CSSProperties
          }
        >
          <TopBar phone={phone} navOpen={wide && navOpen} onNav={toggleNav} onSearch={() => setCommand(true)} onTheme={flipTheme} />
          {phone && <PhoneTabs onWork={() => setPeek((p) => !p)} />}
          {!wide && peek && <div className="nav-behind" onClick={() => setPeek(false)} />}
          <Sidebar
            shown={navOpenNow}
            over={!wide}
            onPicked={() => setPeek(false)}
            onHide={toggleNav}
            onSearch={() => {
              setPeek(false)
              setCommand(true)
            }}
            onTheme={flipTheme}
          >
            {wide && navOpen && (
              <Resizer
                label="Resize sidebar"
                edge="right"
                width={navWidth}
                min={NAV.min}
                max={NAV.max}
                onResize={resizeNav}
                onReset={() => update({ navWidth: NAV.normal, navOpen: true })}
                onHold={setHeld}
              />
            )}
          </Sidebar>

          <main className="main">
            <WorkTabs phone={phone} />
            <div className="panes" ref={panes} style={{ '--ratio': `${ratio}%` } as CSSProperties} data-split={second ? '' : undefined}>
              <div className="pane" key={view}>
                <Pane view={view} />
              </div>
              {second && (
                <>
                  <div
                    className="divider"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize panes"
                    aria-valuenow={Math.round(ratio)}
                    aria-valuemin={28}
                    aria-valuemax={72}
                    tabIndex={0}
                    onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                    onPointerMove={resize}
                    onDoubleClick={() => setRatio(50)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setRatio((r) => Math.max(28, r - 4))
                      if (e.key === 'ArrowRight') setRatio((r) => Math.min(72, r + 4))
                    }}
                  />
                  <div className="pane" key={`split-${second}`}>
                    <Pane view={second} beside />
                  </div>
                </>
              )}
              {work && !phone && <Summary id={work} />}
              {finding && <FindBar onClose={() => setFinding(false)} />}
            </div>
          </main>

          <AnimatePresence initial={false}>
            {askOpen && (
              <motion.aside
                key="ask"
                className="ask-shell"
                aria-label="Blot"
                initial={wide ? { width: 0, opacity: 0 } : { x: '60%', opacity: 0 }}
                animate={wide ? { width: askWidth, x: 0, opacity: 1 } : { width: phone ? '100vw' : '400px', x: 0, opacity: 1 }}
                exit={
                  wide
                    ? { width: 0, opacity: 0, transition: { duration: 0.25, ease: leave.ease } }
                    : { x: '40%', opacity: 0, transition: leave }
                }
                transition={held ? { duration: 0 } : panel}
                style={{ '--ask-w': `${askWidth}px` } as CSSProperties}
              >
                {wide && (
                  <Resizer
                    label="Resize Blot"
                    edge="left"
                    width={askWidth}
                    min={ASK.min}
                    max={ASK.max}
                    onResize={resizeAsk}
                    onReset={() => update({ askWidth: ASK.normal })}
                    onHold={(on) => {
                      if (on) askStart.current = askWidth
                      setHeld(on)
                    }}
                  />
                )}
                <SidePanel />
              </motion.aside>
            )}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {!askOpen && !phone && (
              <motion.div
                key="mini"
                className="ask-mini"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1, transition: { ...enter, delay: 0.12 } }}
                exit={{ opacity: 0, scale: 0.95, transition: leave }}
              >
                <Tip label="Ask Blot" keys={keys('⌘J')} side="left">
                  <button className="press" onClick={() => update({ askOpen: true })}>
                    <Blot size={32} watch />
                  </button>
                </Tip>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <Appearance onTheme={flipTheme} />
        <IconPicker />
        <MobbinDialog />
        <CommandMenu open={command} onOpenChange={setCommand} onTheme={flipTheme} />
        <Toaster theme={dark ? 'dark' : 'light'} position="bottom-center" toastOptions={{ className: 'toast' }} />
      </TooltipProvider>
    </MotionConfig>
  )
}
