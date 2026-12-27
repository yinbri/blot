import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'

type DiffRow = { kind: 'added' | 'removed' | 'same'; text: string; was?: number; now?: number } | { kind: 'gap'; lines: number }
export type DiffFile = { path: string; note: string; rows: DiffRow[]; added: number; removed: number; text: boolean }

/** A git diff, a file at a time: how much changed, and each line with its number before and after. */
export function readDiff(diff: string): DiffFile[] {
  return diff
    .split(/^(?=diff --git )/m)
    .filter(Boolean)
    .map((file) => {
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
          // What sits between this place and the last one, or above the first, is left out. The numbers say how much.
          const skipped = Number(hunk[1]) - (rows.length ? was : 1)
          if (skipped > 0) rows.push({ kind: 'gap', lines: skipped })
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
      return { path, note, rows, added, removed, text: from >= 0 }
    })
}

/** The changed files, each one folding away under its name. */
export function Diff({ files }: { files: DiffFile[] }) {
  const [shut, setShut] = useState(() => new Set<string>())
  const toggle = (path: string) => setShut((was) => new Set(was.has(path) ? [...was].filter((p) => p !== path) : [...was, path]))
  return (
    <div className="diff" tabIndex={0}>
      {files.map((file) => {
        const open = !shut.has(file.path)
        return (
          <section key={file.path}>
            <h3>
              <button aria-expanded={open} onClick={() => toggle(file.path)}>
                {open ? <ChevronDown /> : <ChevronRight />}
                <span>{file.path}</span>
              </button>
              {file.note && <i>{file.note}</i>}
              <b data-line="added">+{file.added}</b>
              <b data-line="removed">−{file.removed}</b>
            </h3>
            {open &&
              (file.text ? (
                <div className="diff-rows">
                  {file.rows.map((row, n) =>
                    row.kind === 'gap' ? (
                      <div key={n} data-line="gap">
                        <span>{row.lines === 1 ? '1 unmodified line' : `${row.lines} unmodified lines`}</span>
                      </div>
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
              ))}
          </section>
        )
      })}
    </div>
  )
}
