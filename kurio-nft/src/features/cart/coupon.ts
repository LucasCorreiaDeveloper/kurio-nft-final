import { useSyncExternalStore } from 'react'

const KEY = 'kurio.coupon'
const read = () => { try { return sessionStorage.getItem(KEY) } catch { return null } }
let applied: string | null = read()
const subs = new Set<() => void>()

/** Cupom aplicado: compartilhado entre carrinho e pagamento, mantido durante a sessão do navegador. */
export const couponStore = {
  get: () => applied,
  set(code: string | null) {
    applied = code
    try { code ? sessionStorage.setItem(KEY, code) : sessionStorage.removeItem(KEY) } catch { /* noop */ }
    subs.forEach((f) => f())
  },
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f) } },
}
export const useCoupon = () => useSyncExternalStore(couponStore.subscribe, couponStore.get, () => null)
