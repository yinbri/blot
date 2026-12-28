import { ChevronDown, FolderCode, GitBranch, Link2, Plus, Target, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { pictureOf, titleOf } from '@/board/find'
import { Brand, siteBrand } from '@/components/Brand'
import { CodeItems } from '@/components/chat/Composer'
import { DocIcon, DrawingIcon } from '@/components/icons'
import { Menu, MenuContent, MenuTrigger } from '@/components/ui/menu'
import { desktop } from '@/lib/desktop'
import { pickCode, refreshCode, useAgents } from '@/lib/agents'
import { setChat, useChat } from '@/lib/chat'
import { progressOf } from '@/lib/plan'
import { openDoc, update, useStore } from '@/lib/store'
import { branches, plansOf } from '@/lib/tree'
import { openSide } from '@/lib/work'

function Card({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className="side-card">
      <header>
        <h3>{title}</h3>
        {tools}
      </header>
      {children}
    </section>
  )
}
/** The first few, with the rest a press away. */
function Few<T>({ list, most, children }: { list: T[]; most: number; children: (x: T) => ReactNode }) {
  const [all, setAll] = useState(false)
  return (
    <ul>
      {(all ? list : list.slice(0, most)).map(children)}
      {list.length > most && (
        <li>
          <button className="side-row side-more" onClick={() => setAll(!all)}>
            {all ? 'Show less' : `Show ${list.length - most} more`}
          </button>
        </li>
      )}
    </ul>
  )
}
const Row = ({
  icon,
  name,
  value,
  title,
  onClick,
}: {
  icon: ReactNode
  name: string
  value?: ReactNode
  title?: string
  onClick: () => void
}) => (
  <li>
    <button className="side-row" title={title ?? name} onClick={onClick}>
      {icon} <span>{name}</span> {value && <small>{value}</small>}
    </button>
  </li>
)

function CodeCard() {
  const code = useAgents((s) => s.code)
  const openers = useAgents((s) => s.openers)
  useEffect(refreshCode, [])
  if (!code?.here)
    return (
      <Card title="Code">
        <ul>
          <Row icon={<FolderCode />} name="Pick a code folder" onClick={() => void pickCode()} />
        </ul>
      </Card>
    )
  return (
    <Card title="Code">
      <Menu>
        <MenuTrigger className="side-row" title={code.dir}>
          <FolderCode /> <span>{code.name}</span> <ChevronDown />
        </MenuTrigger>
        <MenuContent align="end">
          <CodeItems openers={openers} />
        </MenuContent>
      </Menu>
      {code.branch && (
        <p className="side-row">
          <GitBranch /> <span>{code.branch}</span>
        </p>
      )}
    </Card>
  )
}

/** What belongs to a piece of work, at a glance: its code, pages and references. */
export function Summary({ id }: { id: string }) {
  const cards = useChat((n) => n.cards)
  /** A drawing needs the width more than these do. */
  const split = useStore((s) => !!s.split || s.view === 'drawing')
  const docs = useStore((s) => s.docs)
  const board = useStore((s) => s.board)
  const drawn = useStore((s) => !!s.drawings[id]?.elements.length)
  const plans = plansOf(docs, id)
  const kept = board.filter((b) => b.on?.includes(id)).sort((a, b) => (b.added ?? 0) - (a.added ?? 0))
  const pictures = kept.filter((b) => pictureOf(b)).slice(0, 4)
  const links = kept.flatMap((b) => (b.type === 'link' ? [b] : []))
  const pages = (branches(docs).get(id) ?? []).filter((d) => d.kind === 'page')
  if (cards === 'closed') return null
  const made: { key: string; node: ReactNode }[] = [
    ...plans.map((p) => {
      const { done, all: checks } = progressOf(p)
      return {
        key: p.id,
        node: (
          <Row
            key={p.id}
            icon={<Target data-tone="plan" />}
            name={p.title || 'Untitled plan'}
            value={checks ? `${done} of ${checks}` : ''}
            onClick={() => openDoc(p.id)}
          />
        ),
      }
    }),
    ...(drawn
      ? [
          {
            key: 'drawing',
            node: <Row key="drawing" icon={<DrawingIcon data-tone="board" />} name="Drawing" onClick={() => openSide(id, 'drawing')} />,
          },
        ]
      : []),
    ...pages.map((d) => ({
      key: d.id,
      node: <Row key={d.id} icon={<DocIcon doc={d} />} name={d.title || 'Untitled'} onClick={() => openDoc(d.id)} />,
    })),
  ]
  const add = (
    <button className="side-tool" aria-label="Add to the board" title="Add to the board" onClick={() => openSide(id, 'refs')}>
      <Plus />
    </button>
  )
  return (
    <aside className="side-cards" aria-label="At a glance" data-pinned={cards === 'open' || undefined} data-split={split || undefined}>
      <button
        className="side-tool side-close"
        aria-label="Hide these cards"
        title="Hide these cards"
        onClick={() => setChat({ cards: 'closed' })}
      >
        <X />
      </button>
      {desktop && <CodeCard />}
      {made.length > 0 && (
        <Card title="In this work">
          <Few list={made} most={5}>
            {(m) => m.node}
          </Few>
        </Card>
      )}
      <Card title="Sources" tools={add}>
        {!kept.length && <p className="side-empty">Pictures and links you put on the board show up here.</p>}
        {pictures.length > 0 && (
          <div className="side-pictures">
            {pictures.map((b) => (
              <button
                key={b.id}
                aria-label={titleOf(b)}
                title={titleOf(b)}
                onClick={() => {
                  openSide(id, 'refs')
                  update({ boardOpen: b.id })
                }}
              >
                <img src={pictureOf(b)} alt="" />
              </button>
            ))}
          </div>
        )}
        {links.length > 0 && (
          <Few list={links} most={3}>
            {(b) => (
              <Row
                key={b.id}
                icon={siteBrand(b.url) ? <Brand id={siteBrand(b.url)} /> : <Link2 />}
                name={titleOf(b)}
                title={b.url}
                onClick={() => {
                  openSide(id, 'refs')
                  update({ boardOpen: b.id })
                }}
              />
            )}
          </Few>
        )}
        {kept.length > 0 && (
          <button className="side-row side-more" onClick={() => openSide(id, 'refs')}>
            View all {kept.length}
          </button>
        )}
      </Card>
    </aside>
  )
}
