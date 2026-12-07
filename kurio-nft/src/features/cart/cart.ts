import { useSyncExternalStore } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, http } from '@/api/client'
import type { Cart, CartItem } from '@/api/types'
import { useAuth, useUserId } from '@/auth/session'
import { toast } from '@/components/ui/toaster'

const KEY = 'kurio.guestCart'
const readGuest = (): CartItem[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartItem[] } catch { return [] } }
let guestItems = readGuest()
const subs = new Set<() => void>()
/** Carrinho do visitante: persiste em localStorage e é enviado à API ao autenticar. */
export const guestCart = {
  get: () => guestItems,
  set(items: CartItem[]) { guestItems = items; try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* noop */ } subs.forEach((f) => f()) },
  clear() { this.set([]) },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f) } },
}

export const cartKey = (uid: string | null) => ['cart', uid] as const

export function useCart() {
  const { userId: uid, pending, failed } = useAuth()
  const guest = useSyncExternalStore(guestCart.subscribe, guestCart.get)
  const q = useQuery({ queryKey: cartKey(uid), queryFn: ({ signal }) => http.get<Cart>('/cart', { signal }).then((r) => r.data), enabled: !!uid })
  // sessão ainda sendo confirmada: nunca mostrar (nem alterar) o carrinho de visitante
  const items = uid ? (q.data?.items ?? []) : pending ? [] : guest
  return { items, count: items.reduce((a, i) => a + i.quantity, 0), isLoading: pending && !failed || (!!uid && q.isPending), isError: failed || (!!uid && q.isError), refetch: q.refetch }
}

export interface AddInput { nftId: string; editionId: string; quantity: number; max: number }

export function useAddToCart() {
  const qc = useQueryClient()
  const uid = useUserId()
  return useMutation({
    mutationFn: async ({ nftId, editionId, quantity, max }: AddInput) => {
      if (uid) return (await http.post<Cart>('/cart/items', { nftId, editionId, quantity })).data
      const cur = guestCart.get().find((i) => i.nftId === nftId && i.editionId === editionId)
      const next = (cur?.quantity ?? 0) + quantity
      if (next > max) throw new ApiError(409, { code: 'AVAILABILITY_CONFLICT', message: max ? `Só restam ${max} unidades desta edição.` : 'Edição esgotada.' })
      guestCart.set(cur ? guestCart.get().map((i) => (i === cur ? { ...i, quantity: next } : i)) : [...guestCart.get(), { nftId, editionId, quantity }])
      return null
    },
    onSuccess: (cart) => { if (cart) qc.setQueryData(cartKey(uid), cart) },
  })
}

/** Alterar quantidade / remover: otimista para quem está autenticado, com rollback e aviso em falha. */
export function useCartActions() {
  const qc = useQueryClient()
  const uid = useUserId()
  const key = cartKey(uid)
  const settle = () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['quote'] }) }
  const optimistic = async (fn: (items: CartItem[]) => CartItem[]) => {
    await qc.cancelQueries({ queryKey: key })
    const previous = qc.getQueryData<Cart>(key)
    if (previous) qc.setQueryData<Cart>(key, { ...previous, items: fn(previous.items) })
    return { previous }
  }
  const rollback = (e: unknown, _v: unknown, ctx?: { previous?: Cart }) => {
    if (ctx?.previous) qc.setQueryData(key, ctx.previous)
    toast(e instanceof ApiError ? e.message : 'Não foi possível atualizar o carrinho.', 'error')
  }
  const setQuantity = useMutation({
    mutationFn: async (v: { nftId: string; editionId: string; quantity: number }) => {
      if (uid) await http.patch(`/cart/items/${v.nftId}/${v.editionId}`, { quantity: v.quantity })
      else guestCart.set(guestCart.get().map((i) => (i.nftId === v.nftId && i.editionId === v.editionId ? { ...i, quantity: v.quantity } : i)))
    },
    onMutate: (v) => optimistic((items) => items.map((i) => (i.nftId === v.nftId && i.editionId === v.editionId ? { ...i, quantity: v.quantity } : i))),
    onError: rollback,
    onSettled: settle,
  })
  const remove = useMutation({
    mutationFn: async (v: { nftId: string; editionId: string }) => {
      if (uid) await http.delete(`/cart/items/${v.nftId}/${v.editionId}`)
      else guestCart.set(guestCart.get().filter((i) => !(i.nftId === v.nftId && i.editionId === v.editionId)))
    },
    onMutate: (v) => optimistic((items) => items.filter((i) => !(i.nftId === v.nftId && i.editionId === v.editionId))),
    onError: rollback,
    onSettled: settle,
  })
  return { setQuantity, remove }
}
