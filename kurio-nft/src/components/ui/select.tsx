import * as React from 'react'
import * as S from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export const Select = S.Root
export const SelectValue = S.Value

export const SelectTrigger = React.forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof S.Trigger>>(({ className, children, ...p }, ref) => (
  <S.Trigger ref={ref} className={cn('inline-flex cursor-pointer items-center gap-2 text-sm hover:text-accent', className)} {...p}>
    {children}
    <S.Icon><ChevronDown size={14} aria-hidden /></S.Icon>
  </S.Trigger>
))
SelectTrigger.displayName = 'SelectTrigger'

export const SelectContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof S.Content>>(({ className, children, ...p }, ref) => (
  <S.Portal>
    <S.Content ref={ref} position="popper" sideOffset={6} align="end" className={cn('bg-surface-2 text-ink z-[70] min-w-48 rounded-md border border-line p-1 shadow-xl', className)} {...p}>
      <S.Viewport>{children}</S.Viewport>
    </S.Content>
  </S.Portal>
))
SelectContent.displayName = 'SelectContent'

export const SelectItem = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof S.Item>>(({ className, children, ...p }, ref) => (
  <S.Item ref={ref} className={cn('data-[highlighted]:bg-accent/15 data-[highlighted]:text-accent relative flex cursor-pointer select-none items-center rounded px-8 py-2 text-sm outline-none', className)} {...p}>
    <S.ItemIndicator className="absolute left-2"><Check size={14} aria-hidden /></S.ItemIndicator>
    <S.ItemText>{children}</S.ItemText>
  </S.Item>
))
SelectItem.displayName = 'SelectItem'
