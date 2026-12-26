import { toast } from 'sonner'
import { readPicture } from './image'
import { addContext } from './store'
import { uid } from './utils'

const MOST = 200_000
/** Pictures and plain text files you add to a message. The agent only reads them. */
export async function attach(files: Iterable<File>) {
  for (const file of [...files].slice(0, 6)) {
    const id = uid()
    const label = file.name || 'Picture'
    try {
      if (file.type.startsWith('image/')) {
        addContext({ id, label, src: (await readPicture(file)).src })
        continue
      }
      const text = file.size <= MOST ? await file.text() : ''
      // Anything that isn't really text, such as a PDF, has these in it.
      if (!text.trim() || /[\0\uFFFD]/.test(text))
        toast(`${label} can’t be added`, {
          description: file.size > MOST ? 'It’s too big. Files can be up to 200 KB.' : 'Pictures and plain text files work.',
        })
      else addContext({ id, label, text })
    } catch {
      toast.error(`${label} couldn’t be read`)
    }
  }
}
export function pickFiles() {
  const input = Object.assign(document.createElement('input'), {
    type: 'file',
    multiple: true,
    accept: 'image/*,text/*,.md,.json,.csv,.ts,.tsx,.js,.jsx,.mjs,.css,.html,.py,.go,.rs,.swift,.java,.rb,.sql,.yml,.yaml,.toml,.sh',
  })
  input.onchange = () => void attach(input.files ?? [])
  input.click()
}
