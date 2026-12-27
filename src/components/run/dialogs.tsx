import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { desktop } from '@/lib/desktop'
import { attempt, type Run } from '@/lib/runs'

export function Sheet({
  open,
  onOpenChange,
  title,
  about,
  wide,
  children,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  about: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="sheet" data-wide={wide || undefined} onKeyDown={(e) => e.stopPropagation()}>
          <header>
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>{about}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Saved beside your notes as rules.md, and read by every agent before it starts. */
export function RulesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (open) void attempt('Your rules couldn’t be opened', () => desktop!.rules()).then((t) => setText(t ?? null))
    else setText(null)
  }, [open])
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="House rules"
      about="Every agent reads these before each step. One rule on each line."
    >
      <textarea
        aria-label="House rules"
        rows={8}
        disabled={text === null}
        value={text ?? ''}
        placeholder="Use the components we already have."
        onChange={(e) => setText(e.target.value)}
      />
      <footer>
        <Button
          size="sm"
          disabled={text === null}
          onClick={() =>
            void attempt('Your rules weren’t saved', () => desktop!.rules(text!)).then(
              (saved) => saved !== undefined && onOpenChange(false),
            )
          }
        >
          Save rules
        </Button>
      </footer>
    </Sheet>
  )
}

export function ChangesDialog({ run, open, onOpenChange }: { run: Run; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [diff, setDiff] = useState('')
  useEffect(() => {
    if (open)
      void attempt('The changes couldn’t be shown', () => desktop!.run('diff', run.id)).then((d) =>
        d === undefined ? onOpenChange(false) : setDiff(d),
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, run.id])
  const files = diff
    .split(/^(?=diff --git )/m)
    .filter(Boolean)
    .map(readFile)
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Changes" about={run.title} wide>
      <div className="diff" tabIndex={0}>
        {diff && !files.length && <p>Nothing was changed.</p>}
        {files.map((file) => (
          <section key={file.path}>
            <h3>
              <span>{file.path}</span>
              {file.note && <i>{file.note}</i>}
              <b data-line="added">+{file.added}</b>
              <b data-line="removed">−{file.removed}</b>
            </h3>
            {file.rows.length ? (
              <div className="diff-rows">
                {file.rows.map((row, n) =>
                  row.kind === 'gap' ? (
                    <div key={n} data-line="gap" />
                  ) : (
                    <div key={n} data-line={row.kind}>
                      <i>{row.was ?? ''}</i>
                      <i>{row.now ?? ''}</i>
                      <b>{row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ''}</b>
                      <code>{row.text || ' '}</code>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <p>Not a text file</p>
            )}
          </section>
        ))}
      </div>
    </Sheet>
  )
}

type DiffRow = { kind: 'added' | 'removed' | 'same' | 'gap'; text: string; was?: number; now?: number }

/** One file out of a git diff: its path, how much changed, and each line with its number before and after. */
function readFile(file: string) {
  const lines = file.split('\n')
  const path = /^diff --git a\/(.*) b\//.exec(lines[0])?.[1] ?? lines[0]
  const note = lines.some((l) => l.startsWith('new file')) ? 'new' : lines.some((l) => l.startsWith('deleted file')) ? 'deleted' : ''
  const rows: DiffRow[] = []
  let was = 0
  let now = 0
  let added = 0
  let removed = 0
  const from = lines.findIndex((l) => l.startsWith('@@'))
  for (const line of from < 0 ? [] : lines.slice(from)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
    if (hunk) {
      if (rows.length) rows.push({ kind: 'gap', text: '' })
      was = Number(hunk[1])
      now = Number(hunk[2])
    } else if (line[0] === '+') {
      rows.push({ kind: 'added', text: line.slice(1), now: now++ })
      added++
    } else if (line[0] === '-') {
      rows.push({ kind: 'removed', text: line.slice(1), was: was++ })
      removed++
    } else if (line[0] === ' ') rows.push({ kind: 'same', text: line.slice(1), was: was++, now: now++ })
  }
  return { path, note, rows, added, removed }
}
