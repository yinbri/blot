import {
  AArrowDown,
  Copy,
  CopyPlus,
  Ellipsis,
  MessageCircleMore,
  MoveHorizontal,
  Palette,
  Smile,
  Target,
  Trash2,
  Type,
  WandSparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { openAppearance } from '@/components/Appearance'
import { pickIcon } from '@/components/IconPicker'
import { MoveMenu, WorkItems } from '@/components/Sidebar'
import { INKS, type Ink } from './colors'
import { Button } from '@/components/ui/button'
import { Menu, MenuCheck, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { askAbout, canDo } from '@/lib/note-agent'
import { deletePage, duplicatePage, patchDoc, type Doc } from '@/lib/store'

const escape = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
/** Text with a line per block, for counting and plain pasting. */
function plain(html: string) {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  return [...body.querySelectorAll('p, h1, h2, h3, summary, pre')].map((el) => el.textContent ?? '').join('\n')
}

export async function copyPage(doc: Doc) {
  const title = doc.title || 'Untitled'
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([`<h1>${escape(title)}</h1>${doc.html}`], { type: 'text/html' }),
        'text/plain': new Blob([`${title}\n\n${plain(doc.html)}`], { type: 'text/plain' }),
      }),
    ])
    toast(doc.kind === 'plan' ? 'Plan copied' : 'Page copied')
  } catch {
    toast.error('Copying was blocked by the browser')
  }
}

/** The light set from styles.css, because a saved page has to carry its own. */
const PRINT: Record<Ink, string> = {
  gray: '#5f5f5f',
  red: '#b23a35',
  orange: '#a8512f',
  yellow: '#7d5f0c',
  green: '#3f7040',
  teal: '#1f706c',
  blue: '#3f63ad',
  purple: '#75509b',
  pink: '#a8437a',
}
/** The page on its own, to send to someone or open in any browser. */
export function savePage(doc: Doc, name: string) {
  const style =
    'body{max-width:44rem;margin:3rem auto;padding:0 1.5rem;font:16px/1.6 "Segoe UI",system-ui,sans-serif}img{max-width:100%}[data-callout]{padding:.8em 1em;border-radius:10px;background:#f6f1df}' +
    INKS.map(
      (c) =>
        `span[data-ink=${c}]{color:${PRINT[c]}}mark[data-ink=${c}],[data-callout][data-ink=${c}]{background:${PRINT[c]}2b;color:inherit}`,
    ).join('')
  const html = `<!doctype html><meta charset="utf-8"><title>${escape(name)}</title><style>${style}</style><h1>${escape(name)}</h1>${doc.html}`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  Object.assign(document.createElement('a'), {
    href: url,
    download: `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'page'}.html`,
  }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function PageMenu({ doc }: { doc: Doc }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Page options">
          <Ellipsis />
        </Button>
      </MenuTrigger>
      <PageOptions doc={doc} align="end" />
    </Menu>
  )
}

export function PageOptions({ doc, align }: { doc: Doc; align: 'start' | 'end' }) {
  const flip = (key: 'mono' | 'small' | 'wide') => (e: Event) => {
    e.preventDefault()
    patchDoc(doc.id, { [key]: !doc[key] })
  }
  const can = canDo(doc)
  const words = plain(doc.html).match(/\S+/g)?.length ?? 0
  const edited = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(doc.updated)
  return (
    <MenuContent align={align} className="page-menu">
      {can.includes('tidy') && (
        <MenuItem onSelect={() => void askAbout('tidy', doc.id)}>
          <WandSparkles /> Clean up
        </MenuItem>
      )}
      {can.includes('feedback') && (
        <MenuItem onSelect={() => void askAbout('feedback', doc.id)}>
          <MessageCircleMore /> Get feedback
        </MenuItem>
      )}
      {can.includes('plan') && (
        <MenuItem onSelect={() => void askAbout('plan', doc.id)}>
          <Target /> Make a plan
        </MenuItem>
      )}
      {can.length > 0 && <hr />}
      <MenuCheck checked={!!doc.mono} onSelect={flip('mono')}>
        <Type /> Mono font
      </MenuCheck>
      <MenuCheck checked={!!doc.small} onSelect={flip('small')}>
        <AArrowDown /> Small text
      </MenuCheck>
      <MenuCheck checked={!!doc.wide} onSelect={flip('wide')}>
        <MoveHorizontal /> Full width
      </MenuCheck>
      <MenuItem onSelect={openAppearance}>
        <Palette /> Look and font
      </MenuItem>
      <hr />
      {doc.kind !== 'day' && (
        <>
          <MenuItem onSelect={() => pickIcon(doc.id)}>
            <Smile /> {doc.icon ? 'Change icon' : 'Add icon'}
          </MenuItem>
          <WorkItems doc={doc} />
          <MoveMenu doc={doc} />
        </>
      )}
      <MenuItem onSelect={() => void copyPage(doc)}>
        <Copy /> Copy {doc.kind === 'plan' ? 'plan' : 'page'}
      </MenuItem>
      {doc.kind !== 'day' && (
        <>
          <MenuItem onSelect={() => duplicatePage(doc.id)}>
            <CopyPlus /> Duplicate
          </MenuItem>
          <MenuItem danger onSelect={() => deletePage(doc.id)}>
            <Trash2 /> Delete {doc.kind}
          </MenuItem>
        </>
      )}
      <hr />
      <p className="menu-foot-text">
        {words} {words === 1 ? 'word' : 'words'}
        <br />
        Edited {edited}
      </p>
    </MenuContent>
  )
}
