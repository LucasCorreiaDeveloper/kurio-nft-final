import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CatalogSearch } from '@/router'

const box = 'grid size-10 place-items-center rounded-md border border-line text-sm'

/** Links reais com `page` na URL: restauram pelo histórico e funcionam com refresh. */
export function Pagination({ page, totalPages }: { page: number; totalPages: number }) {
  if (totalPages <= 1) return null
  const start = Math.max(1, Math.min(page - 1, totalPages - 3))
  const pages = Array.from({ length: Math.min(4, totalPages) }, (_, i) => start + i)
  const to = (p: number) => ({ to: '/' as const, from: '/' as const, search: (prev: CatalogSearch) => ({ ...prev, page: p }), hash: 'catalogo' })
  return (
    <nav aria-label="Paginação" className="flex items-center justify-end gap-2">
      {page > 1 && <Link {...to(page - 1)} aria-label="Página anterior" className={cn(box, 'hover:border-accent')}><ChevronLeft size={16} aria-hidden /></Link>}
      {pages.map((p) => (
        <Link key={p} {...to(p)} aria-label={`Página ${p}`} aria-current={p === page ? 'page' : undefined} className={cn(box, p === page ? 'bg-accent text-bg border-accent font-bold' : 'hover:border-accent')}>{p}</Link>
      ))}
      {page < totalPages && <Link {...to(page + 1)} aria-label="Próxima página" className={cn(box, 'hover:border-accent')}><ChevronRight size={16} aria-hidden /></Link>}
    </nav>
  )
}
