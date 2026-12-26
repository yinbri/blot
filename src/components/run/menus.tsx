import { ChevronDown, CircleHelp, Eye, ShieldCheck, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Brand } from '@/components/Brand'
import { Menu, MenuChoice, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { EFFORTS, effortName, findAgents, modelName, useRuns, type Access, type Agent, type Job } from '@/lib/runs'

const SETUP: Record<string, { install: string; signIn: string; url: string }> = {
  claude: { install: 'Install Claude Code', signIn: 'claude auth login', url: 'https://code.claude.com/docs' },
  codex: { install: 'Install the Codex CLI', signIn: 'codex login', url: 'https://developers.openai.com/codex/cli' },
  gemini: { install: 'Install the Antigravity CLI', signIn: 'agy login', url: 'https://antigravity.google/docs/cli' },
}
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

/** Which model does a job, and how hard it thinks. */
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
  const every = useRuns((s) => s.agents)
  const agents = only && every ? every.filter((a) => only.includes(a.id)) : every
  const ready = agents?.filter((a) => a.state === 'ready') ?? []
  const all = ready.flatMap((a) => a.models.map(([model, name]) => ({ provider: a.id, model, name })))
  // Two from each company up front; the rest are under More models.
  const top = ready.flatMap((a) => all.filter((m) => m.provider === a.id).slice(0, 2))
  if (!top.some((m) => m.model === job.model)) top.push(...all.filter((m) => m.model === job.model))
  const isIt = (m: { provider: string; model: string }) => m.provider === job.provider && m.model === job.model
  const pick = (m: { provider: string; model: string }) => onChange({ ...job, provider: m.provider, model: m.model })
  return (
    <Menu onOpenChange={(open) => open && void findAgents()}>
      <MenuTrigger className="pill press" aria-label={`${label}: ${modelName(agents, job)}, ${effortName(job.effort)} effort`}>
        <Brand id={job.provider} />{' '}
        <b className="pill-name">{short ? modelName(agents, job).replace(/^(Claude|Gemini) /, '') : modelName(agents, job)}</b>{' '}
        <span>{effortName(job.effort)}</span> <ChevronDown />
      </MenuTrigger>
      <MenuContent
        align={align}
        onKeyDown={(e) => {
          const m = /^[1-9]$/.test(e.key) && top[Number(e.key) - 1]
          if (!m) return
          e.preventDefault()
          pick(m)
          ;(e.target as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        }}
      >
        {!agents && <p className="menu-label">Looking for your agents</p>}
        {top.map((m, i) => (
          <MenuChoice
            key={m.provider + m.model}
            chosen={isIt(m)}
            hint={String(i + 1)}
            onSelect={() => pick(m)}
            mark={<Brand id={m.provider} />}
          >
            {m.name}
          </MenuChoice>
        ))}
        {agents
          ?.filter((a) => a.state !== 'ready')
          .map((a) => (
            <MenuItem key={a.id} className="menu-quiet" onSelect={() => showSetup(a)}>
              <Brand id={a.id} /> {a.name} <span className="menu-value">{a.state === 'missing' ? 'Not installed' : 'Signed out'}</span>
            </MenuItem>
          ))}
        <hr />
        <MenuSub label="Effort" value={effortName(job.effort)}>
          {EFFORTS.map(([id, name]) => (
            <MenuChoice key={id} chosen={job.effort === id} onSelect={() => onChange({ ...job, effort: id })}>
              {name}
            </MenuChoice>
          ))}
        </MenuSub>
        {all.length > top.length && (
          <MenuSub label="More models">
            {ready.map((a, i) => (
              <div key={a.id} role="group" aria-label={a.name}>
                {i > 0 && <hr />}
                <p className="menu-label menu-brand">
                  <Brand id={a.id} size={14} /> {a.name}
                </p>
                {a.models.map(([model, name]) => (
                  <MenuChoice key={model} chosen={isIt({ provider: a.id, model })} onSelect={() => pick({ provider: a.id, model })}>
                    {name}
                  </MenuChoice>
                ))}
              </div>
            ))}
          </MenuSub>
        )}
      </MenuContent>
    </Menu>
  )
}

export const ACCESS: { id: Access; name: string; about: string; Icon: typeof Eye }[] = [
  { id: 'ask', name: 'Ask me', about: 'Stop after each change so I can look first', Icon: Eye },
  { id: 'auto', name: 'Work alone', about: 'Only in its own copy, with no internet', Icon: ShieldCheck },
  { id: 'full', name: 'Full access', about: 'The writer can use the internet and any file on this computer', Icon: TriangleAlert },
]
export function AccessItems({ access, onChange }: { access: Access; onChange: (a: Access) => void }) {
  return ACCESS.map(({ id, name, about, Icon }) => (
    <MenuChoice key={id} chosen={access === id} about={about} Icon={Icon} onSelect={() => onChange(id)}>
      {name}
    </MenuChoice>
  ))
}
export function AccessMenu({ access, onChange }: { access: Access; onChange: (a: Access) => void }) {
  const { name, Icon } = ACCESS.find((a) => a.id === access)!
  return (
    <Menu>
      <MenuTrigger className="pill press">
        <Icon /> {name} <ChevronDown />
      </MenuTrigger>
      <MenuContent align="start" className="menu-wide">
        <p className="menu-label">How should agents work?</p>
        <AccessItems access={access} onChange={onChange} />
      </MenuContent>
    </Menu>
  )
}

/** A plain list to pick one from, like which shell to use. */
export function PickMenu({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { id: string; name: string }[]
  onChange: (id: string) => void
}) {
  return (
    <Menu>
      <MenuTrigger className="pill press" aria-label={`${label}: ${options.find((o) => o.id === value)?.name ?? 'none'}`}>
        {options.find((o) => o.id === value)?.name ?? <CircleHelp />} <ChevronDown />
      </MenuTrigger>
      <MenuContent align="end">
        {options.map((o) => (
          <MenuChoice key={o.id} chosen={o.id === value} onSelect={() => onChange(o.id)}>
            {o.name}
          </MenuChoice>
        ))}
      </MenuContent>
    </Menu>
  )
}
