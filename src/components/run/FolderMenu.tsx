import { Check, ChevronDown, Folder, FolderOpen } from 'lucide-react'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { chooseCode, pickCode, useAgents } from '@/lib/agents'

/** The folders used lately, with the one in use ticked, then the file picker. The same in every menu that picks code. */
export function FolderItems() {
  const code = useAgents((s) => s.code)
  const recent = (code?.recent ?? []).filter((r) => r.here)
  return (
    <>
      {recent.length > 0 && <p className="menu-label">Recent</p>}
      {recent.map((r) => (
        <MenuItem key={r.dir} title={r.dir} onSelect={() => r.dir !== code?.dir && void chooseCode(r.dir)}>
          <Folder /> {r.name}
          {r.dir === code?.dir && <Check className="menu-check" />}
        </MenuItem>
      ))}
      {recent.length > 0 && <hr />}
      <MenuItem onSelect={() => void pickCode()}>
        <FolderOpen /> Open a folder
      </MenuItem>
    </>
  )
}

/** The code folder, by name. Pressing it lists the folders used lately; only "Open a folder" opens the file picker. */
export function FolderMenu({ className, plain }: { className?: string; plain?: boolean }) {
  const code = useAgents((s) => s.code)
  return (
    <Menu>
      <MenuTrigger className={className} title={code?.here ? code.dir : 'Pick the folder with your code'}>
        <Folder /> <span>{code?.here ? code.name : 'Pick a code folder'}</span> {!plain && <ChevronDown />}
      </MenuTrigger>
      <MenuContent align="start">
        <FolderItems />
      </MenuContent>
    </Menu>
  )
}
