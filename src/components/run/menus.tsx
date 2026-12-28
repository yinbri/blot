import { ChevronDown, CircleHelp } from 'lucide-react'
import { Menu, MenuChoice, MenuContent, MenuTrigger } from '@/components/ui/menu'

export { JobMenu } from '@/components/run/ModelPicker'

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
