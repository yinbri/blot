import { Check, ChevronRight, type LucideIcon } from 'lucide-react'
import { DropdownMenu as M } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const Menu = M.Root
export const MenuTrigger = M.Trigger
export function MenuContent({ className, ...props }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content sideOffset={6} collisionPadding={8} className={cn('menu', className)} {...props} />
    </M.Portal>
  )
}
/** `danger` is for the one that deletes: it is red before you point at it, so it's never pressed by mistake. */
export function MenuItem({ className, danger, ...props }: ComponentProps<typeof M.Item> & { danger?: boolean }) {
  return <M.Item className={cn('menu-item', danger && 'menu-danger', className)} {...props} />
}
export function MenuCheck({ className, children, ...props }: ComponentProps<typeof M.CheckboxItem>) {
  return (
    <M.CheckboxItem className={cn('menu-item', className)} {...props}>
      {children}
      <M.ItemIndicator className="menu-check">
        <Check />
      </M.ItemIndicator>
    </M.CheckboxItem>
  )
}
/** One of several, with a line under it when the name isn't enough. */
export function MenuChoice({
  chosen,
  about,
  Icon,
  mark,
  hint,
  children,
  ...props
}: { chosen: boolean; about?: string; Icon?: LucideIcon; mark?: ReactNode; hint?: string } & ComponentProps<typeof M.Item>) {
  return (
    <M.Item role="menuitemradio" aria-checked={chosen} className={cn('menu-item', about && 'menu-tall')} {...props}>
      {Icon && <Icon />}
      {mark}
      <span>
        {children}
        {about && <small>{about}</small>}
      </span>
      {chosen ? <Check className="menu-check" /> : hint && <kbd>{hint}</kbd>}
    </M.Item>
  )
}
export function MenuSub({ label, value, Icon, children }: { label: string; value?: string; Icon?: LucideIcon; children: ReactNode }) {
  return (
    <M.Sub>
      <M.SubTrigger className="menu-item">
        {Icon && <Icon />} {label}
        {value && <span className="menu-value">{value}</span>}
        <ChevronRight className="menu-more" />
      </M.SubTrigger>
      <M.Portal>
        <M.SubContent sideOffset={4} collisionPadding={8} className="menu">
          {children}
        </M.SubContent>
      </M.Portal>
    </M.Sub>
  )
}
