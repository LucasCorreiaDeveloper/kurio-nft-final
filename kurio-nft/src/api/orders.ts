import { useQuery } from '@tanstack/react-query'
import { http } from './client'
import type { Collector, Network, Order, Wallet } from './types'
import { useUserId } from '@/auth/session'
import { fnv } from '@/lib/hash'

export interface OrderInput {
  walletId: string
  network: Network
  provider: Wallet['provider']
  collector: Collector
  quoteId: string
  coupon?: string
}

export const ordersKey = (uid: string | null) => ['orders', uid] as const
export const orderKey = (uid: string | null, id: string) => ['orders', uid, id] as const
export const pendingOrderKey = (uid: string | null) => ['orders', uid, 'pending'] as const

export const createOrder = (body: OrderInput, idempotencyKey: string) =>
  http.post<Order>('/orders', body, { headers: { 'Idempotency-Key': idempotencyKey } }).then((r) => r.data)

/**
 * Chave de idempotência por tentativa: o MESMO conteúdo reutiliza a mesma chave (reenvio após timeout recupera
 * o mesmo pedido); conteúdo diferente (nova cotação) gera nova chave. Fica no sessionStorage para sobreviver a refresh.
 */
const ATTEMPT = 'kurio.orderAttempt'
export function attemptKey(body: OrderInput): string {
  const hash = fnv(JSON.stringify(body))
  try {
    const saved = JSON.parse(sessionStorage.getItem(ATTEMPT) ?? 'null') as { hash: string; key: string } | null
    if (saved?.hash === hash) return saved.key
  } catch { /* storage corrompido: gera nova */ }
  const key = `idem_${crypto.randomUUID?.() ?? `${Date.now()}_${Math.random().toString(16).slice(2)}`}`
  try { sessionStorage.setItem(ATTEMPT, JSON.stringify({ hash, key })) } catch { /* noop */ }
  return key
}
export const clearAttempt = () => { try { sessionStorage.removeItem(ATTEMPT) } catch { /* noop */ } }

/** Pedido pendente continua sendo consultado até virar confirmado ou recusado (estados terminais). */
export function useOrder(id: string) {
  const uid = useUserId()
  return useQuery({
    queryKey: orderKey(uid, id),
    queryFn: ({ signal }) => http.get<Order>(`/orders/${encodeURIComponent(id)}`, { signal }).then((r) => r.data),
    enabled: !!uid,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 1500 : false),
    staleTime: (q) => (q.state.data && q.state.data.status !== 'pending' ? Infinity : 0),
  })
}

export function usePendingOrder() {
  const uid = useUserId()
  return useQuery({
    queryKey: pendingOrderKey(uid),
    queryFn: ({ signal }) => http.get<{ items: Order[] }>('/orders', { params: { status: 'pending' }, signal }).then((r) => r.data.items[0] ?? null),
    enabled: !!uid,
    refetchInterval: (q) => (q.state.data ? 2000 : false),
  })
}
