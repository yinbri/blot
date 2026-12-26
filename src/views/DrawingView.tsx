import { lazy, Suspense } from 'react'
import { desktop } from '@/lib/desktop'
import { useStore } from '@/lib/store'

// Excalidraw gets its fonts from this app, and never falls back to asking the internet for them.
Object.assign(window, { EXCALIDRAW_ASSET_PATH: '/' })
const Face = window.FontFace
window.FontFace = class extends Face {
  constructor(family: string, source: string | BufferSource, about?: FontFaceDescriptors) {
    super(family, typeof source === 'string' ? source.replace(/,\s*url\(["']?https:[^)]*\)(\s*format\([^)]*\))?/g, '') : source, about)
  }
}
const Editor = lazy(() => import('@/drawing/Editor'))

/** One drawing for each piece of work, loaded the first time you open it. */
export function DrawingView() {
  const work = useStore((s) => s.workId)
  // Another browser tab can change it. In the desktop app nothing else does.
  const synced = useStore((s) => (desktop ? 0 : s.synced))
  return (
    <div className="drawing" onPaste={(e) => e.stopPropagation()}>
      <Suspense fallback={<p className="shimmer">Opening your drawing</p>}>
        <Editor key={`${work} ${synced}`} work={work} />
      </Suspense>
    </div>
  )
}
