import { Check, ChevronDown, CircleAlert, CircleHelp, History, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Blot } from '@/components/blot/Blot'
import type { Animal } from '@/components/blot/sprite'
import { Brand } from '@/components/Brand'
import { CouncilIcon, DecisionsIcon } from '@/components/icons'
import { JobMenu } from '@/components/run/menus'
import { Button } from '@/components/ui/button'
import { Menu, MenuChoice, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import {
  convene,
  decide,
  FEWEST,
  isLive,
  keepLineup,
  letterOf,
  lineup,
  MOST_SEATS,
  openCouncil,
  PERSONA_IDS,
  PERSONAS,
  removeCouncil,
  seatOf,
  stateOf,
  stopCouncil,
  useLive,
} from '@/lib/council'
import { desktop } from '@/lib/desktop'
import { findAgents, modelName, NOTE_AGENTS, useRuns, type Job } from '@/lib/runs'
import { go, useStore, type Council, type Said, type Seat, type Turn } from '@/lib/store'
import { ago, uid } from '@/lib/utils'

/** A member's face: the animal of that temper, in its colour. */
const FACES: Record<string, Animal> = {
  skeptic: 'shark',
  builder: 'crab',
  advocate: 'starfish',
  dreamer: 'jelly',
  historian: 'turtle',
  minimalist: 'fish',
}
function Face({ seat, mood, size = 30 }: { seat: Seat; mood?: 'idle' | 'thinking' | 'writing' | 'happy'; size?: number }) {
  return (
    <span className="seat-face" data-ink={PERSONAS[seat.persona].ink}>
      <Blot size={size} mood={mood} kind={FACES[seat.persona] ?? 'puffer'} />
    </span>
  )
}
function Who({ seat, letter }: { seat: Seat; letter?: string }) {
  const agents = useRuns((s) => s.agents)
  return (
    <span className="seat-who" data-ink={PERSONAS[seat.persona].ink}>
      <b>{PERSONAS[seat.persona].name}</b>
      <span>
        <Brand id={seat.job.provider} size={12} /> {modelName(agents, seat.job)}
        {letter && <i title="How the others saw this member: by letter, never by name">{letter}</i>}
      </span>
    </span>
  )
}

/** Who sits on the next council. Once it has met, its seats stay as they were. */
function Seats({ seats, chair, onChange }: { seats: Seat[]; chair: Job; onChange: (seats: Seat[], chair: Job) => void }) {
  const set = (id: string, patch: Partial<Seat>) =>
    onChange(
      seats.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      chair,
    )
  const spare = PERSONA_IDS.find((p) => !seats.some((s) => s.persona === p)) ?? 'skeptic'
  return (
    <div className="seats">
      <ul>
        {seats.map((seat) => (
          <li key={seat.id} className="seat" data-ink={PERSONAS[seat.persona].ink}>
            <Face seat={seat} size={44} />
            <Menu>
              <MenuTrigger className="seat-persona press" aria-label={`${PERSONAS[seat.persona].name}. Change this member’s temper`}>
                <b>{PERSONAS[seat.persona].name}</b> <ChevronDown />
              </MenuTrigger>
              <MenuContent align="start" className="menu-wide">
                <p className="menu-label">How this member thinks</p>
                {PERSONA_IDS.map((p) => (
                  <MenuChoice
                    key={p}
                    chosen={p === seat.persona}
                    about={PERSONAS[p].about}
                    mark={<i className="seat-dot" data-ink={PERSONAS[p].ink} />}
                    onSelect={() => set(seat.id, { persona: p })}
                  >
                    {PERSONAS[p].name}
                  </MenuChoice>
                ))}
              </MenuContent>
            </Menu>
            <p>{PERSONAS[seat.persona].about}</p>
            <JobMenu
              job={seat.job}
              label="Which model sits here"
              short
              only={NOTE_AGENTS}
              align="start"
              onChange={(job) => set(seat.id, { job })}
            />
            {seats.length > FEWEST && (
              <button
                className="seat-out press"
                aria-label={`Remove the ${PERSONAS[seat.persona].name}`}
                title="Remove this seat"
                onClick={() =>
                  onChange(
                    seats.filter((s) => s.id !== seat.id),
                    chair,
                  )
                }
              >
                <X />
              </button>
            )}
          </li>
        ))}
        {seats.length < MOST_SEATS && (
          <li>
            <button
              className="seat seat-add press"
              onClick={() => onChange([...seats, { id: uid(), persona: spare, job: seats[seats.length - 1].job }], chair)}
            >
              <Plus /> Add a seat
            </button>
          </li>
        )}
      </ul>
      <p className="seats-chair">
        The chair, who says where they came out
        <JobMenu job={chair} label="Who chairs" short only={NOTE_AGENTS} align="start" onChange={(job) => onChange(seats, job)} />
      </p>
    </div>
  )
}

/** What one member said in one round. */
function Voice({
  council,
  seat,
  said,
  waiting,
  second,
}: {
  council: Council
  seat: Seat
  said?: Said
  waiting: boolean
  second?: boolean
}) {
  const faces = (letters: string[] | undefined) =>
    (letters ?? []).flatMap((l) => {
      const other = seatOf(council, l)
      return other ? [<i key={l} className="seat-dot" data-ink={PERSONAS[other.persona].ink} title={PERSONAS[other.persona].name} />] : []
    })
  return (
    <li className="voice" data-ink={PERSONAS[seat.persona].ink} data-waiting={(!said && waiting) || undefined}>
      <header>
        <Face seat={seat} mood={!said && waiting ? 'thinking' : 'idle'} />
        <Who seat={seat} letter={letterOf(council, seat.id)} />
        {second && said && !said.failed && (
          <span className="voice-moved" data-moved={said.moved || undefined}>
            {said.moved ? 'Changed its mind' : 'Held its ground'}
          </span>
        )}
      </header>
      {said?.failed ? (
        <p className="voice-failed">
          <CircleAlert /> {said.failed}
        </p>
      ) : said ? (
        <>
          <p className="voice-position">{said.position}</p>
          <p>{said.text}</p>
          {said.mind && (
            <p className="voice-mind">
              <b>Would change its mind if:</b> {said.mind}
            </p>
          )}
          {second && (!!said.agrees?.length || !!said.disputes?.length) && (
            <p className="voice-sides">
              {!!said.agrees?.length && <span>Sides with {faces(said.agrees)}</span>}
              {!!said.disputes?.length && <span>Still disputes {faces(said.disputes)}</span>}
            </p>
          )}
        </>
      ) : (
        <p className="voice-wait">{waiting ? (second ? 'Reading the others' : 'Thinking alone') : 'Didn’t get to speak'}</p>
      )}
    </li>
  )
}

const STAND = { for: 'For', against: 'Against', unsure: 'Unsure' }
function VerdictCard({ council, turn, onAnswer }: { council: Council; turn: Turn; onAnswer: (q: string) => void }) {
  const v = turn.verdict!
  const yes = v.votes.filter((x) => x.stands === 'for').length
  const names = (letters: string[]) =>
    letters
      .map((l) => seatOf(council, l))
      .filter(Boolean)
      .map((s) => PERSONAS[s!.persona].name)
      .join(', ')
  return (
    <section className="verdict" aria-label="Where the council came out">
      <p className="verdict-tally">
        <b>
          {yes} of {v.votes.length}
        </b>{' '}
        {yes === v.votes.length ? 'agree' : 'for'}
        <span className="verdict-votes">
          {v.votes.map((vote) => {
            const seat = seatOf(council, vote.who)
            return seat ? (
              <span
                key={vote.who}
                data-stands={vote.stands}
                title={`${PERSONAS[seat.persona].name}: ${STAND[vote.stands]}${vote.note ? `. ${vote.note}` : ''}`}
              >
                <Face seat={seat} size={22} />
                {vote.stands === 'for' ? <Check /> : vote.stands === 'against' ? <X /> : <CircleHelp />}
              </span>
            ) : null
          })}
        </span>
      </p>
      <h3>{v.recommendation}</h3>
      {v.because && (
        <p className="verdict-row" data-row="because">
          <span>Because</span> {v.because}
        </p>
      )}
      {v.instead && (
        <p className="verdict-row" data-row="instead">
          <span>Instead of</span> {v.instead}
        </p>
      )}
      {v.agreed.length > 0 && (
        <div className="verdict-list" data-list="agreed">
          <h4>Everyone agrees</h4>
          <ul>
            {v.agreed.map((a) => (
              <li key={a}>
                <Check /> {a}
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.split.length > 0 && (
        <div className="verdict-list" data-list="split">
          <h4>Still split</h4>
          <ul>
            {v.split.map((s) => (
              <li key={s.point}>
                <CircleHelp />
                <div>
                  <b>{s.point}</b>
                  {s.views.map((view) => (
                    <p key={view.says}>
                      <em>{names(view.who)}:</em> {view.says}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.ask && (
        <p className="verdict-ask">
          <b>What would settle it:</b> {v.ask}
        </p>
      )}
      <footer>
        {turn.decided ? (
          <Button variant="outline" size="sm" onClick={() => go('decisions')}>
            <DecisionsIcon data-tone="decisions" /> Saved as a decision
          </Button>
        ) : (
          <Button size="sm" onClick={() => decide(council, turn)}>
            <DecisionsIcon /> Agree, and save as a decision
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => onAnswer(v.ask ? '' : 'I don’t agree, because ')}>
          {v.ask ? 'Answer it' : 'Push back'}
        </Button>
      </footer>
    </section>
  )
}

function TurnView({ council, turn, onAnswer }: { council: Council; turn: Turn; onAnswer: (q: string) => void }) {
  useLive()
  const state = stateOf(turn)
  const live = isLive(turn)
  const spoke = council.seats.filter((s) => turn.first[s.id] && !turn.first[s.id].failed)
  const second = state !== 'first' && (Object.keys(turn.second).length > 0 || (live && state === 'second'))
  return (
    <article className="turn">
      <p className="turn-question">{turn.question}</p>
      <h2>
        <span>1</span> Each on their own
      </h2>
      <ul className="voices">
        {council.seats.map((seat) => (
          <Voice key={seat.id} council={council} seat={seat} said={turn.first[seat.id]} waiting={live && state === 'first'} />
        ))}
      </ul>
      {second && (
        <>
          <h2>
            <span>2</span> After reading each other, without names
          </h2>
          <ul className="voices">
            {spoke.map((seat) => (
              <Voice key={seat.id} council={council} seat={seat} said={turn.second[seat.id]} waiting={live && state === 'second'} second />
            ))}
          </ul>
        </>
      )}
      {live && state === 'chair' && (
        <p className="turn-note">
          <Blot size={22} mood="writing" /> The chair is weighing what they said
        </p>
      )}
      {turn.verdict && <VerdictCard council={council} turn={turn} onAnswer={onAnswer} />}
      {state === 'stopped' && <p className="turn-note">Stopped before the council came out.</p>}
      {state === 'failed' && (
        <p className="turn-note" data-failed>
          <CircleAlert /> {turn.problem}
        </p>
      )}
    </article>
  )
}

export function CouncilView() {
  const councils = useStore((s) => s.councils)
  const id = useStore((s) => s.councilId)
  const council = councils.find((c) => c.id === id)
  const agents = useRuns((s) => s.agents)
  const running = useLive()
  // The agents arrive a moment after the page does, and the usual line-up is made from them. Yours replaces it.
  // lineup() reads the agents from their own store, so it has to be worked out again when they arrive.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const usual = useMemo(() => lineup(), [agents])
  const [chosen, setSetup] = useState<ReturnType<typeof lineup> | null>(null)
  const setup = chosen ?? usual
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => void findAgents(), [])
  const live = !!council?.turns.some(isLive)
  const marks = council ? `${council.turns.length} ${council.turns.at(-1)?.state} ${running}` : ''
  useEffect(() => void (marks && end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })), [marks])
  const ready = agents?.some((a) => a.state === 'ready' && NOTE_AGENTS.includes(a.id))
  const ask = () => {
    const question = text.trim()
    if (!question || live) return
    setText('')
    if (!council) keepLineup(setup)
    void convene(question, setup.seats, setup.chair, council?.id)
  }
  const answer = (start: string) => {
    setText(start)
    requestAnimationFrame(() => input.current?.focus())
  }
  return (
    <div className="scroll">
      <div className="page council">
        <header className="page-head">
          <h1>
            <CouncilIcon data-tone="council" /> Council
          </h1>
          <p className="aside">Several models, one question</p>
          <div className="council-tools">
            {councils.length > 0 && (
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <History /> Earlier <ChevronDown />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end" className="menu-wide">
                  {/* Every council that was kept, however many: the list scrolls. */}
                  <div className="menu-list">
                    {councils.map((c) => (
                      <MenuChoice key={c.id} chosen={c.id === id} about={ago(c.started)} onSelect={() => openCouncil(c.id)}>
                        {c.turns[0]?.question.slice(0, 60) || 'Untitled'}
                      </MenuChoice>
                    ))}
                  </div>
                  {council && (
                    <>
                      <hr />
                      <MenuItem danger onSelect={() => removeCouncil(council)}>
                        <Trash2 /> Remove this council
                      </MenuItem>
                    </>
                  )}
                </MenuContent>
              </Menu>
            )}
            {council && (
              <Button variant="outline" size="sm" onClick={() => openCouncil()}>
                <Plus /> New
              </Button>
            )}
          </div>
        </header>
        {council ? (
          <>
            <ul className="council-seats" aria-label="Who sits on this council">
              {council.seats.map((seat) => (
                <li key={seat.id}>
                  <Face seat={seat} size={22} /> <Who seat={seat} />
                </li>
              ))}
            </ul>
            {council.turns.map((turn) => (
              <TurnView key={turn.id} council={council} turn={turn} onAnswer={answer} />
            ))}
          </>
        ) : (
          <div className="council-fresh">
            <h2>Ask a few models that don’t think alike</h2>
            <p>
              Each answers alone, then reads the others without knowing who said what, and answers once more. A chair tells you where they
              agree, where they don’t, and what they’d do. Agreeing is left to you.
            </p>
            <Seats seats={setup.seats} chair={setup.chair} onChange={(seats, chair) => setSetup({ seats, chair })} />
          </div>
        )}
        <form
          className="council-ask"
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
        >
          <textarea
            ref={input}
            rows={2}
            aria-label={council ? 'Say more to the council' : 'What should the council weigh'}
            disabled={!desktop}
            value={text}
            placeholder={
              !desktop
                ? 'Open Blot’s desktop app to call a council'
                : council
                  ? 'Push back, answer their question, or ask what’s next'
                  : 'What should they weigh? “Should tabs close with a middle click, or only the button?”'
            }
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              ask()
            }}
          />
          <footer>
            <span>
              {!desktop
                ? 'Desktop app only'
                : agents && !ready
                  ? 'Sign in to Claude or Codex first'
                  : 'Members get your question and your decisions, and nothing else: no files, no tools, no internet.'}
            </span>
            {live ? (
              <Button type="button" variant="outline" size="sm" onClick={() => council && stopCouncil(council)}>
                Stop
              </Button>
            ) : (
              <Button type="submit" size="sm" disabled={!text.trim() || !desktop || (!!agents && !ready)}>
                {council ? 'Ask again' : 'Call the council'}
              </Button>
            )}
          </footer>
        </form>
        <div ref={end} />
      </div>
    </div>
  )
}
