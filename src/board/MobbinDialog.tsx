import { Check, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Sheet } from '@/components/run/dialogs'
import { PickMenu } from '@/components/run/menus'
import { Button } from '@/components/ui/button'
import { desktop, type Screen } from '@/lib/desktop'
import { pictureFrom } from '@/lib/links'
import { closeMobbin, useMobbin } from '@/lib/mobbin'
import { why } from '@/lib/agents'
import { addToBoard } from '@/lib/store'

const KINDS = [
  { id: 'web', name: 'Websites' },
  { id: 'ios', name: 'Phone apps' },
]

/** Real app screens from Mobbin, picked by you and kept on a board. */
export function MobbinDialog() {
  const ask = useMobbin()
  return (
    <Sheet
      open={!!ask}
      onOpenChange={(o) => !o && closeMobbin()}
      title="Search Mobbin"
      about="Real screens from real apps. Pick the ones worth keeping."
      wide
    >
      {ask && <Find key={`${ask.query} ${ask.platform}`} {...ask} />}
    </Sheet>
  )
}

function Find({ query, platform, work, folder }: { query: string; platform: 'web' | 'ios'; work: string; folder: string }) {
  const [connected, setConnected] = useState<boolean | null>(null)
  const [words, setWords] = useState(query)
  const [kind, setKind] = useState(platform)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [found, setFound] = useState<{ screens: Screen[]; notice: string } | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const act = async (doing: string, work: () => Promise<void>) => {
    setBusy(doing)
    setProblem('')
    try {
      await work()
    } catch (e) {
      const message = why(e)
      if (message !== 'Stopped') setProblem(message)
      setConnected(await desktop!.mobbin('state').catch(() => false))
    }
    setBusy('')
  }
  const search = () =>
    void act('Searching Mobbin', async () => {
      setPicked([])
      setFound(await desktop!.mobbin('search', { query: words, platform: kind }))
    })
  useEffect(() => {
    void desktop!.mobbin('state').then((on) => {
      setConnected(on)
      if (on && query) search()
    })
    // Closing the window gives up on a sign-in that's still open.
    return () => void desktop!.mobbin('cancel')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const add = () =>
    void act('Adding', async () => {
      const chosen = found!.screens.filter((s) => picked.includes(s.id))
      const items = await Promise.all(
        chosen.map(async (s) => ({
          type: 'link' as const,
          w: 280,
          url: s.url,
          text: s.app ? `${s.app} screen` : 'Mobbin screen',
          by: 'Mobbin',
          folder: folder || undefined,
          ...(work && { on: [work] }),
          ...(await pictureFrom(await desktop!.mobbin('picture', s.image))),
        })),
      )
      addToBoard(items)
      toast(items.length === 1 ? 'Screen added' : `${items.length} screens added`)
      closeMobbin()
    })

  if (connected === null) return <p className="shimmer mobbin-none">Checking your Mobbin connection</p>
  if (!connected)
    return (
      <div className="mobbin-none">
        <p>Connect your Mobbin account to search it from here. You sign in on Mobbin’s own page, and it needs a paid Mobbin plan.</p>
        {problem && <p role="alert">{problem}</p>}
        <Button
          disabled={!!busy}
          onClick={() => void act('Waiting for you in your browser', async () => setConnected(await desktop!.mobbin('connect')))}
        >
          {busy || 'Connect Mobbin'}
        </Button>
      </div>
    )
  return (
    <>
      <form
        className="mobbin-search"
        onSubmit={(e) => {
          e.preventDefault()
          if (words.trim() && !busy) search()
        }}
      >
        <label className="board-search">
          <Search />
          <input
            autoFocus
            value={words}
            aria-label="What to look for"
            placeholder="Settings screen in a notes app"
            onChange={(e) => setWords(e.target.value)}
          />
        </label>
        <PickMenu label="Look in" value={kind} options={KINDS} onChange={(k) => setKind(k as 'web' | 'ios')} />
        <Button type="submit" size="sm" disabled={!words.trim() || !!busy}>
          Search
        </Button>
      </form>
      {problem && (
        <p className="mobbin-note" role="alert">
          {problem}
        </p>
      )}
      {busy === 'Searching Mobbin' ? (
        <p className="shimmer mobbin-none">{busy}</p>
      ) : (
        found && (
          <>
            {!found.screens.length && <p className="mobbin-none">Nothing found. Try plainer words.</p>}
            <ul className="mobbin-grid" data-kind={kind}>
              {found.screens.map((s) => {
                const on = picked.includes(s.id)
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={s.app || 'Screen'}
                      onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                    >
                      {s.small ? <img src={s.small} alt="" /> : <i />}
                      <span>{s.app}</span>
                      {on && <Check />}
                    </button>
                  </li>
                )
              })}
            </ul>
            {found.notice && <p className="mobbin-note">{found.notice}</p>}
          </>
        )
      )}
      <footer>
        <Button
          variant="ghost"
          size="sm"
          disabled={!!busy}
          onClick={() => void act('', async () => setConnected(await desktop!.mobbin('forget')))}
        >
          Disconnect
        </Button>
        <Button size="sm" disabled={!picked.length || !!busy} onClick={add}>
          {busy === 'Adding' ? 'Adding' : picked.length > 1 ? `Add ${picked.length} screens` : 'Add'}
        </Button>
      </footer>
    </>
  )
}
