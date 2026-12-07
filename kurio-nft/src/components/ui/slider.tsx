import * as React from 'react'
import * as Sl from '@radix-ui/react-slider'

/** Faixa dupla; `labels` dá nome acessível a cada polegar. */
export const RangeSlider = React.forwardRef<HTMLSpanElement, React.ComponentPropsWithoutRef<typeof Sl.Root> & { labels: [string, string] }>(({ labels, ...p }, ref) => (
  <Sl.Root ref={ref} className="relative flex h-5 w-full touch-none select-none items-center" {...p}>
    <Sl.Track className="bg-line relative h-[3px] grow rounded-full"><Sl.Range className="bg-accent absolute h-full" /></Sl.Track>
    {labels.map((l) => <Sl.Thumb key={l} aria-label={l} className="bg-accent-strong block size-4 rounded-full border-2 border-accent outline-none focus-visible:ring-2 focus-visible:ring-ink" />)}
  </Sl.Root>
))
RangeSlider.displayName = 'RangeSlider'
