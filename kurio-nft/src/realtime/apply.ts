import type { QueryClient } from '@tanstack/react-query'
import { nftKeys } from '@/api/nfts'
import { orderKey, pendingOrderKey } from '@/api/orders'
import type { CartItem, Nft, Order, OrderStatus, Page, RealtimeEvent } from '@/api/types'
import { cartKey, guestCart } from '@/features/cart/cart'
import { toast } from '@/components/ui/toaster'
import { formatEth, eqEth } from '@/lib/money'

export interface NftEventData { price: string; editions: Nft['editions'] }
export interface OrderEventData { status: OrderStatus; txHash?: string; rejectionReason?: string }

/** Ids já processados nesta sessão: eventos duplicados nunca reaplicam efeitos. */
const MAX_SEEN = 500
export function createDedupe() {
  const seen = new Set<string>()
  return {
    isNew(id: string) {
      if (seen.has(id)) return false
      seen.add(id)
      if (seen.size > MAX_SEEN) seen.delete(seen.values().next().value as string)
      return true
    },
    clear: () => seen.clear(),
  }
}

/** O NFT importa para o usuário se a tela de detalhe está aberta ou se ele está no carrinho. */
function isRelevant(qc: QueryClient, uid: string | null, nftId: string) {
  const detail = qc.getQueryCache().find({ queryKey: nftKeys.detail(nftId) })
  if (detail && detail.getObserversCount() > 0) return true
  const items = uid ? qc.getQueryData<{ items: CartItem[] }>(cartKey(uid))?.items : guestCart.get()
  return !!items?.some((i) => i.nftId === nftId)
}

export function applyNftEvent(qc: QueryClient, uid: string | null, ev: RealtimeEvent<NftEventData>): boolean {
  if (ev.resource.type !== 'nft') return false
  const id = ev.resource.id
  const key = nftKeys.detail(id)
  const cached = qc.getQueryData<Nft>(key)
  // versão menor ou igual = evento antigo/duplicado: nunca regride um estado mais recente
  if (cached && ev.version <= cached.version) return false

  let before: Pick<Nft, 'name' | 'price' | 'editions'> | undefined = cached
  if (cached) qc.setQueryData<Nft>(key, { ...cached, price: ev.data.price, editions: ev.data.editions, version: ev.version, updatedAt: new Date().toISOString() })
  qc.setQueriesData<Page<Nft>>({ queryKey: ['nfts', 'list'] }, (page) => {
    if (!page) return page
    return { ...page, items: page.items.map((n) => {
      if (n.id !== id || ev.version <= n.version) return n
      before ??= n
      return { ...n, price: ev.data.price, editions: ev.data.editions, version: ev.version }
    }) }
  })
  // cotação/resumo voltam a ser calculados pela API (referência dos valores)
  void qc.invalidateQueries({ queryKey: ['quote'] })

  if (before && isRelevant(qc, uid, id)) {
    if (!eqEth(before.price, ev.data.price)) toast(`O preço de ${before.name} mudou de ${formatEth(before.price)} para ${formatEth(ev.data.price)}.`, 'info')
    else {
      const soldOut = ev.data.editions.find((e) => e.available < 1 && before!.editions.find((b) => b.id === e.id)?.available)
      toast(soldOut ? `A edição ${soldOut.label} de ${before.name} esgotou.` : `A disponibilidade de ${before.name} foi atualizada.`, 'info')
    }
  }
  return true
}

export function applyOrderEvent(qc: QueryClient, uid: string | null, ev: RealtimeEvent<OrderEventData>): boolean {
  if (ev.resource.type !== 'order') return false
  // evento de outra sessão/usuário: descarta
  if (!uid || ev.userId !== uid) return false
  const key = orderKey(uid, ev.resource.id)
  const cached = qc.getQueryData<Order>(key)
  if (cached) {
    if (ev.version <= cached.version) return false
    if (cached.status !== 'pending') return false // confirmado/recusado são terminais
    qc.setQueryData<Order>(key, { ...cached, status: ev.data.status, version: ev.version, txHash: ev.data.txHash, rejectionReason: ev.data.rejectionReason })
  } else {
    void qc.invalidateQueries({ queryKey: key })
  }
  void qc.invalidateQueries({ queryKey: pendingOrderKey(uid) })
  if (ev.data.status === 'confirmed') toast('Pedido confirmado na rede.', 'success')
  if (ev.data.status === 'rejected') toast('O pagamento foi recusado.', 'error')
  if (ev.data.status !== 'pending') {
    void qc.invalidateQueries({ queryKey: ['cart'] }); void qc.invalidateQueries({ queryKey: ['quote'] }); void qc.invalidateQueries({ queryKey: ['nfts'] })
  }
  return true
}

/** Após reconectar: reconcilia com a API REST os recursos ativos (as consultas inativas só ficam marcadas como velhas). */
export function reconcile(qc: QueryClient) {
  for (const k of ['nfts', 'quote', 'cart', 'orders', 'favorites'] as const) void qc.invalidateQueries({ queryKey: [k] })
}
