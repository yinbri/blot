import { Plus, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Blot } from '@/components/blot/Blot'
import { DecisionsIcon } from '@/components/icons'
import { SourceLink } from '@/components/SourceLink'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { enter, glide, leave } from '@/lib/motion'
import { getState, patchIn, update, useStore, type Decision } from '@/lib/store'
import { pad, uid } from '@/lib/utils'

const add = () => update((s) => ({ decisions: [{ id: uid(), title: '', why: '', rejected: '' }, ...s.decisions] }))

function Card({ d, n }: { d: Decision; n: number }) {
  const field = (key: 'title' | 'why' | 'rejected', label: string, placeholder: string) => (
    <label className={`field field-${key}`}>
      <span>{label}</span>
      <textarea
        rows={1}
        value={d[key]}
        placeholder={placeholder}
        onChange={(e) => update((s) => ({ decisions: patchIn(s.decisions, d.id, { [key]: e.target.value }) }))}
      />
    </label>
  )
  const remove = () => {
    const before = getState().decisions
    update((s) => ({ decisions: s.decisions.filter((x) => x.id !== d.id) }))
    toast('Decision removed', { action: { label: 'Undo', onClick: () => update({ decisions: before }) } })
  }
  return (
    <motion.li
      layout="position"
      className="decision"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, transition: enter }}
      exit={{ opacity: 0, transition: leave }}
      transition={glide}
    >
      <span className="num">{pad(n)}</span>
      <div>
        {field('title', 'Decision', 'What did you decide?')}
        {field('why', 'Because', 'Why this one?')}
        {field('rejected', 'Instead of', 'What did you turn down?')}
        {d.by && <em className="by">Recorded by {d.by}, from outside Blot</em>}
        {d.source && <SourceLink source={d.source} />}
      </div>
      <Tip label="Remove">
        <Button variant="dangerQuiet" size="icon" aria-label="Remove decision" onClick={remove}>
          <Trash2 />
        </Button>
      </Tip>
    </motion.li>
  )
}

export function DecisionsView() {
  const list = useStore((s) => s.decisions)
  return (
    <div className="scroll">
      <div className="page">
        <header className="page-head">
          <h1>
            <DecisionsIcon data-tone="decisions" /> Decisions
          </h1>
          <p className="aside">What you chose, and why</p>
          <Button variant="outline" onClick={add}>
            <Plus /> Add
          </Button>
        </header>
        {list.length ? (
          <ol className="decisions">
            <AnimatePresence initial={false}>
              {list.map((d, i) => (
                <Card key={d.id} d={d} n={list.length - i} />
              ))}
            </AnimatePresence>
          </ol>
        ) : (
          <div className="empty">
            <Blot size={88} watch />
            <h2>No decisions yet</h2>
            <p>Select a sentence in your journal and save it as one.</p>
          </div>
        )}
      </div>
    </div>
  )
}
