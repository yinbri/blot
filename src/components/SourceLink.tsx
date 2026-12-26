import { DocIcon } from '@/components/icons'
import { showSource, useStore, type Source } from '@/lib/store'

/** The words something came from, with the page they're on. */
export function SourceLink({ source }: { source: Source }) {
  const doc = useStore((s) => s.docs[source.docId])
  return (
    <button
      className="source"
      title={doc ? `Open ${doc.title || (doc.kind === 'day' ? doc.id : 'Untitled')}` : 'That page was deleted'}
      disabled={!doc}
      onClick={() => showSource(source)}
    >
      <DocIcon doc={doc} /> <span>{source.quote}</span>
    </button>
  )
}
