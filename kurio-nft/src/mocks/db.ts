import Decimal from 'decimal.js'
import type { CartItem, Nft, Order, OrderStatus, Quote, RealtimeEvent, User, Wallet } from '@/api/types'
import { addEth, mulEth } from '@/lib/money'
import { buildNfts } from './fixtures'
import { fnv } from './rng'

export interface UserRec extends User { passwordHash: string; salt: string }

export interface DbState {
  nfts: Nft[]
  users: UserRec[]
  sessions: Record<string, { userId: string; expiresAt: string }>
  expiredTokens: string[]
  favorites: Record<string, string[]>
  carts: Record<string, CartItem[]>
  cartVersion: Record<string, number>
  wallets: Record<string, Wallet[]>
  orders: Order[]
  idem: Record<string, { hash: string; orderId: string }>
  seq: number
}

const KEY = 'kurio.mock.db.v1'
export const NETWORK_FEE = '0.016'
export const COUPONS: Record<string, { pct: string; expired?: boolean }> = {
  LANCAMENTO10: { pct: '0.10' }, KURIO5: { pct: '0.05' }, EXPIRADO20: { pct: '0.20', expired: true },
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`)
  if (globalThis.crypto?.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  return fnv(`${salt}:${password}`).repeat(8)
}

async function seed(): Promise<DbState> {
  const mk = async (id: string, username: string, displayName: string, email: string, pwd: string, ens: string): Promise<UserRec> => {
    const salt = `salt-${id}`
    return { id, username, displayName, email, ens, walletNickname: `${displayName.split(' ')[0]} Wallet`, passwordHash: await hashPassword(pwd, salt), salt }
  }
  const users = [
    await mk('u1', 'lucas', 'Lucas Colecionador', 'lucas@kurio.dev', 'Senha@123', 'lucas'),
    await mk('u2', 'ana', 'Ana Curadora', 'ana@kurio.dev', 'Senha@456', 'ana'),
  ]
  return {
    nfts: buildNfts(), users, sessions: {}, expiredTokens: [], favorites: { u1: [], u2: [] }, carts: { u1: [], u2: [] },
    cartVersion: { u1: 1, u2: 1 },
    wallets: {
      u1: [
        { id: 'w-main', kind: 'primary', displayName: 'Principal', nickname: 'Cofre principal', profileName: 'Lucas Colecionador', address: '0xA91F0c7e2b94d1a65f38e07c4b19d2a85f6eE82C', network: 'Ethereum', provider: 'MetaMask', referralCode: 'KURIO-LUCAS', email: 'lucas@kurio.dev', ens: 'lucas' },
        { id: 'w-reserve', kind: 'secondary', displayName: 'Reserva', nickname: 'Reserva Polygon', profileName: 'Lucas Colecionador', address: '0x7B3d9e12c4a85f06b7d3e91a2c48f05b6d7e93a1', network: 'Polygon', provider: 'Coinbase Wallet', referralCode: 'KURIO-LUCAS', email: 'lucas@kurio.dev', ens: 'nova.kurio' },
      ],
      u2: [],
    },
    orders: [], idem: {}, seq: 0,
  }
}

/** Timers de confirmação de pedido: cancelados no reset para um pedido antigo nunca mexer no banco novo. */
const timers = new Set<ReturnType<typeof setTimeout>>()
export function schedule(fn: () => void, ms: number) {
  const t = setTimeout(() => { timers.delete(t); fn() }, ms)
  timers.add(t)
}
export const cancelScheduled = () => { timers.forEach(clearTimeout); timers.clear() }

export let db: DbState

export async function initDb() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) { db = JSON.parse(raw) as DbState; return }
  } catch { /* storage corrompido: recomeça do seed */ }
  db = await seed()
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* noop */ } }
/** Restaura integralmente o cenário conhecido. */
export async function resetDb() {
  cancelScheduled()
  try { localStorage.removeItem(KEY) } catch { /* noop */ }
  db = await seed()
  save()
}

/* ---------- barramento de eventos (consumido pelo Socket.IO na Etapa 6) ---------- */
type BusEvent = { name: 'nft.updated' | 'order.updated'; event: RealtimeEvent }
const listeners = new Set<(e: BusEvent) => void>()
export const bus = { on: (fn: (e: BusEvent) => void) => (listeners.add(fn), () => listeners.delete(fn)) }
export function emit(name: BusEvent['name'], resource: RealtimeEvent['resource'], version: number, data: unknown, userId?: string) {
  db.seq += 1
  const event: RealtimeEvent = { eventId: `evt_${db.seq}`, resource, version, userId, data }
  listeners.forEach((l) => l({ name, event }))
}

/* ---------- regras de negócio ---------- */
export const findNft = (id: string) => db.nfts.find((n) => n.id === id)

export function patchNft(id: string, patch: { price?: string; editions?: Record<string, number> }) {
  const n = findNft(id)
  if (!n) return
  if (patch.price) n.price = patch.price
  for (const [eid, avail] of Object.entries(patch.editions ?? {})) {
    const ed = n.editions.find((e) => e.id === eid)
    if (ed) ed.available = avail
  }
  n.version += 1
  n.updatedAt = new Date().toISOString()
  save()
  emit('nft.updated', { type: 'nft', id: n.id }, n.version, { price: n.price, editions: n.editions })
}

export function computeQuote(items: CartItem[], couponCode?: string): Quote {
  const lines = items.flatMap((it) => {
    const n = findNft(it.nftId)
    return n ? [{ nftId: n.id, editionId: it.editionId, quantity: it.quantity, unitPrice: n.price, subtotal: mulEth(n.price, it.quantity), version: n.version }] : []
  })
  const subtotal = addEth(...lines.map((l) => l.subtotal))
  const code = couponCode?.trim().toUpperCase()
  const cp = code ? COUPONS[code] : undefined
  const coupon: Quote['coupon'] = code ? { code, valid: !!cp && !cp.expired, reason: !cp ? 'invalid' : cp.expired ? 'expired' : undefined } : undefined
  const discount = coupon?.valid && cp ? new Decimal(subtotal).times(cp.pct).toFixed() : '0'
  const networkFee = lines.length ? NETWORK_FEE : '0'
  const total = new Decimal(subtotal).minus(discount).plus(networkFee).toFixed()
  const quoteId = `q_${fnv(JSON.stringify([lines.map((l) => [l.nftId, l.editionId, l.quantity, l.unitPrice, l.version]), coupon?.valid ? code : '', networkFee]))}`
  return { quoteId, lines, subtotal, discount, networkFee, total, coupon, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString() }
}

/** Primeira linha do carrinho cujo estoque não cobre a quantidade. */
export function availabilityConflict(userId: string) {
  for (const it of db.carts[userId] ?? []) {
    const ed = findNft(it.nftId)?.editions.find((e) => e.id === it.editionId)
    if (!ed || ed.available < it.quantity) return it
  }
  return null
}

export function bumpCart(userId: string) { db.cartVersion[userId] = (db.cartVersion[userId] ?? 0) + 1 }

export function setOrderStatus(order: Order, status: OrderStatus, reason?: string) {
  if (order.status !== 'pending') return // estados terminais não regridem
  if (!db.orders.includes(order)) return // pedido de um banco já resetado
  order.status = status
  order.version += 1
  order.rejectionReason = reason
  if (status === 'confirmed') {
    const cart = db.carts[order.userId ?? ''] ?? []
    for (const l of order.snapshot.lines) {
      const it = cart.find((c) => c.nftId === l.nftId && c.editionId === l.editionId)
      if (it) it.quantity -= l.quantity // remove só o que foi comprado
    }
    if (order.userId) { db.carts[order.userId] = cart.filter((c) => c.quantity > 0); bumpCart(order.userId) }
    order.txHash = `0x${fnv(order.id)}${fnv(order.id + 'a')}${fnv(order.id + 'b')}${fnv(order.id + 'c')}`
    for (const l of order.snapshot.lines) {
      const n = findNft(l.nftId)
      const ed = n?.editions.find((e) => e.id === l.editionId)
      if (n && ed) { ed.available = Math.max(0, ed.available - l.quantity); n.version += 1; emit('nft.updated', { type: 'nft', id: n.id }, n.version, { price: n.price, editions: n.editions }) }
    }
  }
  save()
  emit('order.updated', { type: 'order', id: order.id }, order.version, { status, txHash: order.txHash, rejectionReason: reason }, order.userId)
}
