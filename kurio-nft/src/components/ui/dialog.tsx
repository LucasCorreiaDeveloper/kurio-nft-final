import * as React from 'react'
import * as D from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

export const Dialog = D.Root
export const DialogTrigger = D.Trigger
export const DialogClose = D.Close
export const DialogTitle = D.Title
export const DialogDescription = D.Description

/** Foco preso, Esc fecha e o foco volta ao gatilho (Radix). `side="bottom"` vira drawer. */
export const DialogContent = React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<typeof D.Content> & { side?: 'center' | 'bottom' }>(
  ({ className, children, side = 'center', ...props }, ref) => (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/70" />
      <D.Content
        ref={ref}
        className={cn(
          'bg-surface text-ink fixed z-50 border border-line shadow-2xl',
          side === 'center' ? 'left-1/2 top-1/2 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-md p-6' : 'inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl p-5',
          className,
        )}
        {...props}
      >
        {children}
        <D.Close aria-label="Fechar" className="text-accent absolute right-3 top-3 rounded p-1 hover:bg-accent/10"><X size={16} aria-hidden /></D.Close>
      </D.Content>
    </D.Portal>
  ),
)
DialogContent.displayName = 'DialogContent'
