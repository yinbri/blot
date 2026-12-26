import {
  Check,
  CircleHelp,
  FileText,
  Lightbulb,
  MessageCircleMore,
  Puzzle,
  Search,
  SquarePen,
  Target,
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
import { Composer, type Action } from '@/components/chat/Composer'
import { MessageTools } from '@/components/chat/MessageTools'
import { DecisionsIcon, DrawingIcon, TasksIcon } from '@/components/icons'
import { SourceLink } from '@/components/SourceLink'
import { Button } from '@/components/ui/button'
import { askAbout, canDo, DOING, noteHere, putBack, saveFeedback, showQuote, stopNote, useNoteAgent, type What } from '@/lib/note-agent'
import { Drew, Suggestions, RunCard } from '@/components/run/ChatRun'
import { askLead, canTell, chatHere, giveFeedback, live, planOf, setLead, stepName, stopLead, useLead } from '@/lib/lead'
import { desktop } from '@/lib/desktop'
import { FeedbackMenu } from '@/views/SessionsView'
import { getRuns, noteJob, useRuns } from '@/lib/runs'
import { Tip } from '@/components/ui/tooltip'
import { enter, leave, useStill } from '@/lib/motion'
import { reply } from '@/lib/partner'
import { addTask, getState, openDoc, patchIn, update, useStore, type Context, type Message } from '@/lib/store'
import { uid } from '@/lib/utils'

/** Things worth asking right now, made from what's open and what you've decided. */
function useStarters() {
  const doc = useStore(noteHere)
  const decision = useStore((s) => s.decisions.find((d) => d.title && d.why))
  const title = doc?.title
  return useMemo(
    () => [
      ...(title ? [{ text: `Find notes about “${title}”`, Icon: Search, tone: undefined }] : []),
      ...(decision ? [{ text: `Why did I decide “${decision.title}”?`, Icon: DecisionsIcon, tone: 'decisions' }] : []),
      ...(title ? [{ text: `Add a task to finish “${title}”`, Icon: TasksIcon, tone: 'tasks' }] : []),
    ],
    [title, decision],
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
  plan: { label: 'Make a plan from it', Icon: Target },
}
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

type BubbleProps = { m: Message; onKeep: () => void; last: boolean; busy: boolean; onEdit?: () => void; onAgain?: () => void }
function Bubble({ m, onKeep, last, busy, onEdit, onAgain }: BubbleProps) {
  const patch = (state: 'added' | 'dismissed') =>
    update((s) => ({ messages: patchIn(s.messages, m.id, { proposal: { ...m.proposal!, state } }) }))
  if (m.run)
    return (
      <li className="msg">
        <RunCard id={m.run} last={last} />
      </li>
    )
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
      {m.suggest && <Suggestions m={m} />}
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
  const messages = useMemo(() => all.filter((m) => (m.work ?? '') === chat), [all, chat])
  const name = useStore((s) => s.docs[chat]?.title || 'Untitled')
  /** A piece of work has a lead to talk to. Loose notes only have a search. */
  const lead = !!desktop && !!chat
  const starters = useStarters()
  const planned = useStore(() => lead && !!planOf(chat))
  const leads = [
    { text: planned ? 'Where are we, and what’s next?' : 'What should I settle before planning this?', Icon: Target, tone: 'plan' },
    ...(planned ? [{ text: 'Does the plan still match my note?', Icon: CircleHelp, tone: undefined }] : []),
  ]
  const thinking = useLead((n) => n.thinking)
  const doing = useLead((n) => n.doing)
  const to = useLead((n) => n.to)
  /** The newest card grows as its session reports, so the chat follows it. */
  const latest = useRuns((s) => {
    const r = s.runs.find((x) => x.id === messages.at(-1)?.run)
    return r ? `${r.status} ${r.did?.length} ${r.stages.prove?.note}` : ''
  })
  const session = useRuns((s) => s.runs.find((r) => r.id === to && canTell(r)))
  const context = useStore((s) => s.context)
  /** The message being changed. Sending replaces it and what came after. */
  const [editing, setEditing] = useState<string | null>(null)
  /** The top bar has the space over this panel for the chat's name. */
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById('chat-head')), [])
  const note = useStore(noteHere)
  const agents = useRuns((s) => s.agents)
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
  const busy = mood === 'thinking' || mood === 'writing' || (thinking !== null && !session)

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
  }, [messages, mood, still, working, thinking, to, latest])
  useEffect(() => {
    if (context.length || to) input.current?.focus()
  }, [context.length, to])
  // Moving to other work shouldn't leave you writing to a session you can't see.
  useEffect(() => {
    setLead({ to: null })
    setEditing(null)
  }, [chat])

  /** Takes a message and everything after it out of the chat. Sessions stay, because they still exist. */
  const dropFrom = (id: string) =>
    update((s) => {
      const from = s.messages.findIndex((m) => m.id === id)
      return from < 0 ? {} : { messages: s.messages.filter((m, i) => i < from || (m.work ?? '') !== chat || !!m.run) }
    })
  const send = (raw: string, about: Context[] = getState().context) => {
    const message = raw.trim()
    if (!message || busy) return
    if (editing && !session) dropFrom(editing)
    setEditing(null)
    if (session) {
      setText('')
      void giveFeedback(session, message).then((sent) => (sent ? setLead({ to: null }) : setText(message)))
      return
    }
    if (lead) {
      setText('')
      update({ context: [] })
      return void askLead(message, about)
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
    if (thinking === chat) stopLead()
    // Sessions still going keep their place in the chat.
    update((s) => ({
      messages: s.messages.filter((m) => (m.work ?? '') !== chat || getRuns().runs.some((r) => r.id === m.run && live(r))),
      context: [],
    }))
  }

  const tools: Action[] = [
    ...(lead
      ? [{ label: 'Draw how it fits together', Icon: DrawingIcon, off: busy, run: () => send('Draw how this fits together.') }]
      : []),
    ...actions.map((what) => ({
      label: ACTIONS[what].label,
      Icon: ACTIONS[what].Icon,
      off: !!working,
      run: () => void askAbout(what, note!.id),
    })),
  ]
  const lastAnswer = messages.findLast((m) => m.from === 'blot' && !m.run)?.id

  const head = (
    <>
      <Blot mood={shown} size={24} watch />
      <strong>{lead ? name : 'Blot'}</strong>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={shown + (doing ?? '')}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={leave}
        >
          {working
            ? DOING[working.what]
            : thinking !== null
              ? (doing ?? 'Thinking')
              : lead && shown === 'idle'
                ? 'Led by Blot'
                : LABEL[shown]}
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
                    <Icon data-tone={what === 'plan' ? 'plan' : undefined} /> <span>{label}</span>
                  </button>
                </li>
              )
            })}
            {actions.length > 0 && <hr />}
            {(lead ? leads : starters).map(({ text: s, Icon, tone }) => (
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
                <Button size="sm" variant="ghost" onClick={stopLead}>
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
        files={lead && !session}
        work={chat}
        actions={session ? [] : tools}
        job={actions.length > 0 || lead ? job : null}
        placeholder={
          session
            ? session.asking?.kind === 'question'
              ? 'Your answer'
              : 'What should change?'
            : context.length
              ? 'Ask about this'
              : lead
                ? 'Ask, decide or say what’s next'
                : 'Search your notes'
        }
        tray={
          session ? (
            <div className="tray">
              <span className="chip">
                <span>To {stepName(session)}</span>
                <button type="button" aria-label="Talk to Blot instead" onClick={() => setLead({ to: null })}>
                  <X />
                </button>
              </span>
              {session.asking?.kind !== 'question' && <FeedbackMenu />}
            </div>
          ) : editing ? (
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
