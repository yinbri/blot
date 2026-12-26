import antigravity from '@/assets/brands/antigravity.svg'
import claude from '@/assets/brands/claude.svg'
import cursor from '@/assets/brands/cursor.svg'
import gemini from '@/assets/brands/gemini.svg'
import github from '@/assets/brands/github.svg'
import openai from '@/assets/brands/openai.svg'
import pinterest from '@/assets/brands/pinterest.svg'
import windsurf from '@/assets/brands/windsurf.svg'
import x from '@/assets/brands/x.svg'

/** Each company's own mark. The ones that are a single shape take the colour of the text beside them. */
const COLOURED: Record<string, string> = { claude, gemini, antigravity }
const PLAIN: Record<string, string> = { openai, github, cursor, windsurf, x, pinterest }
/** Codex is OpenAI's, and the Gemini models run through Antigravity. */
const SAME: Record<string, string> = { codex: 'openai' }

export function Brand({ id, size = 16 }: { id: string; size?: number }) {
  const name = SAME[id] ?? id
  const style = { width: size, height: size }
  if (COLOURED[name]) return <img className="brand" src={COLOURED[name]} alt="" style={style} />
  if (PLAIN[name]) return <i className="brand brand-plain" aria-hidden="true" style={{ ...style, maskImage: `url("${PLAIN[name]}")` }} />
  return null
}
export const hasBrand = (id: string) => (SAME[id] ?? id) in COLOURED || (SAME[id] ?? id) in PLAIN

const SITES: [RegExp, string][] = [
  [/(^|\.)(x|twitter)\.com$/, 'x'],
  [/(^|\.)pinterest\.[a-z.]+$|^pin\.it$/, 'pinterest'],
  [/(^|\.)github\.com$/, 'github'],
]
/** The mark for a link's site, for the few we know. */
export function siteBrand(url: string) {
  try {
    const { hostname } = new URL(url)
    return SITES.find(([re]) => re.test(hostname))?.[1] ?? ''
  } catch {
    return ''
  }
}
