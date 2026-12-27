import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { common, createLowlight } from 'lowlight'
import { useEffect, useId, useState } from 'react'
import { useStore } from '@/lib/store'

/**
 * A code block that reads well: coloured by language, with the file and line it's from when it has them,
 * and a drawing below it when what's written is a Mermaid diagram or a formula.
 *
 * What's saved is still a plain <pre><code>, so everything else that reads a note sees only the words.
 */
const lowlight = createLowlight(common)
/** Offered as you type a language. Any other name is kept too; it just isn't coloured. */
const LANGUAGES = [...lowlight.listLanguages(), 'mermaid', 'math'].sort()
const DIAGRAM = ['mermaid']
const MATH = ['math', 'latex', 'tex', 'katex']
/** What's shown under the block. Each library is fetched the first time it's needed, from the app's own files. */
async function draw(language: string, text: string, id: string, dark: boolean): Promise<string> {
  if (MATH.includes(language)) {
    const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    // Trusted commands could reach outside the block, so they stay off.
    return katex.renderToString(text, { displayMode: true, throwOnError: true, trust: false, maxExpand: 500 })
  }
  const { default: mermaid } = await import('mermaid')
  // Strict: no scripts, no links that do anything, and labels as text.
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', fontFamily: 'inherit' })
  return (await mermaid.render(`drawn-${id}`, text)).svg
}

function Drawn({ language, text }: { language: string; text: string }) {
  const id = useId().replace(/\W/g, '')
  const dark = useStore((s) => s.theme === 'dark')
  const [out, setOut] = useState<{ html?: string; problem?: string }>({})
  useEffect(() => {
    let live = true
    if (!text.trim()) return setOut({})
    // Typing redraws once it settles, not on every letter.
    const wait = setTimeout(
      () =>
        void draw(language, text, id, dark).then(
          (html) => live && setOut({ html }),
          (error) =>
            live &&
            setOut({
              problem: String(error?.message ?? error)
                .split('\n')[0]
                .slice(0, 200),
            }),
        ),
      250,
    )
    return () => {
      live = false
      clearTimeout(wait)
      // Mermaid leaves its workings in the page when it fails.
      document.getElementById(`ddrawn-${id}`)?.remove()
    }
  }, [language, text, id, dark])
  if (out.problem) return <p className="code-drawn code-problem">{out.problem}</p>
  // The library's own output: KaTeX builds it from the formula alone, and Mermaid cleans its own at this level.
  return out.html ? (
    <div className="code-drawn" data-kind={MATH.includes(language) ? 'math' : 'diagram'} dangerouslySetInnerHTML={{ __html: out.html }} />
  ) : null
}

function CodeView({ node, updateAttributes, editor }: NodeViewProps) {
  const { language, filename, line } = node.attrs as { language: string | null; filename: string | null; line: number | null }
  const lang = (language ?? '').toLowerCase()
  const text = node.textContent
  const first = Number(line) > 0 ? Number(line) : 1
  const numbered = !!filename || Number(line) > 0
  const drawn = DIAGRAM.includes(lang) || MATH.includes(lang)
  const id = useId().replace(/\W/g, '')
  return (
    <NodeViewWrapper className="code" data-numbered={numbered || undefined}>
      {editor.isEditable && (
        <div className="code-about" contentEditable={false}>
          <input
            aria-label="File this is from"
            placeholder="File"
            value={filename ?? ''}
            size={Math.max(4, (filename ?? '').length)}
            onChange={(e) => updateAttributes({ filename: e.target.value.slice(0, 200) || null })}
          />
          {filename && (
            <input
              aria-label="First line"
              placeholder="Line"
              inputMode="numeric"
              value={line ?? ''}
              size={4}
              onChange={(e) => updateAttributes({ line: Math.min(999_999, Number(e.target.value.replace(/\D/g, ''))) || null })}
            />
          )}
          <input
            aria-label="Language"
            placeholder="Language"
            value={language ?? ''}
            size={Math.max(8, (language ?? '').length)}
            list={`languages-${id}`}
            onChange={(e) => updateAttributes({ language: e.target.value.replace(/[^\w+#-]/g, '').slice(0, 24) || null })}
          />
          <datalist id={`languages-${id}`}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
      )}
      <pre>
        {numbered && (
          <span className="code-lines" contentEditable={false} aria-hidden style={{ whiteSpace: 'pre' }}>
            {text.split('\n').map((_, i) => `${first + i}\n`)}
          </span>
        )}
        <NodeViewContent<'code'> as="code" className={language ? `hljs language-${language}` : undefined} />
      </pre>
      {drawn && <Drawn language={lang} text={text} />}
    </NodeViewWrapper>
  )
}

const attr = (name: string) => ({
  default: null,
  rendered: false,
  parseHTML: (el: HTMLElement) => (el.firstElementChild ?? el).getAttribute(`data-${name}`),
})
export const Code = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      filename: attr('filename'),
      line: { ...attr('line'), parseHTML: (el: HTMLElement) => Number((el.firstElementChild ?? el).getAttribute('data-line')) || null },
    }
  },
  renderHTML({ node }) {
    const { language, filename, line } = node.attrs
    return [
      'pre',
      [
        'code',
        {
          ...(language && { class: `language-${language}` }),
          ...(filename && { 'data-filename': filename }),
          ...(line && { 'data-line': line }),
        },
        0,
      ],
    ]
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeView)
  },
}).configure({ lowlight, defaultLanguage: null })
