import { ChevronDown, CircleHelp, Eye, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react'
import { Menu, MenuChoice, MenuContent, MenuTrigger } from '@/components/ui/menu'
import type { Access } from '@/lib/runs'

export { JobMenu } from '@/components/run/ModelPicker'

export const ACCESS: { id: Access; name: string; about: string; Icon: typeof Eye }[] = [
  { id: 'ask', name: 'Ask me', about: 'Stop after each change so I can look first', Icon: Eye },
  { id: 'auto', name: 'Work alone', about: 'Only in its own copy, with no internet', Icon: ShieldCheck },
  {
    id: 'own',
    name: 'With my setup',
    about: 'Claude Code with my own skills, hooks and tools. Blot can’t keep those off the internet',
    Icon: Sparkles,
  },
  { id: 'full', name: 'Full access', about: 'The writer can use the internet and any file on this computer', Icon: TriangleAlert },
]
export function AccessItems({ access, onChange }: { access: Access; onChange: (a: Access) => void }) {
  return ACCESS.map(({ id, name, about, Icon }) => (
    <MenuChoice key={id} chosen={access === id} about={about} mark={<Icon data-access={id} />} onSelect={() => onChange(id)}>
      {name}
    </MenuChoice>
  ))
}
export function AccessMenu({ access, onChange }: { access: Access; onChange: (a: Access) => void }) {
  const { name, Icon } = ACCESS.find((a) => a.id === access)!
  return (
    <Menu>
      <MenuTrigger className="pill press">
        <Icon data-access={access} /> {name} <ChevronDown />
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
