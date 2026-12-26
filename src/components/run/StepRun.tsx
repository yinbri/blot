import { useEditorState, type Editor } from '@tiptap/react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Play, RotateCcw } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Usual } from '@/components/run/Where'
import { RunPanel } from '@/components/run/RunPanel'
import { Setup } from '@/components/run/Setup'
import { attempt, findAgents, useRuns } from '@/lib/runs'
import { desktop } from '@/lib/desktop'
import { setLead, useLead } from '@/lib/lead'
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
  const run = useRuns((s) => (id ? s.runs.findLast((r) => r.step === id && r.status !== 'discarded') : undefined))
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
          onStart={async (ask) => {
            const step = stepAt(editor, getPos())
            const plan = editor.view.dom.dataset.doc ?? 'plan'
            if (!step) return
            const stepId = (step.node.attrs.id as string | null) ?? uid()
            if (!step.node.attrs.id) editor.view.dispatch(editor.state.tr.setNodeAttribute(step.at, 'id', stepId))
            // An unmerged earlier try is replaced, so its copy doesn't pile up.
            if (
              run &&
              run.status !== 'merged' &&
              !(await attempt('The last try couldn’t be cleared', async () => (await desktop!.run('discard', run.id), true)))
            )
              return
            const began = await attempt('That step couldn’t start', () =>
              desktop!.run('start', null, {
                ...ask,
                notes: [aroundStep(plan, stepId), ask.notes].filter(Boolean).join('\n\n'),
                plan,
                step: stepId,
              }),
            )
            if (!began) return
            close()
          }}
        />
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
