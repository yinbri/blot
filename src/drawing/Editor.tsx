import { CaptureUpdateAction, Excalidraw, exportToBlob, getSceneVersion, MainMenu } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFiles, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import { ImageDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { openDrawings, type Drawing } from '@/lib/drawing'
import { getState, update, useStore } from '@/lib/store'
import { safeUrl } from '@/lib/utils'
import { grow, hasParent, isBox, NEW_IDEA, rename } from './grow'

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
      show: (d: Drawing, fit = true) => {
        api.current?.updateScene({ elements: parts(d).elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
        if (fit && d.elements.length) api.current?.scrollToContent(parts(d).elements, { fitToContent: true, animate: true })
      },
    }
    openDrawings.set(work, mine)
    return () => {
      if (openDrawings.get(work) === mine) openDrawings.delete(work)
      removeEventListener('beforeunload', now)
      now()
    }
  }, [work])

  /** The box being named, and where it is on screen. */
  const [naming, setNaming] = useState<{ id: string; left: number; top: number; width: number; height: number } | null>(null)
  const adding = useRef(false)
  /** Adds a box to the mind map and asks for its name, right where it landed. */
  const add = async (from: string, how: 'child' | 'sibling') => {
    if (adding.current) return
    adding.current = true
    try {
      const id = await grow(work, from, how)
      const a = api.current
      if (!id || !a) return
      a.updateScene({ appState: { selectedElementIds: { [id]: true } } })
      const made = a.getSceneElements().find((e) => e.id === id)
      if (!made) return
      const rect = () => {
        const { scrollX, scrollY, zoom, offsetLeft, offsetTop, width, height } = a.getAppState()
        const [left, top] = [(made.x + scrollX) * zoom.value + offsetLeft, (made.y + scrollY) * zoom.value + offsetTop]
        const box = { id, left, top, width: made.width * zoom.value, height: made.height * zoom.value }
        const seen =
          left > offsetLeft + 8 &&
          top > offsetTop + 60 &&
          left + box.width < offsetLeft + width - 8 &&
          top + box.height < offsetTop + height - 60
        return { box, seen }
      }
      // Only moves the view when the new box landed outside it.
      if (!rect().seen) {
        a.scrollToContent(made, { fitToContent: false, animate: false })
        await new Promise((done) => setTimeout(done, 60))
      }
      setNaming(rect().box)
    } finally {
      adding.current = false
    }
  }
  useEffect(() => {
    // Tab grows a mind map from the selected box, and Enter adds one beside it. Before Excalidraw sees the key.
    const key = (e: KeyboardEvent) => {
      if ((e.key !== 'Tab' && e.key !== 'Enter') || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      const on = e.target as HTMLElement | null
      if (on?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')) return
      const state = api.current?.getAppState()
      if (!state || state.editingTextElement || state.openDialog || state.activeTool.type !== 'selection') return
      const picked = Object.keys(state.selectedElementIds).filter((id) => state.selectedElementIds[id])
      if (picked.length !== 1 || !isBox(work, picked[0])) return
      // A box on its own keeps Excalidraw's Enter, which types into it.
      if (e.key === 'Enter' && !hasParent(work, picked[0])) return
      e.preventDefault()
      e.stopPropagation()
      void add(picked[0], e.key === 'Tab' ? 'child' : 'sibling')
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work])
  const named = (text: string, next?: 'child' | 'sibling') => {
    const box = naming
    if (!box) return
    setNaming(null)
    void rename(work, box.id, text).then(() => {
      api.current?.updateScene({ appState: { selectedElementIds: { [box.id]: true } } })
      if (next) void add(box.id, next)
      else document.querySelector<HTMLElement>('.excalidraw canvas.interactive')?.focus()
    })
  }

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
    <>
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
      {naming && (
        <input
          className="map-name"
          aria-label="Name this box"
          placeholder={NEW_IDEA}
          autoFocus
          style={{ left: naming.left, top: naming.top, width: Math.max(120, naming.width), height: Math.max(32, naming.height) }}
          onBlur={(e) => named(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault()
              // Tab names it and grows a box from it; Enter names it and stops.
              named(e.currentTarget.value, e.key === 'Tab' ? 'child' : undefined)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              named('')
            }
            e.stopPropagation()
          }}
        />
      )}
    </>
  )
}
