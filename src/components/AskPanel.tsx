import {
  Check,
  CircleHelp,
  FileText,
  Lightbulb,
  MessageCircleMore,
  Network,
  Puzzle,
  Search,
  SquarePen,
  TriangleAlert,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Blot } from '@/components/blot/Blot'
import type { Mood } from '@/components/blot/sprite'
import { Composer, type Command } from '@/components/chat/Composer'
import { MessageTools } from '@/components/chat/MessageTools'
import { canUndraw, undraw } from '@/lib/drawing'
import { DrawingIcon, TasksIcon } from '@/components/icons'
import { SourceLink } from '@/components/SourceLink'
import { Button } from '@/components/ui/button'
import { askAbout, canDo, DOING, noteHere, putBack, saveFeedback, showQuote, stopNote, useNoteAgent, type What } from '@/lib/note-agent'
import { noteJob, useAgents } from '@/lib/agents'
import { accept, askBlot, chatHere, refuse, stopBlot, useChat } from '@/lib/chat'
import { desktop } from '@/lib/desktop'
import { mapNote } from '@/lib/map-note'
import { openSide } from '@/lib/work'
import { toast } from 'sonner'
import { Tip } from '@/components/ui/tooltip'
import { enter, leave, useStill } from '@/lib/motion'
import { reply } from '@/lib/partner'
import { addTask, getState, openDoc, patchIn, update, useStore, type Context, type Message, type Suggestion } from '@/lib/store'
import { uid } from '@/lib/utils'

/** Things worth asking right now, made from what's open. */
function useStarters() {
  const doc = useStore(noteHere)
  const title = doc?.title
  return useMemo(
    () => [
      ...(title ? [{ text: `Find notes about “${title}”`, Icon: Search, tone: undefined }] : []),
      ...(title && !doc?.ticket ? [{ text: `Add a task to finish “${title}”`, Icon: TasksIcon, tone: 'tasks' }] : []),
    ],
    [title, doc?.ticket],
  )
}
const LABEL: Record<Mood, string> = {
  // Nothing to report at rest. The box below already says what it does.
  idle: '',
  thinking: 'Looking through your notes',
  writing: 'Writing',
  happy: 'Added',
  asleep: 'Asleep',
}

/** Blot dozes off when nothing has happened for a while. */
function useDrowsy(ms: number) {
  const [asleep, set] = useState(false)
  useEffect(() => {
    let timer = 0
    const wake = () => {
      set(false)
      clearTimeout(timer)
      timer = window.setTimeout(() => set(true), ms)
    }
    wake()
    const events = ['pointermove', 'keydown', 'pointerdown'] as const
    events.forEach((e) => addEventListener(e, wake, { passive: true }))
    return () => {
      clearTimeout(timer)
      events.forEach((e) => removeEventListener(e, wake))
    }
  }, [ms])
  return asleep
}

const ACTIONS: Record<What, { label: string; Icon: typeof Check }> = {
  tidy: { label: 'Clean up this note', Icon: WandSparkles },
  feedback: { label: 'Give me feedback', Icon: MessageCircleMore },
}
const NAMES: Record<What, string> = { tidy: 'clean', feedback: 'feedback' }
const POINTS = {
  question: { label: 'Question', Icon: CircleHelp },
  gap: { label: 'Missing', Icon: Puzzle },
  risk: { label: 'Risk', Icon: TriangleAlert },
  idea: { label: 'Idea', Icon: Lightbulb },
}

