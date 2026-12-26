import { Tooltip as T } from 'radix-ui'
import type { ReactNode } from 'react'

export const TooltipProvider = T.Provider

/** The label also names the button, so an icon never goes unexplained. */
export function Tip({
  label,
  keys,
  side = 'bottom',
  children,
}: {
  label: string
  keys?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: ReactNode
}) {
  return (
    <T.Root>
      <T.Trigger asChild aria-label={label}>
        {children}
      </T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} collisionPadding={8} className="tip">
          {label}
          {keys && <kbd>{keys}</kbd>}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
