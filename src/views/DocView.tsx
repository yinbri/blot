import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { Plus, Smile, Target, WandSparkles } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import { Blot } from '@/components/blot/Blot'
import { Button } from '@/components/ui/button'
import { DecisionsIcon, DocIcon, TasksIcon } from '@/components/icons'
import { pickIcon } from '@/components/IconPicker'
import { insertImage } from '@/editor/blocks'
import { BlockHandle } from '@/editor/BlockHandle'
import { extensions } from '@/editor/extensions'
import { HeadingRail } from '@/editor/HeadingRail'
import { PageMenu } from '@/editor/PageMenu'
import { keep, SelectionBar } from '@/editor/SelectionBar'
import { SlashMenu } from '@/editor/SlashMenu'
import { Where } from '@/components/run/Where'
import { countChecks } from '@/editor/step'
import { TableBar } from '@/editor/TableBar'
import { cutRanges, settleCuts } from '@/lib/editor'
import { desktop } from '@/lib/desktop'
import { fillFromIssue, isIssue } from '@/lib/links'
import { enter, leave } from '@/lib/motion'
import { newPlan } from '@/lib/plan'
import { CARDS, getState, go, newPage, openDoc, patchIn, PLACE, update, useStore, type Doc, type Source } from '@/lib/store'
import { branches, isWork, workOf } from '@/lib/tree'
import { planFor, putOn } from '@/lib/work'
import { TidyReview } from '@/editor/TidyReview'
import { askAbout, canDo, useNoteAgent } from '@/lib/note-agent'
import { titleOf } from '@/board/find'
import { dayKey, fromDayKey, safeUrl } from '@/lib/utils'

const short = (s: string, n = 72) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

function CutBar({ editor }: { editor: Editor }) {
  const n = useEditorState({ editor, selector: ({ editor: e }) => cutRanges(e).length })
  return (
    <AnimatePresence>
      {n > 0 && (
        <motion.div
          className="cut-bar"
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, transition: enter }}
          exit={{ opacity: 0, y: 12, transition: leave }}
        >
          <span>{n === 1 ? '1 suggested cut' : `${n} suggested cuts`}</span>
          <Button variant="outline" size="sm" onClick={() => settleCuts(editor, false)}>
            Keep mine
          </Button>
          <Button size="sm" onClick={() => settleCuts(editor, true)}>
            Cut {n === 1 ? 'it' : 'them'}
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** The whole plan's bar: checks in the steps, with testing beside it. */
function PlanProgress({ editor }: { editor: Editor }) {
  const { steps, tests } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const sum = { steps: { done: 0, all: 0 }, tests: { done: 0, all: 0 } }
      e.state.doc.forEach((n) => {
        if (n.type.name !== 'step' || n.attrs.kind === 'goal') return
        const into = n.attrs.kind === 'testing' ? sum.tests : sum.steps
        const { done, all } = countChecks(n)
        into.done += done
        into.all += all
      })
      return sum
    },
  })
  if (!steps.all) return null
  return (
    <div className="plan-progress">
      <div role="progressbar" aria-label="Plan progress" aria-valuemin={0} aria-valuemax={steps.all} aria-valuenow={steps.done}>
        <span style={{ scale: `${steps.done / steps.all} 1` }} />
      </div>
      <p>
        {steps.done} of {steps.all} checks done
        {tests.all > 0 && `, ${tests.done} of ${tests.all} tests passed`}
      </p>
    </div>
  )
}

