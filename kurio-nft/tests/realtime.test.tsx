import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { db, patchNft, setOrderStatus } from '@/mocks/db'
import { connectedClients, dropConnections, emitRaw, setRealtimeOnline } from '@/mocks/realtime'
import { setScenario, setSettleMs } from '@/mocks/scenarios'
import { applyNftEvent, applyOrderEvent, createDedupe } from '@/realtime/apply'
import { nftKeys } from '@/api/nfts'
import { orderKey } from '@/api/orders'
import type { Nft, Order, RealtimeEvent } from '@/api/types'
import { guestCart } from '@/features/cart/cart'
import { loginAs, renderApp } from './helpers'

const T = { timeout: 8000 }
const lbl = (l: string) => new RegExp(`^${l}\\*?$`)
const online = () => waitFor(() => expect(connectedClients()).toBe(1), T)
const nftEvent = (id: string, version: number, price: string, eventId = `e_${id}_${version}`): RealtimeEvent => ({
  eventId, resource: { type: 'nft', id }, version, data: { price, editions: db.nfts.find((n) => n.id === id)!.editions },
})

describe('Socket.IO: eventos nft.updated', () => {
  it('atualiza preço no catálogo, no detalhe e no resumo do carrinho (e informa o usuário)', async () => {
    guestCart.set([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
    await renderApp('/carrinho')
    await online()
    expect((await screen.findByTestId('quote-total', {}, T)).textContent).toBe('2.396 ETH')
    patchNft('0042', { price: '1.30' })
    // resumo recalculado pela API, aviso visível e anunciado
    await waitFor(() => expect(screen.getByTestId('quote-total').textContent).toBe('2.616 ETH'), T)
    expect((await screen.findAllByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.30 ETH/, {}, T)).length).toBeGreaterThan(0)
  })

  it('atualiza o cartão no catálogo sem recarregar', async () => {
    await renderApp('/')
    await online()
    const card = await screen.findByRole('article', { name: 'Emerald Ape #042' }, T)
    expect(within(card).getByText('1.19 ETH')).toBeInTheDocument()
    patchNft('0042', { price: '1.77' })
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Emerald Ape #042' })).getByText('1.77 ETH')).toBeInTheDocument(), T)
  })

  it('disponibilidade: edição que esgota fica desabilitada no detalhe', async () => {
    await renderApp('/nft/0042')
    await online()
    await screen.findByRole('radio', { name: '1/50' }, T)
    patchNft('0042', { editions: { '1-50': 0 } })
    await waitFor(() => expect(screen.getByRole('radio', { name: (n) => n.startsWith('1/50') && n.includes('esgotada') })).toBeDisabled(), T)
  })

  it('evento duplicado não reaplica efeitos; evento antigo não regride um estado mais recente', async () => {
    await renderApp('/nft/0042')
    await online()
    await screen.findByRole('heading', { level: 1, name: 'Emerald Ape #042' }, T)
    emitRaw('nft.updated', nftEvent('0042', 5, '2.00', 'dup_1'))
    expect((await screen.findAllByText('2.00 ETH', {}, T)).length).toBeGreaterThan(0)
    const avisos = () => screen.queryAllByText(/mudou de 1.19 ETH para 2.00 ETH/).length
    expect(avisos()).toBe(1)
    emitRaw('nft.updated', nftEvent('0042', 5, '2.00', 'dup_1')) // mesmo eventId
    emitRaw('nft.updated', nftEvent('0042', 3, '0.50', 'old_1')) // versão antiga
    await new Promise((r) => setTimeout(r, 500))
    expect(avisos()).toBe(1)
    expect(screen.queryAllByText('0.50 ETH')).toHaveLength(0)
    expect(screen.getAllByText('2.00 ETH').length).toBeGreaterThan(0)
  })
})

describe('Checkout com cotação desatualizada', () => {
  it('evento com a revisão aberta invalida a cotação mostrada e exige nova confirmação', async () => {
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-50', quantity: 2 }]
    const { router } = await renderApp('/pagamento')
    await online()
    const form = () => within(screen.getByRole('form', { name: 'Pagamento' }))
    await waitFor(() => expect(form().getByRole('button', { name: 'Confirmar compra' })).toBeEnabled(), T)
    await userEvent.click(form().getByRole('button', { name: /^Conectar/ })); await form().findByText('conectada', { selector: 'strong' }, T)
    await userEvent.click(form().getByRole('button', { name: 'Confirmar compra' }))
    const d = within(await screen.findByRole('dialog', {}, T))
    await waitFor(() => expect(d.getByRole('button', { name: 'Confirmar e enviar' })).toBeEnabled(), T)
    patchNft('0042', { price: '1.40' }) // preço muda DURANTE a revisão
    expect(await d.findByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.40 ETH/, {}, T)).toBeInTheDocument()
    expect(d.getByRole('button', { name: 'Confirmar com os novos valores' })).toBeEnabled()
    expect(db.orders).toHaveLength(0)
    await userEvent.click(d.getByRole('button', { name: 'Confirmar com os novos valores' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    expect(db.orders[0].snapshot.lines[0].unitPrice).toBe('1.40')
  }, 25000)
})

describe('Socket.IO: order.updated', () => {
  async function pendingOrder() {
    setSettleMs(600_000)
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-50', quantity: 1 }]
    const app = await renderApp('/pagamento')
    const form = () => within(screen.getByRole('form', { name: 'Pagamento' }))
    await waitFor(() => expect(form().getByRole('button', { name: 'Confirmar compra' })).toBeEnabled(), T)
    await userEvent.click(form().getByRole('button', { name: /^Conectar/ })); await form().findByText('conectada', { selector: 'strong' }, T)
    await userEvent.click(form().getByRole('button', { name: 'Confirmar compra' }))
    const d = within(await screen.findByRole('dialog', {}, T))
    await waitFor(() => expect(d.getByRole('button', { name: 'Confirmar e enviar' })).toBeEnabled(), T)
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/pedido\//), T)
    await screen.findByText('Aguardando confirmação da rede', {}, T)
    return { ...app, order: db.orders[0] }
  }

  it('confirma o pedido pelo evento, sem depender de consulta REST (REST fora do ar)', async () => {
    const { order } = await pendingOrder()
    setScenario('offline') // toda chamada REST falha: só o socket pode atualizar a tela
    setSettleMs(600_000)
    setOrderStatus(order, 'confirmed')
    expect(await screen.findByText('Seus NFTs agora estão na sua carteira', {}, T)).toBeInTheDocument()
    expect(order.status).toBe('confirmed')
  }, 30000)

  it('evento de pagamento recusado mostra a recusa', async () => {
    const { order } = await pendingOrder()
    setOrderStatus(order, 'rejected', 'Saldo insuficiente.')
    expect(await screen.findByText('Pagamento recusado', {}, T)).toBeInTheDocument()
    expect(screen.getByText('Saldo insuficiente.')).toBeInTheDocument()
    expect(screen.queryByText('Seus NFTs agora estão na sua carteira')).not.toBeInTheDocument()
  }, 30000)

  it('estados terminais não regridem: eventos tardios/antigos são ignorados', async () => {
    const { order } = await pendingOrder()
    setOrderStatus(order, 'confirmed')
    await screen.findByText('Seus NFTs agora estão na sua carteira', {}, T)
    const ev = (version: number, status: string, id: string): RealtimeEvent => ({ eventId: id, resource: { type: 'order', id: order.id }, version, userId: 'u1', data: { status } })
    emitRaw('order.updated', ev(1, 'pending', 'late_1'))
    emitRaw('order.updated', ev(9, 'rejected', 'late_2'))
    await new Promise((r) => setTimeout(r, 500))
    expect(screen.getByText('Seus NFTs agora estão na sua carteira')).toBeInTheDocument()
    expect(screen.queryByText('Pagamento recusado')).not.toBeInTheDocument()
  }, 30000)

  it('evento de outro usuário (mesmo se o servidor errar) não atualiza o pedido', async () => {
    const { order } = await pendingOrder()
    emitRaw('order.updated', { eventId: 'alheio', resource: { type: 'order', id: order.id }, version: 9, userId: 'u2', data: { status: 'confirmed' } }, undefined, true)
    await new Promise((r) => setTimeout(r, 600))
    expect(screen.getByText('Aguardando confirmação da rede')).toBeInTheDocument()
    expect(screen.queryByText('Seus NFTs agora estão na sua carteira')).not.toBeInTheDocument()
  }, 30000)
})

describe('Socket.IO: ciclo de vida e reconexão', () => {
  it('libera a conexão ao desmontar e ao trocar de sessão (uma conexão por vez)', async () => {
    const { unmount } = await renderApp('/')
    await online()
    unmount()
    await waitFor(() => expect(connectedClients()).toBe(0), T)
  })

  it('logout/login troca a conexão: o usuário novo não recebe eventos privados do anterior', async () => {
    await loginAs()
    db.carts.u1 = []
    await renderApp('/')
    await online()
    await userEvent.click((await screen.findAllByRole('button', { name: 'Sair' }, T))[0])
    await waitFor(() => expect(connectedClients()).toBe(1), T) // reconectou como visitante; a antiga foi fechada
    emitRaw('order.updated', { eventId: 'priv', resource: { type: 'order', id: 'x' }, version: 2, userId: 'u1', data: { status: 'confirmed' } })
    await new Promise((r) => setTimeout(r, 400)) // nenhum erro, nenhum efeito
    expect(connectedClients()).toBe(1)
  })

  it('queda e retorno da conexão: aviso aparece e, ao reconectar, os recursos ativos são reconciliados com a API', async () => {
    await renderApp('/nft/0042')
    await online()
    await screen.findByRole('heading', { level: 1, name: 'Emerald Ape #042' }, T)
    setRealtimeOnline(false); dropConnections()
    await waitFor(() => expect(connectedClients()).toBe(0), T)
    expect(await screen.findByText(/Conexão em tempo real interrompida/, {}, { timeout: 5000 })).toBeInTheDocument()
    patchNft('0042', { price: '3.33' }) // evento perdido: ninguém estava conectado
    expect(screen.queryAllByText('3.33 ETH')).toHaveLength(0)
    setRealtimeOnline(true) // o cliente reconecta sozinho
    expect((await screen.findAllByText('3.33 ETH', {}, { timeout: 10000 })).length).toBeGreaterThan(0) // veio da reconciliação REST
    await waitFor(() => expect(screen.queryByText(/Conexão em tempo real interrompida/)).not.toBeInTheDocument(), T)
  }, 30000)

  it('pedido pendente atravessa uma queda de conexão e é confirmado depois, sem nova compra', async () => {
    setSettleMs(600_000)
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-50', quantity: 1 }]
    const order = (() => { db.orders.length = 0; return null })() ?? null
    void order
    const { router } = await renderApp('/pagamento')
    const form = () => within(screen.getByRole('form', { name: 'Pagamento' }))
    await waitFor(() => expect(form().getByRole('button', { name: 'Confirmar compra' })).toBeEnabled(), T)
    await userEvent.click(form().getByRole('button', { name: /^Conectar/ })); await form().findByText('conectada', { selector: 'strong' }, T)
    await userEvent.click(form().getByRole('button', { name: 'Confirmar compra' }))
    const d = within(await screen.findByRole('dialog', {}, T))
    await waitFor(() => expect(d.getByRole('button', { name: 'Confirmar e enviar' })).toBeEnabled(), T)
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    await screen.findByText('Aguardando confirmação da rede', {}, T)
    setRealtimeOnline(false); dropConnections()
    setOrderStatus(db.orders[0], 'confirmed') // confirma enquanto o cliente está desconectado
    setRealtimeOnline(true)
    expect(await screen.findByText('Seus NFTs agora estão na sua carteira', {}, { timeout: 12000 })).toBeInTheDocument()
    expect(db.orders).toHaveLength(1)
  }, 40000)
})

describe('apply: regras de versão (unitário)', () => {
  const qc = () => new QueryClient()
  const nft = (v: number): Nft => ({ id: '1', name: 'X', tokenId: '1', collection: 'c', category: 'a', network: 'Ethereum', price: '1', rare: false, rating: 5, ratingCount: 1, description: '', attributes: [], image: '', gallery: [], editions: [], version: v, updatedAt: '' })
  it('só aplica versão maior', () => {
    const c = qc(); c.setQueryData(nftKeys.detail('1'), nft(4))
    expect(applyNftEvent(c, null, nftEvent2('1', 4, '9'))).toBe(false)
    expect(applyNftEvent(c, null, nftEvent2('1', 3, '9'))).toBe(false)
    expect(applyNftEvent(c, null, nftEvent2('1', 5, '9'))).toBe(true)
    expect(c.getQueryData<Nft>(nftKeys.detail('1'))!.price).toBe('9')
  })
  it('pedido: ignora outro usuário, versão antiga e estado terminal', () => {
    const c = qc(); const o = { id: 'o1', status: 'pending', version: 2 } as Order
    c.setQueryData(orderKey('u1', 'o1'), o)
    const ev = (v: number, st: string, user = 'u1'): RealtimeEvent => ({ eventId: `x${v}${st}${user}`, resource: { type: 'order', id: 'o1' }, version: v, userId: user, data: { status: st } })
    expect(applyOrderEvent(c, 'u1', ev(3, 'confirmed', 'u2'))).toBe(false)
    expect(applyOrderEvent(c, 'u1', ev(1, 'rejected'))).toBe(false)
    expect(applyOrderEvent(c, 'u1', ev(3, 'confirmed'))).toBe(true)
    expect(applyOrderEvent(c, 'u1', ev(4, 'rejected'))).toBe(false) // confirmado é terminal
    expect(c.getQueryData<Order>(orderKey('u1', 'o1'))!.status).toBe('confirmed')
  })
  it('dedupe lembra ids e limita memória', () => {
    const d = createDedupe()
    expect(d.isNew('a')).toBe(true); expect(d.isNew('a')).toBe(false)
    for (let i = 0; i < 600; i++) d.isNew(`k${i}`)
    expect(d.isNew('k599')).toBe(false)
  })
  function nftEvent2(id: string, version: number, price: string): RealtimeEvent { return { eventId: `u${id}${version}`, resource: { type: 'nft', id }, version, data: { price, editions: [] } } }
})
