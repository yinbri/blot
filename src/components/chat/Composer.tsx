import { ArrowUp, CodeXml, FileText, FolderCode, GitBranch, Mic, Paperclip, Plus, SquareTerminal, X, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { toast } from 'sonner'
import { pictureOf, titleOf } from '@/board/find'
import { Brand, hasBrand } from '@/components/Brand'
import { BoardIcon, FolderIcon } from '@/components/icons'
import { FolderItems } from '@/components/run/FolderMenu'
import { JobMenu } from '@/components/run/menus'
import { Menu, MenuContent, MenuItem, MenuSub, MenuTrigger } from '@/components/ui/menu'
import { attempt, NOTE_AGENTS, pickCode, refreshCode, useAgents, type Job } from '@/lib/agents'
import { attach, pickFiles } from '@/lib/attach'
import { desktop } from '@/lib/desktop'
import { leave, swap } from '@/lib/motion'
import { pickNoteJob } from '@/lib/note-agent'
import { addContext, update, useStore } from '@/lib/store'

export type Action = { label: string; Icon: LucideIcon; off?: boolean; run: () => void }
/** Something to ask for by name: type / in the box. */
export type Command = Action & { name: string }

function PlusMenu({ actions, files, work }: { actions: Action[]; files: boolean; work: string }) {
  const board = useStore((s) => s.board)
  const kept = board
    .filter((b) => b.on?.includes(work))
    .sort((a, b) => (b.added ?? 0) - (a.added ?? 0))
    .slice(0, 12)
  return (
    <Menu>
      <MenuTrigger className="tool-round press" aria-label="Add or ask for something">
        <Plus />
      </MenuTrigger>
      <MenuContent align="start" side="top">
        {files && (
          <>
            <MenuItem onSelect={pickFiles}>
              <Paperclip /> Add a picture or file
            </MenuItem>
            <MenuSub label="From this work’s board" Icon={BoardIcon}>
              {!kept.length && <p className="menu-label">Nothing on it yet</p>}
              {kept.map((b) => (
                <MenuItem key={b.id} onSelect={() => addContext({ id: b.id, label: titleOf(b), itemIds: [b.id] })}>
                  {pictureOf(b) ? <img src={pictureOf(b)} alt="" /> : <FileText />} <span className="menu-name">{titleOf(b)}</span>
                </MenuItem>
              ))}
            </MenuSub>
            {actions.length > 0 && <hr />}
          </>
        )}
        {actions.map(({ label, Icon, off, run }) => (
          <MenuItem key={label} disabled={off} onSelect={run}>
            <Icon /> {label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  )
}

/** Starts the computer's own dictation, which types where the cursor is. */
function talk(input: HTMLTextAreaElement | null) {
  input?.focus()
  if (desktop?.platform === 'darwin') return void attempt('Dictation couldn’t start', () => desktop!.dictate())
  if (desktop?.platform === 'win32')
    return void toast('Press Windows and H to talk', { description: 'Windows types what you say into the message.' })
  toast('Use your computer’s dictation', { description: 'Start it with the cursor here and it types what you say.' })
}

/** The code this chat is about. The branch is read again whenever you come back to the window. */
export function CodePill() {
  const code = useAgents((s) => s.code)
  const openers = useAgents((s) => s.openers)
  useEffect(() => {
    refreshCode()
    addEventListener('focus', refreshCode)
    return () => removeEventListener('focus', refreshCode)
  }, [])
  if (!code?.here)
    return (
      <button type="button" className="quiet-pill press" onClick={() => void pickCode()}>
        <FolderCode /> <span>Pick a code folder</span>
      </button>
    )
  return (
    <Menu>
      <MenuTrigger
        className="quiet-pill press"
        aria-label={`Code: ${code.name}${code.branch ? `, on ${code.branch}` : ''}`}
        title={code.dir}
      >
        <FolderCode /> <span>{code.name}</span>
        {code.branch && (
          <>
            <GitBranch /> <span>{code.branch}</span>
          </>
        )}
      </MenuTrigger>
      <MenuContent align="start" side="top">
        <CodeItems openers={openers} />
      </MenuContent>
    </Menu>
  )
}
const OpenerIcon = ({ id }: { id: string }) =>
  id === 'files' ? <FolderIcon /> : id === 'terminal' ? <SquareTerminal /> : hasBrand(id) ? <Brand id={id} /> : <CodeXml />

/** Which code this is about, then the apps that can open it. */
export const CodeItems = ({ openers }: { openers: { id: string; name: string }[] }) => (
  <>
    <FolderItems />
    {openers.length > 0 && <hr />}
    {openers.length > 0 && <p className="menu-label">Open the code in</p>}
    {openers.map((o) => (
      <MenuItem key={o.id} onSelect={() => void attempt('It couldn’t be opened', () => desktop!.openCode(o.id))}>
        <OpenerIcon id={o.id} /> {o.name}
      </MenuItem>
    ))}
  </>
)

type Props = {
  input: RefObject<HTMLTextAreaElement | null>
  text: string
  onText: (t: string) => void
  onSend: () => void
  placeholder: string
  busy: boolean
  /** Shown in place of the usual things attached. */
  tray?: ReactNode
  /** Pictures and files only make sense when an agent will read them. */
  files: boolean
  work: string
  actions: Action[]
  commands?: Command[]
  job: Job | null
}
export function Composer({ input, text, onText, onSend, placeholder, busy, tray, files, work, actions, commands = [], job }: Props) {
  const context = useStore((s) => s.context)
  const [over, setOver] = useState(false)
  // A slash and nothing after it but a word: the list of things to ask for.
  const typed = /^\/(\S*)$/.exec(text)?.[1].toLowerCase()
  const found = typed === undefined ? [] : commands.filter((c) => c.name.startsWith(typed) || c.label.toLowerCase().includes(typed))
  const [pick, setPick] = useState(0)
  const at = Math.min(pick, Math.max(0, found.length - 1))
  const runCommand = (c: Command) => {
    if (c.off) return
    onText('')
    setPick(0)
    c.run()
  }
  const takes = (list: DataTransfer) => files && [...list.types].includes('Files')
  return (
    <div className="composer-box">
      <form
        className="composer"
        data-over={over || undefined}
        onSubmit={(e) => {
          e.preventDefault()
          onSend()
        }}
        onDragOver={(e) => {
          if (!takes(e.dataTransfer)) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false)
          if (!takes(e.dataTransfer)) return
          e.preventDefault()
          void attach(e.dataTransfer.files)
        }}
      >
        {tray ??
          (context.length > 0 && (
            <div className="tray">
              <AnimatePresence initial={false}>
                {context.map((c) => (
                  <motion.span
                    key={c.id}
                    layout
                    className="chip"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97, transition: leave }}
                    transition={swap}
                  >
                    {c.src ? <img src={c.src} alt="" /> : c.text !== undefined && <FileText />}
                    <span>{c.label}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${c.label}`}
                      onClick={() => update((s) => ({ context: s.context.filter((x) => x.id !== c.id) }))}
                    >
                      <X />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
          ))}
        {found.length > 0 && (
          <ul className="slash-list" role="listbox" aria-label="Things to ask for">
            {found.map((c, i) => (
              <li key={c.name} role="option" aria-selected={i === at} aria-disabled={c.off || undefined}>
                <button type="button" tabIndex={-1} onMouseEnter={() => setPick(i)} onClick={() => runCommand(c)}>
                  <c.Icon /> <span>{c.label}</span> <kbd>/{c.name}</kbd>
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={input}
          rows={1}
          aria-label="Message Blot"
          value={text}
          placeholder={placeholder}
          onChange={(e) => onText(e.target.value)}
          onPaste={(e) => {
            if (!files || !e.clipboardData.files.length) return
            e.preventDefault()
            void attach(e.clipboardData.files)
          }}
          onKeyDown={(e) => {
            if (found.length && !e.nativeEvent.isComposing) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                return setPick((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length)
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                return runCommand(found[at])
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                return onText('')
              }
            }
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            onSend()
          }}
        />
        <div className="composer-foot">
          {(files || actions.length > 0) && <PlusMenu actions={actions} files={files} work={work} />}
          {files && (
            <button
              type="button"
              className="tool-round press"
              aria-label="Upload a picture or file"
              title="Upload a picture or file"
              onClick={pickFiles}
            >
              <Paperclip />
            </button>
          )}
          <button
            type="button"
            className="tool-round press push"
            aria-label="Talk instead of typing"
            title="Talk instead of typing"
            onClick={() => talk(input.current)}
          >
            <Mic />
          </button>
          <button
            type="submit"
            className="send press"
            aria-label="Send"
            title={busy ? 'Wait for the answer first' : text.trim() ? 'Send' : 'Write something first'}
            disabled={busy || !text.trim()}
          >
            <ArrowUp />
          </button>
        </div>
      </form>
      {desktop && (
        <div className="composer-under">
          <CodePill />
          {job && <JobMenu job={job} label="Who answers" short only={NOTE_AGENTS} onChange={pickNoteJob} />}
        </div>
      )}
    </div>
  )
}