/** Points about a note, each leading to the words it's about. */
function Points({ m }: { m: Message }) {
  const { docId, list, saved } = m.points!
  const here = useStore((s) => !!s.docs[docId])
  const page = useStore((s) => !!saved && !!s.docs[saved])
  const tick = (id: string, done: boolean) =>
    update((s) => ({ messages: patchIn(s.messages, m.id, { points: { ...m.points!, list: patchIn(list, id, { done }) } }) }))
  return (
    <>
      <ul className="points">
        {list.map((p) => {
          const { label, Icon } = POINTS[p.kind] ?? POINTS.idea
          return (
            <li key={p.id} data-done={p.done || undefined}>
              <header>
                <Icon /> {label}
                <button
                  aria-pressed={!!p.done}
                  aria-label={p.done ? 'Not dealt with yet' : 'Dealt with'}
                  title={p.done ? 'Not dealt with yet' : 'Dealt with'}
                  onClick={() => tick(p.id, !p.done)}
                >
                  <Check />
                </button>
              </header>
              <p>{p.text}</p>
              {p.quote && here && (
                <button className="source" title="Show in the note" onClick={() => showQuote(docId, p.quote)}>
                  <FileText /> <span>{p.quote}</span>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <Button size="sm" variant="outline" className="mt-3" onClick={() => (page ? openDoc(saved!) : saveFeedback(m))}>
        <FileText /> {page ? 'Open the note' : 'Save as its own note'}
      </Button>
    </>
  )
}

/** What Blot drew. It's already in the drawing, so this is where you look at it or take it back. */
function Drew({ m }: { m: Message }) {
  const [gone, setGone] = useState(false)
  const back = () => {
    if (!undraw(m.id)) return void toast('You’ve drawn since, so it’s left as it is', { description: 'Undo inside the drawing works too.' })
    setGone(true)
    update((s) => ({ messages: patchIn(s.messages, m.id, { drew: 'Put back how it was' }) }))
  }
  return (
    <div className="report" data-ink="purple">
      <header>
        <DrawingIcon /> <strong>{m.drew}</strong>
      </header>
      <div>
        {m.work && (
          <Button size="sm" variant="outline" onClick={() => openSide(m.work!, 'drawing')}>
            See it
          </Button>
        )}
        {!gone && canUndraw(m.id) && (
          <Button size="sm" variant="ghost" onClick={back}>
            Undo
          </Button>
        )}
      </div>
    </div>
  )
}

/** Something Blot would do, waiting for your yes. */
function Suggested({ m, s }: { m: Message; s: Suggestion }) {
  return (
    <div className="report">
      <strong>Search Mobbin for “{s.query}”</strong>
      {s.state === 'open' ? (
        <div>
          <Button size="sm" onClick={() => accept(m, s)}>
            Search
          </Button>
          <Button size="sm" variant="ghost" onClick={() => refuse(m, s)}>
            Not now
          </Button>
        </div>
      ) : (
        <span className="row settled">
          {s.state === 'done' ? <Check /> : <X />} {s.state === 'done' ? 'Searched' : 'Left out'}
        </span>
      )}
    </div>
  )
}

type BubbleProps = { m: Message; onKeep: () => void; last: boolean; busy: boolean; onEdit?: () => void; onAgain?: () => void }
function Bubble({ m, onKeep, last, busy, onEdit, onAgain }: BubbleProps) {
  const patch = (state: 'added' | 'dismissed') =>
    update((s) => ({ messages: patchIn(s.messages, m.id, { proposal: { ...m.proposal!, state } }) }))
  return (
    <motion.li
      className="msg"
      data-last={last || undefined}
      data-from={m.from}
      data-failed={m.failed || undefined}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: enter }}
    >
      {m.context?.map((c) => (
        <span key={c.id} className="quote">
          {c.src ? <img src={c.src} alt={c.label} /> : c.label}
        </span>
      ))}
      <p>{m.text}</p>
      {m.drew && <Drew m={m} />}
      {m.sources?.map((s) => (
        <SourceLink key={s.docId + s.quote} source={s} />
      ))}
      {m.points && <Points m={m} />}
      {/* A chat from before may hold suggestions about steps, which Blot no longer makes. */}
      {m.suggest
        ?.filter((s) => s.kind === 'mobbin')
        .map((s) => (
          <Suggested key={s.id} m={m} s={s} />
        ))}
      {m.tidy && (
        <Button size="sm" variant="outline" className="mt-3" disabled={m.tidy.back} onClick={() => putBack(m.id)}>
          <Undo2 /> {m.tidy.back ? 'Your version is back' : 'Put my version back'}
        </Button>
      )}
      {m.proposal && (
        <div className="proposal">
          <strong>{m.proposal.title}</strong>
          <AnimatePresence mode="wait" initial={false}>
            {m.proposal.state === 'open' ? (
              <motion.div key="ask" className="row" exit={{ opacity: 0, transition: leave }}>
                <Button
                  size="sm"
                  onClick={() => {
                    addTask(m.proposal!.title, m.proposal!.source)
                    patch('added')
                    onKeep()
                  }}
                >
                  Add task
                </Button>
                <Button size="sm" variant="ghost" onClick={() => patch('dismissed')}>
                  Not now
                </Button>
              </motion.div>
            ) : (
              <motion.span key="done" className="row settled" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                {m.proposal.state === 'added' ? <Check /> : <X />}
                {m.proposal.state === 'added' ? 'Added to tasks' : 'Left out'}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      )}
      {!(busy && last && m.from === 'blot') && <MessageTools m={m} busy={busy} onEdit={onEdit} onAgain={onAgain} />}
    </motion.li>
  )
}

/** On Windows and Linux the window's own buttons take the corner over this panel, so its name goes at the top of the panel instead. */
const HEAD_INSIDE = !!desktop && desktop.platform !== 'darwin'

export function AskPanel() {
  const all = useStore((s) => s.messages)
  const chat = useStore(chatHere)
  // Cards left by sessions, from when Blot ran them, have nothing to show.
  const messages = useMemo(() => all.filter((m) => (m.work ?? '') === chat && !m.run), [all, chat])
  const name = useStore((s) => s.docs[chat]?.title || 'Untitled')
  /** A piece of work has Blot to talk to. Loose notes only have a search. */
  const real = !!desktop && !!chat
  const starters = useStarters()
  const asks = [{ text: 'Where does this stand, and what’s still open?', Icon: CircleHelp, tone: undefined }]
  const thinking = useChat((n) => n.thinking)
  const doing = useChat((n) => n.doing)
  const context = useStore((s) => s.context)
  /** The message being changed. Sending replaces it and what came after. */
  const [editing, setEditing] = useState<string | null>(null)
  /** The top bar has the space over this panel for the chat's name. */
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById('chat-head')), [])
  const note = useStore(noteHere)
  const agents = useAgents((s) => s.agents)
  const picked = useNoteAgent((n) => n.job)
  const working = useNoteAgent((n) => n.working)
  const actions = canDo(note)
  const job = noteJob(agents, picked ?? undefined) ?? noteJob(null)!
  const still = useStill()
  const [text, setText] = useState('')
  const [mood, setMood] = useState<Mood>('idle')
  const drowsy = useDrowsy(45_000)
  const timers = useRef<number[]>([])
  /** Writes the rest of an answer at once, if Blot is minimised halfway through. */
  const finish = useRef<(() => void) | null>(null)
  const thread = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const shown: Mood = working || thinking !== null ? 'thinking' : mood === 'idle' && drowsy ? 'asleep' : mood
  const started = messages.length > 0
  const busy = mood === 'thinking' || mood === 'writing' || thinking !== null

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout)
      finish.current?.()
    },
    [],
  )
  useEffect(() => {
    void thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: still ? 'auto' : 'smooth' })
  }, [messages, mood, still, working, thinking])
  useEffect(() => {
    if (context.length) input.current?.focus()
  }, [context.length])
  useEffect(() => setEditing(null), [chat])

  /** Takes a message and everything after it out of the chat. */
  const dropFrom = (id: string) =>
    update((s) => {
      const from = s.messages.findIndex((m) => m.id === id)
      return from < 0 ? {} : { messages: s.messages.filter((m, i) => i < from || (m.work ?? '') !== chat) }
    })
  const send = (raw: string, about: Context[] = getState().context) => {
    const message = raw.trim()
    if (!message || busy) return
    if (editing) dropFrom(editing)
    setEditing(null)
    if (real) {
      setText('')
      update({ context: [] })
      return void askBlot(message, about)
    }
    update((s) => ({ messages: [...s.messages, { id: uid(), from: 'me', text: message, context: about }], context: [] }))
    setText('')
    setMood('thinking')
    const answer = reply(message, about)
    const id = uid()
    finish.current = () => {
      finish.current = null
      update((s) => ({
        messages: s.messages.some((m) => m.id === id) ? patchIn(s.messages, id, answer) : [...s.messages, { id, from: 'blot', ...answer }],
      }))
      setMood('idle')
    }
    const done = finish.current
    later(1100, () => {
      const parts = answer.text.split(/(?<=\s)/)
      update((s) => ({ messages: [...s.messages, { id, from: 'blot', text: still ? answer.text : parts[0] }] }))
      setMood('writing')
      if (still) return done()
      parts.forEach((_, i) =>
        later(i * 45, () => update((s) => ({ messages: patchIn(s.messages, id, { text: parts.slice(0, i + 1).join('') }) }))),
      )
      later(parts.length * 45 + 80, done)
    })
  }
  const edit = (m: Message) => {
    setEditing(m.id)
    setText(m.text)
    update({ context: m.context ?? [] })
    input.current?.focus()
  }
  /** Asks the question behind an answer again. */
  const again = (m: Message) => {
    const asked = messages.slice(0, messages.indexOf(m)).findLast((x) => x.from === 'me')
    if (!asked) return
    dropFrom(asked.id)
    if (asked.act) void askAbout(asked.act.what, asked.act.docId)
    else send(asked.text, asked.context ?? [])
  }
  const cheer = () => {
    setMood('happy')
    later(1900, () => setMood('idle'))
  }
  const reset = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    finish.current = null
    setMood('idle')
    setEditing(null)
    if (thinking === chat) stopBlot()
    update((s) => ({ messages: s.messages.filter((m) => (m.work ?? '') !== chat), context: [] }))
  }

  /** A mind map is made from the note's outline, with no agent, so it works for any note that isn't a day. */
  const canMap = !!note && note.kind !== 'day' && !note.ticket
  const tools: Command[] = [
    ...actions.map((what) => ({
      name: NAMES[what],
      label: ACTIONS[what].label,
      Icon: ACTIONS[what].Icon,
      off: !!working,
      run: () => void askAbout(what, note!.id),
    })),
    ...(canMap ? [{ name: 'mindmap', label: 'Turn this note into a mind map', Icon: Network, run: () => void mapNote(note.id) }] : []),
    ...(real
      ? [
          {
            name: 'draw',
            label: 'Draw how it fits together',
            Icon: DrawingIcon,
            off: busy,
            run: () => send('Draw how this fits together.'),
          },
        ]
      : []),
  ]
  const lastAnswer = messages.findLast((m) => m.from === 'blot')?.id

  const head = (
    <>
      <Blot mood={shown} size={24} watch />
      <strong>{real ? name : 'Blot'}</strong>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={shown + (doing ?? '')}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={leave}
        >
          {working ? DOING[working.what] : thinking !== null ? (doing ?? 'Thinking') : LABEL[shown]}
        </motion.span>
      </AnimatePresence>
      {started && (
        <Tip label="New conversation">
          <Button variant="ghost" size="icon" onClick={reset}>
            <SquarePen />
          </Button>
        </Tip>
      )}
    </>
  )

  return (
    <div className="ask">
      {HEAD_INSIDE ? <div className="ask-head">{head}</div> : slot && createPortal(head, slot)}

      <div className="thread" ref={thread}>
        {!started ? (
          <ul className="starters">
            {actions.map((what) => {
              const { label, Icon } = ACTIONS[what]
              return (
                <li key={what}>
                  <button className="press" onClick={() => void askAbout(what, note!.id)}>
                    <Icon /> <span>{label}</span>
                  </button>
                </li>
              )
            })}
            {canMap && (
              <li>
                <button className="press" onClick={() => void mapNote(note.id)}>
                  <Network /> <span>Turn this note into a mind map</span>
                </button>
              </li>
            )}
            {(actions.length > 0 || canMap) && <hr />}
            {(real ? asks : starters).map(({ text: s, Icon, tone }) => (
              <li key={s}>
                <button className="press" title={s} onClick={() => send(s)}>
                  <Icon data-tone={tone} /> <span>{s}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ol aria-live="polite" aria-busy={busy}>
            {messages.map((m) => (
              <Bubble
                key={m.id}
                m={m}
                onKeep={cheer}
                last={m.id === messages.at(-1)?.id}
                busy={busy || !!working}
                onEdit={m.from === 'me' && !m.act ? () => edit(m) : undefined}
                onAgain={
                  m.id === lastAnswer && !m.tidy && messages.slice(0, messages.indexOf(m)).some((x) => x.from === 'me')
                    ? () => again(m)
                    : undefined
                }
              />
            ))}
            {working && (
              <li className="msg working">
                <span className="shimmer">{DOING[working.what]}</span>
                <Button size="sm" variant="ghost" onClick={stopNote}>
                  Stop
                </Button>
              </li>
            )}
            {thinking !== null && thinking === chat && (
              <li className="msg working">
                <span className="shimmer">{doing ?? 'Thinking'}</span>
                <Button size="sm" variant="ghost" onClick={stopBlot}>
                  Stop
                </Button>
              </li>
            )}
            {mood === 'thinking' && (
              <li className="msg shimmer" data-from="blot">
                Looking through your notes
              </li>
            )}
          </ol>
        )}
      </div>

      <Composer
        input={input}
        text={text}
        onText={setText}
        onSend={() => send(text)}
        busy={busy}
        files={real}
        work={chat}
        actions={tools}
        commands={tools}
        job={actions.length > 0 || real ? job : null}
        placeholder={
          context.length ? 'Ask about this' : real ? 'Ask about this work, or type / for more' : 'Search your notes, or type / for more'
        }
        tray={
          editing ? (
            <div className="tray">
              <span className="chip">
                <span>Sending this replaces what came after</span>
                <button
                  type="button"
                  aria-label="Leave it as it was"
                  onClick={() => {
                    setEditing(null)
                    setText('')
                    update({ context: [] })
                  }}
                >
                  <X />
                </button>
              </span>
            </div>
          ) : undefined
        }
      />
    </div>
  )
}
