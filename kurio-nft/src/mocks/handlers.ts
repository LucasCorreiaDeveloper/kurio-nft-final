import { delay, http, HttpResponse } from 'msw'
import Decimal from 'decimal.js'
import type { ApiErrorBody, CartItem, Collector, Network, Nft, NftQuery, Order, Quote, Wallet } from '@/api/types'
import {
  availabilityConflict, bumpCart, computeQuote, db, findNft, hashPassword, patchNft, save, schedule, setOrderStatus, type UserRec,
} from './db'
import { getScenario, getSettleMs, latencyFor, once, shouldFlake } from './scenarios'
import { fnv } from './rng'
import { isNewTab, trendScore } from './fixtures'
import { addEth } from '@/lib/money'

/* ---------- utilidades ---------- */
const err = (status: number, code: ApiErrorBody['code'], message: string, extra: Partial<ApiErrorBody> = {}) =>
  HttpResponse.json({ code, message, ...extra } satisfies ApiErrorBody, { status })
const invalid = (fields: Record<string, string>) => err(422, 'VALIDATION', 'Verifique os campos informados.', { fields })
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ADDRESS = /^0x[a-fA-F0-9]{40}$/
const NETWORKS: Network[] = ['Ethereum', 'Polygon', 'Solana']
const PROVIDERS = ['WalletConnect', 'MetaMask', 'Coinbase Wallet'] as const
const SESSION_MS = 12 * 3600_000

type Ctx = { request: Request; params: Record<string, string>; url: URL; user: UserRec | null; body: Record<string, unknown> }

async function gate(request: Request): Promise<Response | null> {
  const s = getScenario()
  const { pathname } = new URL(request.url)
  const catalog = pathname.startsWith('/api/nfts')
  await delay(latencyFor(request.url, catalog))
  if (s.offline) return HttpResponse.error()
  if (shouldFlake(request.method, pathname)) return err(503, 'TRANSIENT', 'Serviço temporariamente indisponível.')
  if (s.httpStatus && (catalog || pathname.startsWith('/api/cart'))) {
    return s.httpStatus === 500 ? err(500, 'TRANSIENT', 'Erro interno do servidor.') : err(400, 'VALIDATION', 'Requisição inválida.')
  }
  return null
}

function authenticate(request: Request): { user: UserRec } | { res: Response } {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '')
  if (!token) return { res: err(401, 'UNAUTHENTICATED', 'Entre para continuar.') }
  if (db.expiredTokens.includes(token)) { delete db.sessions[token]; save(); return { res: err(401, 'SESSION_EXPIRED', 'Sua sessão expirou. Entre novamente.') } }
  const sess = db.sessions[token]
  if (!sess) return { res: err(401, 'UNAUTHENTICATED', 'Sessão inválida.') }
  if (Date.parse(sess.expiresAt) < Date.now()) { delete db.sessions[token]; save(); return { res: err(401, 'SESSION_EXPIRED', 'Sua sessão expirou. Entre novamente.') } }
  const user = db.users.find((u) => u.id === sess.userId)
  return user ? { user } : { res: err(401, 'UNAUTHENTICATED', 'Sessão inválida.') }
}

const route = (auth: boolean, fn: (c: Ctx) => Response | Promise<Response>) =>
  async ({ request, params }: { request: Request; params: Record<string, string | readonly string[] | undefined> }) => {
    const g = await gate(request)
    if (g) return g
    let user: UserRec | null = null
    if (auth) { const a = authenticate(request); if ('res' in a) return a.res; user = a.user }
    const body = ['POST', 'PUT', 'PATCH'].includes(request.method) ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {}
    return fn({ request, params: params as Record<string, string>, url: new URL(request.url), user, body })
  }

const publicUser = ({ passwordHash: _p, salt: _s, ...u }: UserRec) => u // eslint-disable-line @typescript-eslint/no-unused-vars
const newSession = (user: UserRec) => {
  const token = `tok_${user.id}_${fnv(`${Date.now()}${db.seq++}`)}`
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  db.sessions[token] = { userId: user.id, expiresAt }
  save()
  return { token, session: { user: publicUser(user), expiresAt } }
}
const passwordProblem = (p: string) => (p.length < 8 ? 'Use ao menos 8 caracteres.' : !/\d/.test(p) || !/[a-zA-Z]/.test(p) ? 'Use letras e números.' : '')

