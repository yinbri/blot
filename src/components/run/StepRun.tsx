import { useEditorState, type Editor } from '@tiptap/react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Play, RotateCcw } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Brand } from '@/components/Brand'
import { Button } from '@/components/ui/button'
import { Usual } from '@/components/run/Where'
import { RunPanel } from '@/components/run/RunPanel'
import { Setup } from '@/components/run/Setup'
import { attempt, attemptJobs, findAgents, getRuns, modelName, MOST, useRuns, type Run } from '@/lib/runs'
import { desktop } from '@/lib/desktop'
import { live, sameTries, setLead, useLead } from '@/lib/lead'
import { aroundStep } from '@/lib/steps'
import { countChecks } from '@/editor/step'
import { uid } from '@/lib/utils'

/** The step around a position, and where it starts. */
function stepAt(editor: Editor, pos: number | undefined): { node: PMNode; at: number } | null {
  if (pos === undefined || pos > editor.state.doc.content.size) return null
  const $pos = editor.state.doc.resolve(pos)
  return $pos.depth && $pos.node(1).type.name === 'step' ? { node: $pos.node(1), at: $pos.before(1) } : null
}

/** What sits under a step: a way to start it, or how it's going. */
export function StepRun({ editor, getPos }: { editor: Editor; getPos: () => number | undefined }) {
  const [setting, setSetting] = useState(false)
  const { id, titled, finished } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const step = stepAt(e, getPos())
      const checks = step ? countChecks(step.node) : { done: 0, all: 0 }
      return {
        id: step?.node.attrs.id as string | null,
        titled: !!step?.node.child(0).content.size,
        finished: checks.all > 0 && checks.done === checks.all,
      }
    },
  })
  /** Usually one. More when the step was started as several attempts. */
  const tries = useRuns((s) => (id ? sameTries(s.runs, id) : NONE))
  const run = tries.at(-1)
  /** Opened from the chat, or from the list of sessions. */
  const asked = useLead((n) => !!id && n.setup === id)
  const open = () => {
    findAgents()
    setSetting(true)
  }

  const close = () => {
    setSetting(false)
    if (asked) setLead({ setup: null })
  }

  return (
    <MotionConfig reducedMotion="user">
      {setting || asked ? (
        <Setup
          step={stepAt(editor, getPos())?.node ?? null}
          doc={editor.state.doc}
          onCancel={close}
          onStart={async (ask, writers) => {
            const step = stepAt(editor, getPos())
            const plan = editor.view.dom.dataset.doc ?? 'plan'
            if (!step) return
            // All of them or none: half a set of attempts is nothing to choose between.
            const room = MOST - getRuns().runs.filter(live).length
            if (writers.length > room)
              return void toast(room > 0 ? `There’s only room for ${room} more just now` : 'There’s no room for another just now', {
                description: `Up to ${MOST} sessions work at once. Wait for one to finish, or ask for fewer attempts.`,
              })
            const stepId = (step.node.attrs.id as string | null) ?? uid()
            if (!step.node.attrs.id) editor.view.dispatch(editor.state.tr.setNodeAttribute(step.at, 'id', stepId))
            // Unmerged earlier tries are replaced, so their copies don't pile up.
            for (const old of tries)
              if (
                old.status !== 'merged' &&
                !(await attempt('The last try couldn’t be cleared', async () => (await desktop!.run('discard', old.id), true)))
              )
                return
            const group = writers.length > 1 ? uid() : undefined
            let began = 0
            for (const [i, write] of writers.entries()) {
              const ok = await attempt('That step couldn’t start', () =>
                desktop!.run('start', null, {
                  ...ask,
                  jobs: writers.length > 1 ? attemptJobs(ask.jobs, write) : ask.jobs,
                  notes: [aroundStep(plan, stepId), ask.notes].filter(Boolean).join('\n\n'),
                  plan,
                  step: stepId,
                  ...(group && { group, attempt: i + 1, of: writers.length }),
                }),
              )
              if (!ok) break
              began++
            }
            if (!began) return
            close()
          }}
        />
      ) : tries.length > 1 ? (
        <Tries tries={tries} onAgain={open} />
      ) : run ? (
        <RunPanel run={run} onAgain={open} />
      ) : (
        titled && (
          <div className="step-rest">
            <Button
              variant={finished ? 'ghost' : 'outline'}
              size="sm"
              className="step-start"
              disabled={!desktop}
              title={desktop ? undefined : 'Agents build the steps in the desktop app'}
              onClick={open}
            >
              {finished ? <RotateCcw /> : <Play />} {finished ? 'Run again' : 'Start'}
            </Button>
            {desktop && !finished && <Usual onOpen={open} />}
          </div>
        )
      )}
    </MotionConfig>
  )
}

const NONE: Run[] = []
/** How one attempt stands, in a few words: what to compare them by. */
function tryWords(run: Run) {
  if (run.status === 'running') return 'Working'
  if (run.status === 'asking') return 'Needs you'
  if (run.status === 'failed') return 'Couldn’t finish'
  if (run.status === 'stopped') return 'Stopped'
  if (run.status === 'merged') return 'Merged'
  const added = run.files.reduce((n, f) => n + f.added, 0)
  const removed = run.files.reduce((n, f) => n + f.removed, 0)
  const open = run.findings.filter((f) => f.state === 'open').length
  return [
    `${run.files.length} ${run.files.length === 1 ? 'file' : 'files'}, +${added} −${removed}`,
    open ? `${open} ${open === 1 ? 'problem' : 'problems'} open` : run.clean ? 'proved' : 'not proved',
  ].join(' · ')
}

/** Several attempts at one step, side by side. You look at each, then keep one. */
function Tries({ tries, onAgain }: { tries: Run[]; onAgain: () => void }) {
  const agents = useRuns((s) => s.agents)
  const [picked, setPicked] = useState('')
  const shown = tries.find((t) => t.id === picked) ?? tries.find((t) => t.status === 'ready') ?? tries[0]
  return (
    <div className="tries">
      <div className="tries-tabs" role="tablist" aria-label="Attempts at this step">
        {tries.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === shown.id}
            className="press"
            data-live={live(t) || undefined}
            onClick={() => setPicked(t.id)}
          >
            <span>
              <Brand id={t.jobs.write.provider} size={14} /> Attempt {t.attempt}
            </span>
            <small>{modelName(agents, t.jobs.write)}</small>
            <small>{tryWords(t)}</small>
          </button>
        ))}
      </div>
      <RunPanel key={shown.id} run={shown} onAgain={onAgain} />
    </div>
  )
}
