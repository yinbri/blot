import { Check, ChevronDown, Search, Star } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Brand } from '@/components/Brand'
import { EFFORTS, effortName, findAgents, modelName, useAgents, type Agent, type Job } from '@/lib/agents'

/*
 * Which model does a job, and how hard it thinks. The layout is T3 Code's model picker (apps/web/src/components/chat:
 * ProviderModelPicker, ModelPickerContent, ModelPickerSidebar, ModelListRow), MIT, rewritten for Blot's agents:
 * a rail of providers with Favorites on top, a search box over one list of models, and a column for effort.
 * See docs/credits.md.
 */

const SETUP: Record<string, { install: string; signIn: string; url: string }> = {
  claude: { install: 'Install Claude Code', signIn: 'claude auth login', url: 'https://code.claude.com/docs' },
  codex: { install: 'Install the Codex CLI', signIn: 'codex login', url: 'https://developers.openai.com/codex/cli' },
  gemini: { install: 'Install the Antigravity CLI', signIn: 'agy login', url: 'https://antigravity.google/docs/cli' },
}
const notReady = (a: Agent) => (a.state === 'missing' ? 'Not installed' : 'Signed out')
const showSetup = (a: Agent) =>
  toast(a.state === 'missing' ? `${a.name} isn’t installed` : `${a.name} isn’t signed in`, {
    description: `${a.state === 'missing' ? `${SETUP[a.id].install}, then run` : 'In a terminal, run'} ${SETUP[a.id].signIn}`,
    duration: 12_000,
    action: { label: 'Check again', onClick: () => findAgents(true) },
    cancel:
      a.state === 'missing'
        ? { label: 'How', onClick: () => void window.open(SETUP[a.id].url, '_blank', 'noopener,noreferrer') }
        : undefined,
  })

/* Favorites are yours across every project, so they live with the app and not in a project's files. */
const FAVES = 'blot:model-favorites'
const keyOf = (m: { provider: string; model: string }) => `${m.provider}/${m.model}`
const listeners = new Set<() => void>()
let faves: string[] = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(FAVES) ?? '[]') as unknown
    return Array.isArray(saved) ? saved.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
})()
const toggleFave = (key: string) => {
  faves = faves.includes(key) ? faves.filter((k) => k !== key) : [...faves, key]
  localStorage.setItem(FAVES, JSON.stringify(faves))
  listeners.forEach((l) => l())
}
const useFaves = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => faves,
  )

type Model = { provider: string; model: string; name: string; by: string }