/* ---------- catálogo ---------- */
function queryNfts(q: NftQuery) {
  const term = q.q?.toLowerCase()
  const base = db.nfts.filter((n, i) => {
    if (term && !`${n.name} ${n.tokenId} ${n.collection}`.toLowerCase().includes(term)) return false
    if (q.minPrice && new Decimal(n.price).lt(q.minPrice)) return false
    if (q.maxPrice && new Decimal(n.price).gt(q.maxPrice)) return false
    if (q.tab === 'new' && !isNewTab(n, i)) return false
    return true
  })
  const count = <K extends string>(items: Nft[], key: (n: Nft) => K) => items.reduce<Record<string, number>>((a, n) => ((a[key(n)] = (a[key(n)] ?? 0) + 1), a), {})
  const facets = {
    categories: count(base.filter((n) => !q.network || n.network === q.network), (n) => n.category),
    networks: count(base.filter((n) => !q.category || n.category === q.category), (n) => n.network),
  }
  const items = base.filter((n) => (!q.category || n.category === q.category) && (!q.network || n.network === q.network))
  const sorters: Record<NftQuery['sort'], (a: Nft, b: Nft) => number> = {
    recent: (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
    'price-asc': (a, b) => new Decimal(a.price).cmp(b.price) || a.id.localeCompare(b.id),
    'price-desc': (a, b) => new Decimal(b.price).cmp(a.price) || a.id.localeCompare(b.id),
    name: (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  }
  const sorted = [...items].sort(q.tab === 'trending' ? (a, b) => trendScore(b) - trendScore(a) || a.id.localeCompare(b.id) : sorters[q.sort])
  const start = (q.page - 1) * q.pageSize
  return { items: sorted.slice(start, start + q.pageSize), total: sorted.length, page: q.page, pageSize: q.pageSize, facets }
}

/* ---------- carrinho ---------- */
const cartOf = (uid: string) => ({ items: (db.carts[uid] ??= []), version: db.cartVersion[uid] ?? 1 })
function setQty(uid: string, nftId: string, editionId: string, qty: number, mode: 'add' | 'set'): Response | null {
  const nft = findNft(nftId)
  if (!nft) return err(404, 'NOT_FOUND', 'NFT não encontrado.')
  const ed = nft.editions.find((e) => e.id === editionId)
  if (!ed) return err(404, 'NOT_FOUND', 'Edição não encontrada.')
  if (!Number.isInteger(qty) || qty < 1) return invalid({ quantity: 'Informe uma quantidade inteira maior que zero.' })
  const cart = (db.carts[uid] ??= [])
  const cur = cart.find((c) => c.nftId === nftId && c.editionId === editionId)
  const next = mode === 'add' ? (cur?.quantity ?? 0) + qty : qty
  if (next > ed.available) return err(409, 'AVAILABILITY_CONFLICT', ed.available ? `Só restam ${ed.available} unidades desta edição.` : 'Edição esgotada.', { fields: { quantity: String(ed.available) } })
  if (cur) cur.quantity = next; else cart.push({ nftId, editionId, quantity: next })
  bumpCart(uid); save()
  return null
}

/* ---------- pedidos ---------- */
function settle(o: Order) {
  if (o.status !== 'pending') return
  const rejected = getScenario().checkout === 'rejected'
  setOrderStatus(o, rejected ? 'rejected' : 'confirmed', rejected ? 'Pagamento recusado pela carteira.' : undefined)
}
const scheduleSettle = (o: Order) => schedule(() => settle(o), getSettleMs())
const viewOrder = (o: Order) => { if (o.status === 'pending' && Date.now() - Date.parse(o.createdAt) > getSettleMs()) settle(o); return o }

/* ---------- validação de carteira ---------- */
const ENS = /^[a-z0-9][a-z0-9.-]{1,}$/
function walletInput(b: Record<string, unknown>) {
  const f: Record<string, string> = {}
  const v = {
    displayName: str(b.displayName), nickname: str(b.nickname), profileName: str(b.profileName), address: str(b.address),
    network: str(b.network) as Network, provider: str(b.provider) as Wallet['provider'], referralCode: str(b.referralCode).toUpperCase(),
    email: str(b.email).toLowerCase(), ens: str(b.ens).toLowerCase(), secondaryRef: str(b.secondaryRef) || undefined,
  }
  if (!v.displayName) f.displayName = 'Informe o nome de exibição.'
  if (!v.nickname) f.nickname = 'Informe o apelido da carteira.'
  if (!NETWORKS.includes(v.network)) f.network = 'Selecione uma rede.'
  if (!v.profileName) f.profileName = 'Informe o nome do perfil.'
  if (!ADDRESS.test(v.address)) f.address = 'Endereço 0x inválido (40 caracteres hexadecimais).'
  if (!PROVIDERS.includes(v.provider)) f.provider = 'Selecione uma carteira.'
  if (!/^[A-Z0-9-]{4,16}$/.test(v.referralCode)) f.referralCode = 'Use 4 a 16 letras, números ou hífen.'
  if (!EMAIL.test(v.email)) f.email = 'Informe um e-mail válido.'
  if (!ENS.test(v.ens)) f.ens = 'Informe o nome ENS (ex.: seunome).'
  return Object.keys(f).length ? { f } : { v }
}

export const handlers = [
  http.get('/api/health', () => HttpResponse.json({ ok: true })),

  /* sessão e conta */
  http.post('/api/auth/signup', route(false, async ({ body }) => {
    const username = str(body.username).toLowerCase(), email = str(body.email).toLowerCase(), pwd = str(body.password)
    const f: Record<string, string> = {}
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) f.username = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!EMAIL.test(email)) f.email = 'Informe um e-mail válido.'
    const pp = passwordProblem(pwd); if (pp) f.password = pp
    if (pwd !== str(body.confirm)) f.confirm = 'As senhas não coincidem.'
    if (Object.keys(f).length) return invalid(f)
    const dup: Record<string, string> = {}
    if (db.users.some((u) => u.email === email)) dup.email = 'Este e-mail já está cadastrado.'
    if (db.users.some((u) => u.username === username)) dup.username = 'Este nome de usuário já existe.'
    if (Object.keys(dup).length) return err(409, 'CONFLICT', 'Já existe uma conta com esses dados.', { fields: dup })
    const salt = `salt-${fnv(email)}`
    const user: UserRec = { id: `u${db.users.length + 1}`, username, displayName: username, email, salt, passwordHash: await hashPassword(pwd, salt) }
    db.users.push(user); db.carts[user.id] = []; db.favorites[user.id] = []; db.wallets[user.id] = []; db.cartVersion[user.id] = 1
    return HttpResponse.json(newSession(user), { status: 201 })
  })),
  http.post('/api/auth/login', route(false, async ({ body }) => {
    const email = str(body.email).toLowerCase(), pwd = str(body.password)
    const f: Record<string, string> = {}
    if (!EMAIL.test(email)) f.email = 'Informe um e-mail válido.'
    if (!pwd) f.password = 'Informe a senha.'
    if (Object.keys(f).length) return invalid(f)
    const user = db.users.find((u) => u.email === email)
    if (!user || (await hashPassword(pwd, user.salt)) !== user.passwordHash) return err(401, 'UNAUTHENTICATED', 'E-mail ou senha incorretos.')
    return HttpResponse.json(newSession(user))
  })),
  http.get('/api/auth/session', route(true, ({ user }) => HttpResponse.json({ user: publicUser(user!), expiresAt: new Date(Date.now() + SESSION_MS).toISOString() }))),
  http.post('/api/auth/logout', route(false, ({ request }) => {
    const t = request.headers.get('Authorization')?.replace(/^Bearer /, '')
    if (t) { delete db.sessions[t]; save() }
    return new HttpResponse(null, { status: 204 })
  })),

  /* NFTs */
  http.get('/api/nfts', route(false, ({ url }) => {
    const g = (k: string) => url.searchParams.get(k) || undefined
    const page = Math.max(1, parseInt(g('page') ?? '1', 10) || 1)
    const pageSize = Math.min(48, Math.max(1, parseInt(g('pageSize') ?? '9', 10) || 9))
    const sort = (['recent', 'price-asc', 'price-desc', 'name'] as const).find((s) => s === g('sort')) ?? 'recent'
    const tab = (['all', 'new', 'trending'] as const).find((s) => s === g('tab')) ?? 'all'
    const network = NETWORKS.find((n) => n === g('network'))
    if (getScenario().emptyCatalog) return HttpResponse.json({ items: [], total: 0, page, pageSize, facets: { categories: {}, networks: {} } })
    return HttpResponse.json(queryNfts({ q: g('q'), category: g('category'), network, minPrice: g('minPrice'), maxPrice: g('maxPrice'), sort, tab, page, pageSize }))
  })),
  http.get('/api/nfts/:id', route(false, ({ params }) => {
    const n = findNft(params.id)
    return n ? HttpResponse.json(n) : err(404, 'NOT_FOUND', 'NFT não encontrado.')
  })),

  /* favoritos */
  http.get('/api/favorites', route(true, ({ user }) => HttpResponse.json({ nftIds: db.favorites[user!.id] ?? [] }))),
  http.put('/api/favorites/:nftId', route(true, ({ user, params }) => {
    if (getScenario().failFavorites) return err(500, 'TRANSIENT', 'Não foi possível salvar o favorito.')
    if (!findNft(params.nftId)) return err(404, 'NOT_FOUND', 'NFT não encontrado.')
    const list = (db.favorites[user!.id] ??= [])
    if (!list.includes(params.nftId)) list.push(params.nftId)
    save(); return HttpResponse.json({ nftIds: list })
  })),
  http.delete('/api/favorites/:nftId', route(true, ({ user, params }) => {
    if (getScenario().failFavorites) return err(500, 'TRANSIENT', 'Não foi possível remover o favorito.')
    db.favorites[user!.id] = (db.favorites[user!.id] ?? []).filter((i) => i !== params.nftId)
    save(); return HttpResponse.json({ nftIds: db.favorites[user!.id] })
  })),

  /* carrinho */
  http.get('/api/cart', route(true, ({ user }) => HttpResponse.json(cartOf(user!.id)))),
  http.post('/api/cart/items', route(true, ({ user, body }) => setQty(user!.id, str(body.nftId), str(body.editionId), Number(body.quantity), 'add') ?? HttpResponse.json(cartOf(user!.id), { status: 201 }))),
  http.patch('/api/cart/items/:nftId/:editionId', route(true, ({ user, params, body }) => setQty(user!.id, params.nftId, params.editionId, Number(body.quantity), 'set') ?? HttpResponse.json(cartOf(user!.id)))),
  http.delete('/api/cart/items/:nftId/:editionId', route(true, ({ user, params }) => {
    db.carts[user!.id] = (db.carts[user!.id] ?? []).filter((c) => !(c.nftId === params.nftId && c.editionId === params.editionId))
    bumpCart(user!.id); save(); return HttpResponse.json(cartOf(user!.id))
  })),
  /** Itens do visitante são enviados ao autenticar; a quantidade é limitada ao estoque. */
  http.post('/api/cart/merge', route(true, ({ user, body }) => {
    const items = Array.isArray(body.items) ? (body.items as CartItem[]) : []
    const skipped: string[] = []
    for (const it of items) {
      const ed = findNft(it.nftId)?.editions.find((e) => e.id === it.editionId)
      if (!ed || !Number.isInteger(it.quantity) || it.quantity < 1) { skipped.push(it.nftId); continue }
      const cart = (db.carts[user!.id] ??= [])
      const cur = cart.find((c) => c.nftId === it.nftId && c.editionId === it.editionId)
      const qty = Math.min((cur?.quantity ?? 0) + it.quantity, ed.available)
      if (qty < 1) { skipped.push(it.nftId); continue }
      if (cur) cur.quantity = qty; else cart.push({ nftId: it.nftId, editionId: it.editionId, quantity: qty })
    }
    bumpCart(user!.id); save()
    return HttpResponse.json({ ...cartOf(user!.id), skipped })
  })),

  /* cotação: o visitante envia `items`; autenticado usa o carrinho do servidor */
  http.post('/api/quote', route(false, ({ request, body }) => {
    const coupon = str(body.coupon) || undefined
    if (Array.isArray(body.items)) {
      const items = (body.items as CartItem[]).filter((i) => Number.isInteger(i.quantity) && i.quantity > 0 && findNft(i.nftId))
      return HttpResponse.json(computeQuote(items, coupon) satisfies Quote)
    }
    const a = authenticate(request)
    if ('res' in a) return a.res
    return HttpResponse.json(computeQuote(db.carts[a.user.id] ?? [], coupon) satisfies Quote)
  })),

  /* pedidos */
  http.post('/api/orders', route(true, ({ request, user, body }) => {
    const uid = user!.id
    const key = request.headers.get('Idempotency-Key')
    if (!key) return invalid({ 'Idempotency-Key': 'Cabeçalho obrigatório.' })
    const walletId = str(body.walletId), network = str(body.network) as Network, quoteId = str(body.quoteId), coupon = str(body.coupon).toUpperCase()
    const provider = str(body.provider) as Wallet['provider']
    const c = (body.collector ?? {}) as Record<string, unknown>
    const collector: Collector = { displayName: str(c.displayName), username: str(c.username), email: str(c.email).toLowerCase(), ens: str(c.ens).toLowerCase(), profileName: str(c.profileName), referralCode: str(c.referralCode).toUpperCase(), note: str(c.note) || undefined }
    const hash = fnv(JSON.stringify([walletId, network, provider, quoteId, coupon, collector]))
    const prev = db.idem[`${uid}:${key}`]
    if (prev) {
      if (prev.hash !== hash) return err(409, 'IDEMPOTENCY_CONFLICT', 'A chave de idempotência já foi usada com outro conteúdo.')
      return HttpResponse.json(viewOrder(db.orders.find((o) => o.id === prev.orderId)!))
    }
    const open = db.orders.find((o) => o.userId === uid && viewOrder(o).status === 'pending')
    if (open) return err(409, 'CONFLICT', 'Você já tem um pedido aguardando confirmação.', { orderId: open.id })
    const cart = db.carts[uid] ?? []
    if (!cart.length) return invalid({ cart: 'O carrinho está vazio.' })
    const f: Record<string, string> = {}
    if (!collector.displayName) f['collector.displayName'] = 'Informe o nome de exibição.'
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(collector.username)) f['collector.username'] = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!EMAIL.test(collector.email)) f['collector.email'] = 'Informe um e-mail válido.'
    if (!ENS.test(collector.ens)) f['collector.ens'] = 'Informe o nome ENS (ex.: seunome).'
    if (!collector.profileName) f['collector.profileName'] = 'Informe o nome do perfil.'
    if (!/^[A-Z0-9-]{4,16}$/.test(collector.referralCode)) f['collector.referralCode'] = 'Use 4 a 16 letras, números ou hífen.'
    if (!NETWORKS.includes(network)) f.network = 'Selecione uma rede.'
    if (!PROVIDERS.includes(provider)) f.provider = 'Selecione uma carteira.'
    const wallet = (db.wallets[uid] ?? []).find((w) => w.id === walletId)
    if (!wallet) f.walletId = 'Selecione uma das suas carteiras.'
    if (Object.keys(f).length) return invalid(f)
    const sc = getScenario().checkout
    if (sc === 'price-changed' && once('price-changed')) patchNft(cart[0].nftId, { price: addEth(findNft(cart[0].nftId)!.price, '0.10') })
    if (sc === 'sold-out' && once('sold-out')) patchNft(cart[0].nftId, { editions: { [cart[0].editionId]: 0 } })
    const quote = computeQuote(cart, coupon || undefined)
    if (availabilityConflict(uid)) return err(409, 'AVAILABILITY_CONFLICT', 'Uma edição do carrinho esgotou.', { quote })
    if (quote.quoteId !== quoteId) return err(409, 'PRICE_CHANGED', 'Preço, cupom ou taxa mudaram. Revise e confirme novamente.', { quote })
    db.seq += 1
    const order: Order = {
      id: `ord_${String(db.seq).padStart(5, '0')}_${fnv(key)}`, userId: uid, status: 'pending', version: 1, createdAt: new Date().toISOString(), walletId, network, provider, collector,
      snapshot: { ...quote, items: quote.lines.map((l) => { const n = findNft(l.nftId)!; return { name: n.name, tokenId: n.tokenId, image: n.image } }) },
    }
    db.orders.push(order); db.idem[`${uid}:${key}`] = { hash, orderId: order.id }; save()
    scheduleSettle(order)
    if (sc === 'timeout' && once('timeout')) return delay('infinite').then(() => HttpResponse.json(order))
    return HttpResponse.json(order, { status: 201 })
  })),
  http.get('/api/orders', route(true, ({ user, url }) => {
    const status = url.searchParams.get('status')
    return HttpResponse.json({ items: db.orders.filter((o) => o.userId === user!.id && (!status || viewOrder(o).status === status)).reverse().map(viewOrder) })
  })),
  http.get('/api/orders/:id', route(true, ({ user, params }) => {
    const o = db.orders.find((x) => x.id === params.id && x.userId === user!.id)
    return o ? HttpResponse.json(viewOrder(o)) : err(404, 'NOT_FOUND', 'Pedido não encontrado.')
  })),

  /* perfil */
  http.get('/api/profile', route(true, ({ user }) => HttpResponse.json(publicUser(user!)))),
  http.patch('/api/profile', route(true, ({ user, body }) => {
    const displayName = str(body.displayName), username = str(body.username).toLowerCase(), email = str(body.email).toLowerCase()
    const f: Record<string, string> = {}
    if (!displayName) f.displayName = 'Informe o nome de exibição.'
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) f.username = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!EMAIL.test(email)) f.email = 'Informe um e-mail válido.'
    if (!ENS.test(str(body.ens).toLowerCase())) f.ens = 'Informe o nome ENS (ex.: seunome).'
    if (str(body.walletNickname).length < 2) f.walletNickname = 'Informe o apelido da carteira.'
    if (Object.keys(f).length) return invalid(f)
    const dup: Record<string, string> = {}
    if (db.users.some((u) => u.id !== user!.id && u.email === email)) dup.email = 'Este e-mail já está em uso.'
    if (db.users.some((u) => u.id !== user!.id && u.username === username)) dup.username = 'Este nome de usuário já existe.'
    if (Object.keys(dup).length) return err(409, 'CONFLICT', 'Dados já em uso por outra conta.', { fields: dup })
    Object.assign(user!, { displayName, username, email, ens: str(body.ens).toLowerCase(), walletNickname: str(body.walletNickname) }); save()
    return HttpResponse.json(publicUser(user!))
  })),
  http.post('/api/profile/avatar', route(true, ({ user, body }) => {
    const url = str(body.dataUrl)
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(url)) return invalid({ avatar: 'Envie uma imagem PNG, JPG ou WebP.' })
    if (url.length > 600_000) return invalid({ avatar: 'A imagem excede 400 KB.' })
    user!.avatarUrl = url; save(); return HttpResponse.json(publicUser(user!))
  })),
  http.delete('/api/profile/avatar', route(true, ({ user }) => { delete user!.avatarUrl; save(); return HttpResponse.json(publicUser(user!)) })),
  http.put('/api/profile/password', route(true, async ({ user, body }) => {
    const f: Record<string, string> = {}
    if ((await hashPassword(str(body.current), user!.salt)) !== user!.passwordHash) f.current = 'Senha atual incorreta.'
    const pp = passwordProblem(str(body.next)); if (pp) f.next = pp
    if (str(body.next) !== str(body.confirm)) f.confirm = 'As senhas não coincidem.'
    if (Object.keys(f).length) return invalid(f)
    user!.passwordHash = await hashPassword(str(body.next), user!.salt); save()
    return new HttpResponse(null, { status: 204 })
  })),

  /* carteiras */
  http.get('/api/wallets', route(true, ({ user }) => HttpResponse.json({ items: db.wallets[user!.id] ?? [] }))),
  http.post('/api/wallets', route(true, ({ user, body }) => {
    const r = walletInput(body); if ('f' in r) return invalid(r.f!)
    const kind = str(body.kind) === 'secondary' ? 'secondary' : 'primary'
    const list = (db.wallets[user!.id] ??= [])
    if (list.some((w) => w.kind === kind)) return err(409, 'CONFLICT', `Você já tem uma carteira ${kind === 'primary' ? 'principal' : 'secundária'}.`, { fields: { kind: 'Edite a carteira existente.' } })
    if (list.some((w) => w.address.toLowerCase() === r.v!.address.toLowerCase())) return err(409, 'CONFLICT', 'Este endereço já foi cadastrado.', { fields: { address: 'Endereço já cadastrado.' } })
    const w: Wallet = { id: `w-${fnv(r.v!.address)}`, kind, ...r.v! }
    list.push(w); save(); return HttpResponse.json(w, { status: 201 })
  })),
  http.put('/api/wallets/:id', route(true, ({ user, params, body }) => {
    const w = (db.wallets[user!.id] ?? []).find((x) => x.id === params.id)
    if (!w) return err(404, 'NOT_FOUND', 'Carteira não encontrada.')
    const r = walletInput(body); if ('f' in r) return invalid(r.f!)
    Object.assign(w, r.v); save(); return HttpResponse.json(w)
  })),
  http.post('/api/wallets/connect', route(true, ({ body }) => {
    if (getScenario().walletRefused) return err(409, 'CONFLICT', 'A carteira recusou a conexão.')
    return HttpResponse.json({ connected: true, provider: str(body.provider) })
  })),
  http.post('/api/wallets/disconnect', route(true, () => new HttpResponse(null, { status: 204 }))),
]
