import { ChevronsUpDown, FolderOpen, FolderSearch, Import } from 'lucide-react'
import { useEffect } from 'react'
import { Blot } from '@/components/blot/Blot'
import { FolderIcon } from '@/components/icons'
import { toast } from 'sonner'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { desktop, type ProjectAction } from '@/lib/desktop'
import { project, saveBefore } from '@/lib/store'

const act = async (action: ProjectAction, dir?: string) => {
  try {
    if (action !== 'show' && !(await saveBefore())) return
    await desktop?.project(action, dir)
  } catch (e) {
    // Electron puts its own words in front of the message.
    toast.error('That didn’t work', { description: String((e as Error).message).replace(/^.*?Error: /, '') })
  }
}

/** Answers the project items in the desktop app's own menus. */
export const useProjectMenus = () => useEffect(() => desktop?.onMenu((action) => void act(action)), [])

/** The project you're in, and the way to another. */
export function ProjectMenu() {
  if (!desktop)
    return (
      <p className="project">
        <Blot size={22} /> <span>Blot</span>
      </p>
    )
  return (
    <Menu>
      <MenuTrigger className="project press" title={project?.name}>
        <Blot size={22} /> <span>{project?.name ?? 'No project'}</span> <ChevronsUpDown />
      </MenuTrigger>
      <MenuContent align="start">
        {project?.recent.map((p) => (
          <MenuItem key={p.dir} title={p.dir} onSelect={() => void act('switch', p.dir)}>
            <FolderIcon /> {p.name}
          </MenuItem>
        ))}
        {!!project?.recent.length && <hr />}
        <MenuItem onSelect={() => void act('open')}>
          <FolderOpen /> Open or start a project
        </MenuItem>
        <MenuItem onSelect={() => void act('import')}>
          <Import /> Bring in notes from the browser
        </MenuItem>
        <MenuItem onSelect={() => void act('show')}>
          <FolderSearch /> Show files
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