function Content({ job, agents, onChange, onClose }: { job: Job; agents: Agent[]; onChange: (j: Job) => void; onClose: () => void }) {
  const starred = useFaves()
  const ready = agents.filter((a) => a.state === 'ready')
  const all: Model[] = ready.flatMap((a) => a.models.map(([model, name]) => ({ provider: a.id, model, name, by: a.name })))
  const [tab, setTab] = useState(() => (ready.some((a) => a.id === job.provider) ? job.provider : (ready[0]?.id ?? 'favorites')))
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const rail = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [mark, setMark] = useState<number | null>(null)
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const searching = words.length > 0
  const shown = searching
    ? all.filter((m) => words.every((w) => `${m.name} ${m.model} ${m.by}`.toLowerCase().includes(w)))
    : tab === 'favorites'
      ? all.filter((m) => starred.includes(keyOf(m)))
      : all.filter((m) => m.provider === tab)
  const active = Math.min(at, Math.max(shown.length - 1, 0))

  // The bar beside the chosen provider slides to wherever that provider's button is.
  useLayoutEffect(() => {
    const item = rail.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`)
    setMark(item ? item.offsetTop + item.offsetHeight / 2 - 10 : null)
  }, [tab, agents.length])
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [active, tab, query])

  const pick = (m: Model) => {
    onChange({ ...job, provider: m.provider, model: m.model })
    onClose()
  }
  const open = (next: string) => {
    setTab(next)
    setQuery('')
    setAt(0)
  }
  return (
    <div
      className="mp-body"
      onKeyDown={(e) => {
        // Alt and a number picks one of the first nine without reaching for it.
        const jump = e.altKey && /^[1-9]$/.test(e.key) && shown[Number(e.key) - 1]
        if (jump) {
          e.preventDefault()
          pick(jump)
        }
      }}
    >
      <div className="mp-pick" data-searching={searching || undefined}>
        {!searching && (
          <div className="mp-rail" role="toolbar" aria-label="Providers" aria-orientation="vertical">
            <div ref={rail} className="mp-rail-in">
              {mark !== null && <i className="mp-mark" style={{ top: mark }} />}
              <button
                type="button"
                data-tab="favorites"
                aria-label="Favorites"
                title="Favorites"
                aria-pressed={tab === 'favorites'}
                onClick={() => open('favorites')}
              >
                <Star className="mp-star-on" />
              </button>
              <hr />
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  data-tab={a.id}
                  aria-label={a.state === 'ready' ? a.name : `${a.name}: ${notReady(a)}`}
                  title={a.state === 'ready' ? a.name : `${a.name}: ${notReady(a)}`}
                  aria-pressed={tab === a.id}
                  data-off={a.state !== 'ready' || undefined}
                  onClick={() => (a.state === 'ready' ? open(a.id) : showSetup(a))}
                >
                  <Brand id={a.id} size={20} />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mp-main">
          <label className="mp-search">
            <span>
              <Search />
              <input
                autoFocus
                value={query}
                placeholder="Search models..."
                aria-label="Search models"
                role="combobox"
                aria-expanded
                aria-controls="mp-list"
                onChange={(e) => {
                  setQuery(e.target.value)
                  setAt(0)
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    if (shown.length) setAt((active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length)
                  } else if (e.key === 'Enter' && shown[active]) {
                    e.preventDefault()
                    pick(shown[active])
                  }
                }}
              />
            </span>
          </label>
          <div ref={list} id="mp-list" className="mp-list" role="listbox" aria-label="Models">
            {shown.map((m, i) => {
              const key = keyOf(m)
              const fave = starred.includes(key)
              const chosen = m.provider === job.provider && m.model === job.model
              return (
                <div
                  key={key}
                  role="option"
                  aria-selected={chosen}
                  className="mp-row"
                  data-active={i === active || undefined}
                  onPointerMove={() => i !== active && setAt(i)}
                  onClick={() => pick(m)}
                >
                  <Brand id={m.provider} size={16} />
                  <span className="mp-name" title={m.name}>
                    {m.name}
                  </span>
                  {chosen && <Check className="mp-check" />}
                  <span className="mp-end">
                    <button
                      type="button"
                      className="mp-fave"
                      // In Favorites every row is starred, so the star only shows when you point at the row.
                      data-on={(fave && tab !== 'favorites') || undefined}
                      data-starred={fave || undefined}
                      aria-label={fave ? 'Remove from favorites' : 'Add to favorites'}
                      title={fave ? 'Remove from favorites' : 'Add to favorites'}
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleFave(key)
                      }}
                    >
                      <Star />
                    </button>
                    {i < 9 && <kbd>Alt+{i + 1}</kbd>}
                  </span>
                </div>
              )
            })}
            {shown.length === 0 && (
              <p className="mp-empty">
                {!searching && tab === 'favorites' ? 'No favorites yet' : agents.length ? 'No models found' : 'Looking for your agents'}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="mp-effort" role="radiogroup" aria-label="Effort">
        <p>Effort</p>
        {EFFORTS.map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={job.effort === id}
            className="mp-row"
            onClick={() => onChange({ ...job, effort: id })}
          >
            <span className="mp-name">{name}</span>
            {job.effort === id && <Check className="mp-check" />}
          </button>
        ))}
      </div>
    </div>
  )
}

export function JobMenu({
  job,
  label,
  only,
  short,
  align = 'end',
  onChange,
}: {
  /** The logo already says whose it is. */ short?: boolean
  job: Job
  label: string
  /** Leaves the others out. */ only?: string[]
  align?: 'start' | 'end'
  onChange: (j: Job) => void
}) {
  const every = useAgents((s) => s.agents)
  const agents = only && every ? every.filter((a) => only.includes(a.id)) : every
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) void findAgents()
      }}
    >
      <Popover.Trigger className="pill press" aria-label={`${label}: ${modelName(agents, job)}, ${effortName(job.effort)} effort`}>
        <Brand id={job.provider} />{' '}
        <b className="pill-name">{short ? modelName(agents, job).replace(/^(Claude|Gemini) /, '') : modelName(agents, job)}</b>{' '}
        <span>{effortName(job.effort)}</span> <ChevronDown />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="mp" align={align} sideOffset={6} collisionPadding={8} aria-label="Choose model">
          <Content job={job} agents={agents ?? []} onChange={onChange} onClose={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