/** The pages one level down, so a page that holds others shows it. */
function Inside({ id }: { id: string }) {
  const docs = useStore((s) => s.docs)
  // A piece of work has its plans in a tab.
  const list = useMemo(() => (branches(docs).get(id) ?? []).filter((d) => d.kind !== 'plan' || !isWork(docs, id)), [docs, id])
  if (!list.length) return null
  return (
    <ul className="inside" aria-label="Pages inside this one">
      {list.map((d) => (
        <li key={d.id}>
          <button className="press" onClick={() => openDoc(d.id)}>
            <DocIcon doc={d} /> <span>{d.title || 'Untitled'}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Tasks and decisions from everywhere, reached from today. */
function Loose() {
  const tasks = useStore((s) => s.tasks.filter((t) => t.status !== 'done').length)
  const decisions = useStore((s) => s.decisions.length)
  return (
    <>
      <button onClick={() => go('tasks')}>
        <TasksIcon data-tone="tasks" /> {tasks === 1 ? '1 task' : `${tasks} tasks`}
      </button>
      <button onClick={() => go('decisions')}>
        <DecisionsIcon data-tone="decisions" /> {decisions === 1 ? '1 decision' : `${decisions} decisions`}
      </button>
    </>
  )
}

/** Tasks and decisions saved from this piece of work's own words. */
function Kept({ work }: { work: string }) {
  const docs = useStore((s) => s.docs)
  const allTasks = useStore((s) => s.tasks)
  const allDecisions = useStore((s) => s.decisions)
  const mine = (x: { source?: Source }) => !!x.source && workOf(docs, x.source.docId) === work
  const tasks = allTasks.filter(mine)
  const decisions = allDecisions.filter(mine)
  if (!tasks.length && !decisions.length) return null
  return (
    <aside className="kept" aria-label="Kept from this work">
      {tasks.length > 0 && (
        <section>
          <h3>Tasks</h3>
          {tasks.map((t) => (
            <label key={t.id} data-done={t.status === 'done' || undefined}>
              <input
                type="checkbox"
                checked={t.status === 'done'}
                onChange={(e) => update((s) => ({ tasks: patchIn(s.tasks, t.id, { status: e.target.checked ? 'done' : 'next' }) }))}
              />{' '}
              <span>{t.title}</span>
            </label>
          ))}
        </section>
      )}
      {decisions.length > 0 && (
        <section>
          <h3>Decisions</h3>
          {decisions.map((d) => (
            <button key={d.id} onClick={() => go('decisions')}>
              <DecisionsIcon data-tone="decisions" /> <span>{d.title || 'Untitled'}</span>
            </button>
          ))}
        </section>
      )}
    </aside>
  )
}

function Page({ doc }: { doc: Doc }) {
  const title = useRef<HTMLTextAreaElement>(null)
  const page = useRef<HTMLElement>(null)
  const slashKeys = useRef<(e: KeyboardEvent) => boolean>(() => false)
  const live = useRef<Editor | null>(null)
  const save = (patch: Partial<Doc>) =>
    // A page can be deleted while its editor is still closing.
    update((s) => (s.docs[doc.id] ? { docs: { ...s.docs, [doc.id]: { ...s.docs[doc.id], ...patch, updated: Date.now() } } } : {}))

  const addImages = (files: FileList | undefined, pos?: number) => {
    const images = [...(files ?? [])].filter((f) => f.type.startsWith('image/'))
    images.forEach((f) => void (live.current && insertImage(live.current, f, pos)))
    return images.length > 0
  }

  /** Something dragged over from a board: pictures and words go in as they are, links stay links. */
  const addCards = (e: DragEvent, pos?: number) => {
    const data = e.dataTransfer?.getData(CARDS)
    if (!data || !live.current) return false
    const ids = JSON.parse(data) as string[]
    const blocks = getState()
      .board.filter((b) => ids.includes(b.id))
      .map((b) => {
        const words = { type: 'text', text: titleOf(b) }
        if (b.type === 'image') return { type: 'image', attrs: { src: b.src } }
        if (b.type === 'note') return { type: 'blockquote', content: [{ type: 'paragraph', content: [words] }] }
        const href = b.type === 'link' ? safeUrl(b.url)?.href : undefined
        return { type: 'paragraph', content: [href ? { ...words, marks: [{ type: 'link', attrs: { href } }] } : words] }
      })
    // Lands after the line it's dropped on, never in the middle of a word.
    const $at = live.current.state.doc.resolve(pos ?? live.current.state.selection.to)
    live.current
      .chain()
      .focus()
      .insertContentAt($at.parent.isTextblock ? $at.after() : $at.pos, blocks)
      .run()
    const work = workOf(getState().docs, doc.id)
    if (work) putOn(ids, work, true)
    return true
  }

  const editor = useEditor({
    extensions: extensions(doc.kind === 'day' ? 'What’s on your mind? Press / for blocks' : 'Write, or press / for blocks'),
    content: getState().docs[doc.id].html,
    editorProps: {
      attributes: { class: 'prose', 'aria-label': 'Page text', 'data-doc': doc.id },
      handleKeyDown: (_view, e) => slashKeys.current(e),
      handlePaste: (view, e) => {
        const text = e.clipboardData?.getData('text/plain').trim() ?? ''
        // The link itself is pasted as usual, and the issue follows below it.
        if (desktop && isIssue(text) && view.state.selection.empty) {
          const empty = !view.state.doc.textContent.trim()
          setTimeout(() => live.current && void fillFromIssue(live.current, doc.id, text, empty))
        }
        return !e.clipboardData?.getData('text/html') && addImages(e.clipboardData?.files)
      },
      handleDrop: (view, e, _slice, moved) =>
        !moved &&
        (addCards(e, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos) ||
          addImages(e.dataTransfer?.files, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos)),
      handleClick: (_view, _pos, e) => {
        const link = (e.target as Element).closest('a')
        const url = link && (e.metaKey || e.ctrlKey) ? safeUrl(link.href) : null
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
        return !!url
      },
    },
    onCreate: ({ editor: e }) => void (live.current = e),
    onUpdate: ({ editor: e }) => save({ html: e.getHTML() }),
  })

  /** Selects a whole block's words, then saves them. */
  const keepBlock = (as: 'ask' | 'task') => (pos: number) => {
    const node = editor.state.doc.nodeAt(pos)
    if (!node) return
    const { doc: d } = editor.state
    const inner = TextSelection.between(d.resolve(pos + 1), d.resolve(pos + node.nodeSize - 1))
    if (inner instanceof NodeSelection) return
    editor.view.focus()
    editor.view.dispatch(editor.state.tr.setSelection(inner))
    keep(editor, doc.id, as)
  }

  const isToday = doc.id === dayKey()
  const date = doc.kind === 'day' ? fromDayKey(doc.id) : new Date(doc.updated)
  const day = new Intl.DateTimeFormat('en', { weekday: 'long' }).format(date)
  const full = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)

  const notes = useStore((s) => s.notes)
  const review = useNoteAgent((n) => (n.review?.docId === doc.id ? n.review : null))

  return (
    <>
      {!review && <HeadingRail editor={editor} />}
      <article
        className="doc written"
        ref={page}
        data-look={notes.look}
        data-font={notes.font}
        data-size={notes.size}
        data-kind={doc.kind}
        data-mono={doc.mono || undefined}
        data-small={doc.small || undefined}
        data-wide={doc.wide || undefined}
      >
        {doc.by && <p className="doc-by">Written by {doc.by}, from outside Blot</p>}
        <header className="doc-head">
          {doc.icon && (
            <button className="page-icon press" aria-label="Change icon" title="Change icon" onClick={() => pickIcon(doc.id)}>
              {doc.icon}
            </button>
          )}
          <textarea
            className="note-title"
            ref={title}
            rows={1}
            aria-label="Title"
            value={doc.title}
            placeholder={doc.kind === 'day' ? day : doc.kind === 'plan' ? 'Name this plan' : 'Untitled'}
            onChange={(e) => save({ title: e.target.value.replace(/\n/g, '') })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                editor.commands.focus('start')
              }
            }}
          />
          <p className="aside">
            {doc.kind === 'day' ? `${isToday ? 'Today' : day}, ${full}` : `Edited ${full}`}
            {isToday && <Loose />}
            {doc.kind !== 'day' && !doc.icon && (
              <button onClick={() => pickIcon(doc.id)}>
                <Smile /> Add icon
              </button>
            )}
          </p>
          {doc.kind !== 'day' && <Inside id={doc.id} />}
          {doc.kind === 'plan' && <PlanProgress editor={editor} />}
          {doc.kind === 'plan' && <Where />}
        </header>
        {review && <TidyReview review={review} put={(json) => editor.chain().setContent(json).focus('start').run()} />}
        <EditorContent editor={editor} hidden={!!review} />
        {isWork(getState().docs, doc.id) && <Kept work={doc.id} />}
        {!review && (
          <>
            <SelectionBar editor={editor} docId={doc.id} />
            <TableBar editor={editor} />
            <SlashMenu editor={editor} keys={slashKeys} />
            <BlockHandle editor={editor} doc={page} onAsk={keepBlock('ask')} onTask={keepBlock('task')} />
            <CutBar editor={editor} />
          </>
        )}
      </article>
    </>
  )
}

export function DocView({ kind, beside }: { kind: Doc['kind']; beside?: boolean }) {
  const picked = useStore((s) => s[PLACE[kind][1]])
  const docs = useStore((s) => s.docs)
  const synced = useStore((s) => s.synced)
  const width = useStore((s) => s.notes.width)
  // Plans belong to whichever piece of work is open.
  const work = useStore((s) => (kind === 'plan' ? (s.planId ? workOf(s.docs, s.planId) : isWork(s.docs, s.workId) ? s.workId : '') : ''))
  const list = Object.values(docs)
    .filter((d) => d.kind === kind && (!work || workOf(docs, d.id) === work))
    .sort((a, b) => (kind === 'day' ? b.id.localeCompare(a.id) : b.updated - a.updated))
  const doc = docs[picked] ?? (kind === 'day' ? undefined : list[0])
  const id = doc?.id
  const strip = useRef<HTMLElement>(null)
  const canMake = !!work && canDo(docs[work]).includes('plan') && !!docs[work].html.replace(/<[^>]*>/g, '').trim()
  const busy = useNoteAgent((n) => !!n.working)
  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [id])

  return (
    <div className="scroll" data-measure={width}>
      {/* The sidebar lists pages; only the page beside needs its own way to switch. */}
      {(kind === 'day' || beside || (!!work && list.length > 1)) && (
        <div className="strip-row" data-wide={doc?.wide || undefined}>
          <nav className="strip" ref={strip} aria-label={{ day: 'Days', page: 'Pages', plan: 'Plans' }[kind]}>
            {list.map((d) => (
              <button key={d.id} aria-current={d.id === id ? 'page' : undefined} onClick={() => (d.id === id ? null : openHere(d))}>
                {d.kind === 'day'
                  ? d.id === dayKey()
                    ? 'Today'
                    : new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric' }).format(fromDayKey(d.id))
                  : short(d.title || 'Untitled', 34)}
              </button>
            ))}
            {kind !== 'day' && (
              <button onClick={kind === 'plan' ? (work ? () => planFor(work) : newPlan) : newPage}>
                <Plus /> New {kind === 'plan' ? 'plan' : 'note'}
              </button>
            )}
          </nav>
          {doc && beside && <PageMenu doc={doc} />}
        </div>
      )}
      {!doc && kind === 'page' && (
        <div className="empty">
          <Blot size={72} watch />
          <h2>Start a note</h2>
          <p>Get it out of your head first. You can turn it into work later.</p>
          <Button className="mt-4" onClick={newPage}>
            New note
          </Button>
        </div>
      )}
      {!doc && kind === 'plan' && (
        <div className="empty">
          <Target data-tone="plan" strokeWidth={1.5} size={40} />
          <h2>{work ? 'Make a plan' : 'Plan something'}</h2>
          <p>Steps to work through, what it should look like at the end, and how you’ll test it.</p>
          <div className="mt-4 flex gap-2">
            {canMake && (
              <Button disabled={busy} onClick={() => void askAbout('plan', work)}>
                <WandSparkles /> {busy ? 'Making a plan' : 'Make it from my note'}
              </Button>
            )}
            <Button variant={canMake ? 'outline' : 'default'} onClick={work ? () => planFor(work) : newPlan}>
              {canMake ? 'Start with an empty one' : 'New plan'}
            </Button>
          </div>
        </div>
      )}
      {doc && <Page key={`${doc.id} ${synced}`} doc={doc} />}
    </div>
  )
}

/** Inside a split, switch the page in place instead of taking over the main pane. */
function openHere(d: Doc) {
  const { split } = getState()
  const [view, open] = PLACE[d.kind]
  if (split === view) update({ [open]: d.id })
  else openDoc(d.id)
}
