import { Check, ChevronDown } from 'lucide-react'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { useStore } from '@/lib/store'

export function FolderItems({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  const folders = useStore((s) => s.folders)
  return [{ id: '', name: 'No folder' }, ...folders].map((f) => (
    <MenuItem key={f.id} onSelect={() => onPick(f.id)}>
      {f.name || 'Untitled folder'}
      {value !== undefined && value === f.id && (
        <span className="menu-check">
          <Check />
        </span>
      )}
    </MenuItem>
  ))
}

export function FolderPicker({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const name = useStore((s) => s.folders.find((f) => f.id === value)?.name)
  return (
    <Menu>
      <MenuTrigger className="picker press">
        <span>{name ?? 'No folder'}</span> <ChevronDown />
      </MenuTrigger>
      <MenuContent align="start" className="picker-menu">
        <FolderItems value={value} onPick={onPick} />
      </MenuContent>
    </Menu>
  )
}
