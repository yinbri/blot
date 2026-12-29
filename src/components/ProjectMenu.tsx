import { ChevronsUpDown, FileCode, FileType, FolderOpen, FolderSearch, Import } from 'lucide-react'
import { useEffect } from 'react'
import { Blot } from '@/components/blot/Blot'
import { FolderIcon } from '@/components/icons'
import { toast } from 'sonner'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { desktop, type ProjectAction } from '@/lib/desktop'
import { keepNotesAs, project, saveBefore } from '@/lib/store'

const act = async (action: ProjectAction, dir?: string) => {
  try {
    if (action !== 'show' && !(await saveBefore())) return
    await desktop?.project(action, dir)
  } catch (e) {
    // Electron puts its own words in front of the message.
    toast.error('That didn’t work', { description: String((e as Error).message).replace(/^.*?Error: /, '') })
  }
}

/** Switches how notes are kept on disk, and says how it went. */
const keepAs = async (format: 'markdown' | 'html') => {
  try {
    const did = await keepNotesAs(format)
    if (!did) return
    if (format === 'html') return void toast(`${did.notes} notes are kept as HTML files again`)
    toast(`${did.notes} notes are now markdown files`, {
      description: `${did.whole ? `${did.whole} had to stay as HTML inside their file. ` : ''}The files they were are in the “Before markdown” folder.`,
      action: { label: 'Show files', onClick: () => void desktop?.project('show') },
      duration: 12_000,
    })
  } catch (e) {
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
        {project?.markdown ? (
          <MenuItem onSelect={() => void keepAs('html')}>
            <FileCode /> Keep notes as HTML files
          </MenuItem>
        ) : (
          <MenuItem onSelect={() => void keepAs('markdown')}>
            <FileType /> Keep notes as markdown files
          </MenuItem>
        )}
        <MenuItem onSelect={() => void act('show')}>
          <FolderSearch /> Show files
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}
