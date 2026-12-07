import { useState } from 'react'
import type { Network } from '@/api/types'
import type { CatalogSearch } from '@/router'
import { CATEGORIES, NETWORKS, PRICE_MAX_CENTS, PRICE_MIN_CENTS, centsToEth, ethToCents } from '@/lib/catalog'
import { formatRange } from '@/lib/money'
import { RangeSlider } from '@/components/ui/slider'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface Props {
  search: CatalogSearch
  facets?: { categories: Record<string, number>; networks: Record<string, number> }
  onChange: (patch: Partial<CatalogSearch>) => void
}

const row = (active: boolean) => cn('flex w-full cursor-pointer items-center justify-between rounded px-3 py-1.5 text-left text-sm hover:text-ink', active ? 'bg-accent/15 text-accent font-bold' : 'text-accent')

/** Filtros combináveis; qualquer mudança reinicia a paginação (feito em `onChange` pela página). */
export function Filters({ search, facets, onChange }: Props) {
  const [range, setRange] = useState<[number, number]>([ethToCents(search.minPrice, PRICE_MIN_CENTS), ethToCents(search.maxPrice, PRICE_MAX_CENTS)])
  const count = (n: number | undefined) => (facets ? (n ?? 0) : null)
  const dirty = range[0] !== ethToCents(search.minPrice, PRICE_MIN_CENTS) || range[1] !== ethToCents(search.maxPrice, PRICE_MAX_CENTS)
  return (
    <div className="space-y-8 text-sm">
      <section aria-labelledby="flt-col">
        <h2 id="flt-col" className="mb-2 px-3 text-base font-bold">Coleções</h2>
        <ul>
          {CATEGORIES.map((c) => (
            <li key={c}>
              <button type="button" aria-pressed={search.category === c} onClick={() => onChange({ category: search.category === c ? undefined : c })} className={row(search.category === c)}>
                <span>{c}</span>
                {facets ? <span className="font-bold" aria-label={`${count(facets.categories[c])} itens`}>({count(facets.categories[c])})</span> : <Skeleton className="h-4 w-7" />}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="flt-price" className="px-3">
        <h2 id="flt-price" className="mb-4 text-base font-bold">Faixa de preço</h2>
        <RangeSlider min={PRICE_MIN_CENTS} max={PRICE_MAX_CENTS} step={1} minStepsBetweenThumbs={1} value={range} onValueChange={(v) => setRange([v[0], v[1]])} labels={['Preço mínimo', 'Preço máximo']} />
        <p className="mt-3" aria-live="polite">Preço: {formatRange(centsToEth(range[0]), centsToEth(range[1]))}</p>
        <Button size="sm" className="mt-3" disabled={!dirty && !search.minPrice && !search.maxPrice} onClick={() => {
          const atDefault = range[0] === PRICE_MIN_CENTS && range[1] === PRICE_MAX_CENTS
          onChange({ minPrice: atDefault ? undefined : centsToEth(range[0]), maxPrice: atDefault ? undefined : centsToEth(range[1]) })
        }}>Aplicar</Button>
      </section>
      <section aria-labelledby="flt-net">
        <h2 id="flt-net" className="mb-2 px-3 text-base font-bold">Rede</h2>
        <ul>
          {NETWORKS.map((n: Network) => (
            <li key={n}>
              <button type="button" aria-pressed={search.network === n} onClick={() => onChange({ network: search.network === n ? undefined : n })} className={row(search.network === n)}>
                <span>{n}</span>
                {facets ? <span className="text-muted" aria-label={`${count(facets.networks[n])} itens`}>({count(facets.networks[n])})</span> : <Skeleton className="h-4 w-7" />}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
