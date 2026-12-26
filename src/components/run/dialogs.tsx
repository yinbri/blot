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
  const files = diff.split(/^(?=diff --git )/m).filter(Boolean)
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Changes" about={run.title} wide>
      <div className="diff" tabIndex={0}>
        {diff && !files.length && <p>Nothing was changed.</p>}
        {files.map((file, i) => {
          const lines = file.split('\n')
          const from = lines.findIndex((l) => l.startsWith('@@'))
          return (
            <section key={i}>
              <h3>{/^diff --git a\/(.*) b\//.exec(lines[0])?.[1] ?? lines[0]}</h3>
              <pre>
                {(from < 0 ? ['Not a text file'] : lines.slice(from)).map((line, n) => (
                  <span key={n} data-line={line[0] === '+' ? 'added' : line[0] === '-' ? 'removed' : line[0] === '@' ? 'gap' : undefined}>
                    {line[0] === '@' ? '⋯' : line || ' '}
                    {'\n'}
                  </span>
                ))}
              </pre>
            </section>
          )
        })}
      </div>
    </Sheet>
  )
}
