import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { http } from './client'
import type { Nft, NftQuery, Page } from './types'

export const nftKeys = {
  all: ['nfts'] as const,
  list: (q: NftQuery) => ['nfts', 'list', q] as const,
  detail: (id: string) => ['nfts', 'detail', id] as const,
}

/** O `signal` cancela a requisição quando a consulta é substituída; a chave isola respostas por parâmetros. */
export const fetchNfts = (q: NftQuery, signal?: AbortSignal) => http.get<Page<Nft>>('/nfts', { params: q, signal }).then((r) => r.data)
export const fetchNft = (id: string, signal?: AbortSignal) => http.get<Nft>(`/nfts/${encodeURIComponent(id)}`, { signal }).then((r) => r.data)

export const useNfts = (q: NftQuery) =>
  useQuery({ queryKey: nftKeys.list(q), queryFn: ({ signal }) => fetchNfts(q, signal), placeholderData: keepPreviousData })

export const useNft = (id: string) => useQuery({ queryKey: nftKeys.detail(id), queryFn: ({ signal }) => fetchNft(id, signal) })

/** Detalhes de vários NFTs (compartilham o cache de `useNft`). */
export function useNftMap(ids: string[]) {
  const qs = useQueries({ queries: ids.map((id) => ({ queryKey: nftKeys.detail(id), queryFn: ({ signal }: { signal: AbortSignal }) => fetchNft(id, signal) })) })
  return Object.fromEntries(ids.map((id, i) => [id, qs[i]?.data])) as Record<string, Nft | undefined>
}
