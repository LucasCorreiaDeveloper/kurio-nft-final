import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { http } from './client'
import type { CartItem, Quote } from './types'
import { useUserId } from '@/auth/session'

/** A cotação da API é a referência para preços, desconto, taxa e total (inclusive para visitantes). */
export const fetchQuote = (items: CartItem[] | undefined, coupon?: string, signal?: AbortSignal) =>
  http.post<Quote>('/quote', { items, coupon }, { signal }).then((r) => r.data)

export const itemsKey = (items: CartItem[]) => items.map((i) => `${i.nftId}:${i.editionId}:${i.quantity}`).join('|')

export function useQuote(items: CartItem[], coupon: string | null) {
  const uid = useUserId()
  return useQuery({
    queryKey: ['quote', uid, itemsKey(items), coupon],
    queryFn: ({ signal }) => fetchQuote(uid ? undefined : items, coupon ?? undefined, signal),
    enabled: items.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 5_000,
  })
}
