import type { CatalogTab, Network, SortKey } from '@/api/types'

export const CATEGORIES = ['Arte digital', 'Fotografia', 'Música', 'Arte 3D', 'Colecionáveis', 'Generativa', 'Jogos', 'Assinaturas', 'Utilidade'] as const
export const NETWORKS: Network[] = ['Ethereum', 'Polygon', 'Solana']
export const SORT_LABELS: Record<SortKey, string> = { recent: 'Listados recentemente', 'price-asc': 'Menor preço', 'price-desc': 'Maior preço', name: 'Nome (A–Z)' }
export const TAB_LABELS: Record<CatalogTab, string> = { all: 'Todos os NFTs', new: 'Novos lançamentos', trending: 'Em alta' }
export const PAGE_SIZE = 9
/** Limites do slider de preço, em centésimos de ETH (evita ponto flutuante). */
export const PRICE_MIN_CENTS = 2
export const PRICE_MAX_CENTS = 1230

export const centsToEth = (c: number) => (c / 100).toFixed(2)
export const ethToCents = (v: string | undefined, fallback: number) => (v && Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) : fallback)

/** Edição padrão: 1/50 se houver estoque (como no layout); senão a primeira com estoque. */
export function defaultEdition<E extends { id: string; available: number }>(editions: E[]): E | undefined {
  return editions.find((e) => e.id === '1-50' && e.available > 0) ?? editions.find((e) => e.available > 0) ?? editions[0]
}
