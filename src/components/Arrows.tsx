import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Tip } from '@/components/ui/tooltip'
import { desktop, keys } from '@/lib/desktop'
import { travel, useTravel } from '@/lib/history'

/** Back and forward through the tab in front. They sit beside Search, wherever that is. */
export function Arrows({ className }: { className?: string }) {
  const { back, forward } = useTravel()
  return (
    <>
      <Tip label="Back" keys={desktop && keys('⌘[')}>
        <button className={className} aria-label="Back" disabled={!back} onClick={() => travel(-1)}>
          <ChevronLeft />
        </button>
      </Tip>
      <Tip label="Forward" keys={desktop && keys('⌘]')}>
        <button className={className} aria-label="Forward" disabled={!forward} onClick={() => travel(1)}>
          <ChevronRight />
        </button>
      </Tip>
    </>
  )
}
