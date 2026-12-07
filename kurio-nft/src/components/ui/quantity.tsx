import { Minus, Plus } from 'lucide-react'

/** Quantidade inteira com limites; `name` torna os rótulos únicos quando há várias linhas. */
export function Quantity({ value, max, min = 1, onChange, name, disabled }: { value: number; max: number; min?: number; onChange: (n: number) => void; name?: string; disabled?: boolean }) {
  const btn = 'bg-accent text-bg grid size-8 place-items-center rounded-full disabled:opacity-40 md:size-10'
  const sfx = name ? ` de ${name}` : ''
  return (
    <div role="group" aria-label={`Quantidade${sfx}`} className="flex items-center gap-3">
      <button type="button" className={btn} aria-label={`Diminuir quantidade${sfx}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Minus size={16} aria-hidden /></button>
      <output aria-live="polite" className="min-w-6 text-center text-base">{value}</output>
      <button type="button" className={btn} aria-label={`Aumentar quantidade${sfx}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}><Plus size={16} aria-hidden /></button>
    </div>
  )
}
