// Teste de fumaça da camada MSW em Node. Uso: npx tsx scripts/smoke-mocks.ts
;(globalThis as any).location = new URL('http://localhost/')
const { setupServer } = await import('msw/node')
const { handlers } = await import('../src/mocks/handlers')
const { initDb, resetDb } = await import('../src/mocks/db')
const { setScenario } = await import('../src/mocks/scenarios')

await initDb()
const server = setupServer(...handlers)
server.listen({ onUnhandledRequest: 'error' })

let ok = 0, bad = 0
const check = (name: string, cond: boolean, extra?: unknown) => { cond ? ok++ : bad++; console.log(cond ? '  ✓' : '  ✗', name, cond ? '' : JSON.stringify(extra)) }
let token = ''
const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(`http://localhost/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, json: text ? JSON.parse(text) : null }
}

console.log('catálogo')
let r = await call('GET', '/nfts')
check('lista 9 itens, total 120', r.json.items.length === 9 && r.json.total === 120, r.json.total)
r = await call('GET', '/nfts?category=Música&network=Polygon&sort=price-asc&page=1')
check('filtros combinados + ordenação', r.json.items.every((n: any) => n.category === 'Música' && n.network === 'Polygon'), r.json.total)
r = await call('GET', '/nfts?q=emerald')
check('busca por nome', r.json.items[0]?.name.startsWith('Emerald Ape'))
r = await call('GET', '/nfts/9999'); check('NFT inexistente = 404', r.status === 404)

console.log('conta')
r = await call('POST', '/auth/signup', { username: 'lucas', email: 'lucas@kurio.dev', password: 'Senha@123', confirm: 'Senha@123' })
check('cadastro duplicado = 409 com campo', r.status === 409 && !!r.json.fields.email, r)
r = await call('POST', '/auth/signup', { username: 'x', email: 'a', password: '1', confirm: '2' })
check('cadastro inválido = 422 com campos', r.status === 422 && Object.keys(r.json.fields).length === 4, r.json)
r = await call('POST', '/auth/login', { email: 'lucas@kurio.dev', password: 'errada123' }); check('login inválido = 401', r.status === 401)
r = await call('GET', '/cart'); check('carrinho sem token = 401', r.status === 401)
r = await call('POST', '/auth/login', { email: 'lucas@kurio.dev', password: 'Senha@123' })
check('login ok', r.status === 200 && !!r.json.token); token = r.json.token

console.log('carrinho e cotação')
r = await call('POST', '/cart/items', { nftId: '0042', editionId: '1-50', quantity: 2 }); check('adiciona item', r.status === 201, r)
r = await call('POST', '/cart/items', { nftId: '0042', editionId: '1-50', quantity: 500 }); check('excede estoque = 409', r.status === 409, r)
r = await call('POST', '/cart/items', { nftId: '0042', editionId: '1-50', quantity: 1.5 }); check('quantidade fracionária = 422', r.status === 422)
r = await call('POST', '/quote', {})
const q = r.json
check('subtotal 2.38 + taxa 0.016 = 2.396', q.subtotal === '2.38' && q.total === '2.396', q)
r = await call('POST', '/quote', { coupon: 'LANCAMENTO10' }); check('cupom 10%: desconto 0.238', r.json.discount === '0.238' && r.json.total === '2.158', r.json)
r = await call('POST', '/quote', { coupon: 'EXPIRADO20' }); check('cupom expirado', r.json.coupon.reason === 'expired')
r = await call('POST', '/quote', { coupon: 'XYZ' }); check('cupom inválido', r.json.coupon.reason === 'invalid')

console.log('pedido idempotente')
const collector = { displayName: 'Lucas', username: 'lucas', email: 'lucas@kurio.dev', ens: 'lucas', profileName: 'Lucas C', referralCode: 'KURIO-LUCAS' }
const orderBody = { walletId: 'w-main', network: 'Ethereum', provider: 'MetaMask', collector, quoteId: q.quoteId }
r = await call('POST', '/orders', orderBody); check('sem Idempotency-Key = 422', r.status === 422)
r = await call('POST', '/orders', { ...orderBody, quoteId: 'q_velho' }, { 'Idempotency-Key': 'k0' }); check('cotação desatualizada = 409 PRICE_CHANGED com nova cotação', r.status === 409 && r.json.code === 'PRICE_CHANGED' && !!r.json.quote, r.json)
r = await call('POST', '/orders', orderBody, { 'Idempotency-Key': 'k1' }); check('cria pedido pendente', r.status === 201 && r.json.status === 'pending', r)
const id = r.json.id
r = await call('POST', '/orders', orderBody, { 'Idempotency-Key': 'k1' }); check('mesma chave = mesmo pedido', r.json.id === id, r.json)
r = await call('POST', '/orders', { ...orderBody, walletId: 'w-reserve' }, { 'Idempotency-Key': 'k1' }); check('mesma chave, conteúdo diferente = 409', r.json.code === 'IDEMPOTENCY_CONFLICT', r.json)
await new Promise((res) => setTimeout(res, 2700))
r = await call('GET', `/orders/${id}`); check('pedido confirmado com txHash', r.json.status === 'confirmed' && r.json.txHash?.startsWith('0x'), r.json)
r = await call('GET', '/cart'); check('item comprado removido do carrinho', r.json.items.length === 0, r.json)

console.log('cenários')
await resetDb(); setScenario('payment-rejected'); token = ''
token = (await call('POST', '/auth/login', { email: 'lucas@kurio.dev', password: 'Senha@123' })).json.token
await call('POST', '/cart/items', { nftId: '0042', editionId: '1-50', quantity: 1 })
const q2 = (await call('POST', '/quote', {})).json
r = await call('POST', '/orders', { walletId: 'w-main', network: 'Ethereum', provider: 'MetaMask', collector, quoteId: q2.quoteId }, { 'Idempotency-Key': 'r1' })
await new Promise((res) => setTimeout(res, 2700))
r = await call('GET', `/orders/${r.json.id}`); check('pagamento recusado (terminal)', r.json.status === 'rejected', r.json)
r = await call('GET', '/cart'); check('falha preserva itens', r.json.items.length === 1)
setScenario('price-changed')
await resetDb(); token = (await call('POST', '/auth/login', { email: 'lucas@kurio.dev', password: 'Senha@123' })).json.token
await call('POST', '/cart/items', { nftId: '0042', editionId: '1-50', quantity: 1 })
const q3 = (await call('POST', '/quote', {})).json
r = await call('POST', '/orders', { walletId: 'w-main', network: 'Ethereum', provider: 'MetaMask', collector, quoteId: q3.quoteId }, { 'Idempotency-Key': 'p1' })
check('preço muda na compra = 409 + cotação nova maior', r.status === 409 && r.json.quote.subtotal === '1.29', r.json)
setScenario('flaky'); r = await call('GET', '/nfts'); check('flaky: 1ª chamada 503', r.status === 503)
r = await call('GET', '/nfts'); r = await call('GET', '/nfts'); check('flaky: recupera na 3ª', r.status === 200)
setScenario('empty'); r = await call('GET', '/nfts'); check('cenário vazio', r.json.total === 0)
setScenario('default')
console.log(`\n${ok} ok, ${bad} falhas`)
server.close(); process.exit(bad ? 1 : 0)
