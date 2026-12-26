import { CaptureUpdateAction, Excalidraw, exportToBlob, getSceneVersion, MainMenu } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import { ImageDown } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { openDrawings, type Drawing } from '@/lib/drawing'
import { getState, update, useStore } from '@/lib/store'
import { safeUrl } from '@/lib/utils'

const parts = (d: Drawing) => ({
  elements: d.elements as unknown as readonly ExcalidrawElement[],
  files: d.files as unknown as BinaryFiles,
})
export const picture = (d: Drawing) =>
  exportToBlob({
    ...parts(d),
    appState: { exportBackground: true, viewBackgroundColor: d.background || '#ffffff' },
    mimeType: 'image/png',
    maxWidthOrHeight: 1600,
    exportPadding: 24,
  } as Parameters<typeof exportToBlob>[0])

/** Excalidraw, saving into the project as you draw. */
export default function Editor({ work }: { work: string }) {
  const dark = useStore((s) => s.theme === 'dark')
  const from = useRef(getState().drawings[work])
  const saved = useRef(from.current ? `${getSceneVersion(parts(from.current).elements)} ${from.current.background}` : '0 #ffffff')
  const waiting = useRef<{ timer: number; save: () => void } | null>(null)

  const change = (elements: readonly ExcalidrawElement[], app: AppState, files: BinaryFiles) => {
    // Told about every pointer move; only real changes are worth saving.
    const version = `${getSceneVersion(elements)} ${app.viewBackgroundColor}`
    if (version === saved.current) return
    const save = () => {
      waiting.current = null
      saved.current = version
      const kept = elements.filter((e) => !e.isDeleted)
      const used = new Set(kept.flatMap((e) => (e.type === 'image' && e.fileId ? [e.fileId as string] : [])))
      const drawing = {
        elements: kept as unknown as object[],
        files: Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id))),
        background: app.viewBackgroundColor,
        updated: Date.now(),
      }
      update((s) => ({ drawings: { ...s.drawings, [work]: drawing } }))
    }
    clearTimeout(waiting.current?.timer)
    waiting.current = { save, timer: window.setTimeout(save, 400) }
  }
  const api = useRef<ExcalidrawImperativeAPI | null>(null)
  useEffect(() => {
    const now = () => {
      clearTimeout(waiting.current?.timer)
      waiting.current?.save()
    }
    addEventListener('beforeunload', now)
    const mine = {
      flush: now,
      // Goes into its history, so its own undo works on what Blot drew too.
      show: (d: Drawing) => {
        api.current?.updateScene({ elements: parts(d).elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
        if (d.elements.length) api.current?.scrollToContent(parts(d).elements, { fitToContent: true, animate: true })
      },
    }
    openDrawings.set(work, mine)
    return () => {
      if (openDrawings.get(work) === mine) openDrawings.delete(work)
      removeEventListener('beforeunload', now)
      now()
    }
  }, [work])

  const download = async () => {
    const drawing = getState().drawings[work]
    if (!drawing?.elements.length) return
    const href = URL.createObjectURL(await picture(drawing))
    Object.assign(document.createElement('a'), {
      href,
      download: `${(getState().docs[work]?.title || 'Drawing').replace(/[^\p{L}\p{N} -]+/gu, '')}.png`,
    }).click()
    setTimeout(() => URL.revokeObjectURL(href), 5000)
  }
  return (
    <Excalidraw
      initialData={
        from.current
          ? { ...parts(from.current), appState: { viewBackgroundColor: from.current.background || '#ffffff' }, scrollToContent: true }
          : null
      }
      excalidrawAPI={(a) => {
        api.current = a
        // Opens showing all of it, once it knows how much room there is.
        const all = from.current && parts(from.current).elements
        if (all?.length) setTimeout(() => api.current?.scrollToContent(all, { fitToContent: true, animate: false }), 60)
      }}
      theme={dark ? 'dark' : 'light'}
      onChange={change}
      // So its shortcuts work before the first click.
      autoFocus
      // Pasted web pages stay links, never live pages inside the app.
      validateEmbeddable={false}
      aiEnabled={false}
      onLinkOpen={(element, event) => {
        event.preventDefault()
        const url = safeUrl(element.link ?? '')
        if (url) window.open(url, '_blank', 'noopener,noreferrer')
      }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false, toggleTheme: false } }}
    >
      <MainMenu>
        <MainMenu.Item icon={<ImageDown />} onSelect={() => void download()}>
          Save as a picture
        </MainMenu.Item>
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.DefaultItems.Help />
      </MainMenu>
    </Excalidraw>
  )
}
