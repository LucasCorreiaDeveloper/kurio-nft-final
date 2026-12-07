import { LUCAS, expect, test, type App } from './fixtures'
import type { Page } from '@playwright/test'

const RECIBO = 'Seus NFTs agora estão na sua carteira'
const enviar = (d: import('@playwright/test').Locator) => d.getByRole('button', { name: /^Confirmar e enviar|Confirmar com os novos valores/ })

async function checkout(app: App, page: Page) {
  await app.login(LUCAS)
  await app.seedCart([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
  await page.goto('/pagamento'); await app.ready()
  await app.socketOnline()
}
/** cria um pedido pendente e fica na página dele */
async function pedidoPendente(app: App, page: Page) {
  await checkout(app, page)
  await app.setSettleMs(600_000)
  const d = await app.openReview(); await enviar(d).click()
  await expect(page.getByText('Aguardando confirmação da rede')).toBeVisible()
  return page.url().split('/').pop()!
}
const nftEvent = async (app: App, id: string, version: number, price: string, eventId: string) => {
  const nft = await app.api<{ editions: unknown[] }>('GET', `/nfts/${id}`)
  return { eventId, resource: { type: 'nft', id }, version, data: { price, editions: nft.json.editions } }
}

test.describe('Tempo real: nft.updated', () => {
  test('preço muda com o carrinho aberto: avisa e atualiza o resumo', async ({ app, page }) => {
    await app.seedGuestCart([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
    await app.open('/carrinho')
    await app.socketOnline()
    await expect(page.getByTestId('quote-total')).toHaveText('2.396 ETH')
    await app.patchNft('0042', { price: '1.30' })
    await expect(page.getByTestId('quote-total')).toHaveText('2.616 ETH')
    await expect(page.getByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.30 ETH/).first()).toBeVisible()
  })

  test('atualiza o cartão do catálogo e o detalhe sem recarregar', async ({ app, page }) => {
    await app.open('/')
    await app.socketOnline()
    const card = page.getByRole('article', { name: 'Emerald Ape #042' })
    await expect(card.getByTestId('nft-price')).toHaveText('1.19 ETH')
    await app.patchNft('0042', { price: '1.77' })
    await expect(card.getByTestId('nft-price')).toHaveText('1.77 ETH')
    await card.getByRole('link', { name: 'Emerald Ape #042', exact: true }).click()
    await app.patchNft('0042', { editions: { '1-50': 0 } })
    await expect(page.getByRole('radio', { name: /^1\/50 \(esgotada\)/ })).toBeDisabled()
  })

  test('duplicado e evento antigo não reaplicam nem regridem o estado', async ({ app, page }) => {
    await app.open('/nft/0042')
    await app.socketOnline()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await app.rt.emit('nft.updated', await nftEvent(app, '0042', 5, '2.00', 'dup_1'))
    await expect(page.getByText('2.00 ETH').locator('visible=true').first()).toBeVisible() // o preço visível muda conforme o layout
    const avisos = page.getByText(/mudou de 1.19 ETH para 2.00 ETH/)
    await expect(avisos).toHaveCount(1)
    await app.rt.emit('nft.updated', await nftEvent(app, '0042', 5, '2.00', 'dup_1')) // mesmo eventId
    await app.rt.emit('nft.updated', await nftEvent(app, '0042', 3, '0.50', 'old_1')) // versão antiga
    await page.waitForTimeout(600)
    await expect(avisos).toHaveCount(1)
    await expect(page.getByText('0.50 ETH')).toHaveCount(0)
    await expect(page.getByText('2.00 ETH').locator('visible=true').first()).toBeVisible()
  })

  test('uma única conexão por aba, mesmo após navegar e trocar de sessão', async ({ app, page }) => {
    await app.open('/')
    await app.socketOnline()
    await page.getByRole('link', { name: 'Emerald Ape #042' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    expect(await app.rt.clients()).toBe(1)
    await app.loginAs() // muda o token: a conexão é refeita
    await expect.poll(() => app.rt.clients()).toBe(1)
  })
})

test.describe('Tempo real: pagamento e pedido', () => {
  test('com a revisão aberta, o evento invalida a cotação e exige nova confirmação', async ({ app, page }) => {
    await checkout(app, page)
    const d = await app.openReview()
    await app.patchNft('0042', { price: '1.40' })
    await expect(d.getByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.40 ETH/)).toBeVisible()
    await expect(d.getByRole('button', { name: 'Confirmar com os novos valores' })).toBeEnabled()
    expect((await app.api<{ items: unknown[] }>('GET', '/orders')).json.items).toHaveLength(0)
    await d.getByRole('button', { name: 'Confirmar com os novos valores' }).click()
    await expect(page).toHaveURL(/\/pedido\/ord_/)
    const pedido = await app.api<{ items: { snapshot: { lines: { unitPrice: string }[] } }[] }>('GET', '/orders')
    expect(pedido.json.items[0].snapshot.lines[0].unitPrice).toBe('1.40')
  })

  test('confirma o pedido pelo evento, sem depender da API REST (REST fora do ar)', async ({ app, page }) => {
    const id = await pedidoPendente(app, page)
    await app.setScenario('offline') // toda chamada REST falha: só o socket atualiza a tela
    await app.settleOrder(id, 'confirmed')
    await expect(page.getByText(RECIBO)).toBeVisible()
  })

  test('recusa chega pelo evento e mostra a mensagem', async ({ app, page }) => {
    const id = await pedidoPendente(app, page)
    await app.settleOrder(id, 'rejected', 'Saldo insuficiente.')
    await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toBeVisible()
    await expect(page.getByText('Saldo insuficiente.')).toBeVisible()
    await expect(page.getByText(RECIBO)).toHaveCount(0)
  })

  test('estados terminais não regridem e evento de outro usuário é ignorado', async ({ app, page }) => {
    const id = await pedidoPendente(app, page)
    await app.rt.emit('order.updated', { eventId: 'alheio', resource: { type: 'order', id }, version: 9, userId: 'u2', data: { status: 'confirmed' } }, undefined, true)
    await page.waitForTimeout(600)
    await expect(page.getByText('Aguardando confirmação da rede')).toBeVisible() // outro usuário: nada muda
    await app.settleOrder(id, 'confirmed')
    await expect(page.getByText(RECIBO)).toBeVisible()
    await app.rt.emit('order.updated', { eventId: 'tardio', resource: { type: 'order', id }, version: 99, userId: 'u1', data: { status: 'rejected' } })
    await page.waitForTimeout(600)
    await expect(page.getByText(RECIBO)).toBeVisible() // confirmado é terminal
    await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toHaveCount(0)
  })
})

test.describe('Tempo real: queda e retomada da conexão', () => {
  test('aviso na queda e reconciliação com a API ao reconectar', async ({ app, page }) => {
    await app.open('/nft/0042')
    await app.socketOnline()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await app.rt.setOnline(false); await app.rt.drop()
    await expect(page.getByText(/Conexão em tempo real interrompida/)).toBeVisible()
    await app.patchNft('0042', { price: '3.33' }) // evento perdido: ninguém estava conectado
    await expect(page.getByText('3.33 ETH')).toHaveCount(0)
    await app.rt.setOnline(true) // o cliente reconecta sozinho
    await expect(page.getByText('3.33 ETH').locator('visible=true').first()).toBeVisible({ timeout: 20_000 }) // veio da reconciliação REST
    await expect(page.getByText(/Conexão em tempo real interrompida/)).toHaveCount(0)
  })

  test('pedido pendente atravessa a queda e termina confirmado sem nova compra', async ({ app, page }) => {
    const id = await pedidoPendente(app, page)
    await app.rt.setOnline(false); await app.rt.drop()
    await app.settleOrder(id, 'confirmed') // confirmado enquanto o cliente está desconectado
    await app.rt.setOnline(true)
    await expect(page.getByText(RECIBO)).toBeVisible({ timeout: 25_000 })
    expect((await app.api<{ items: unknown[] }>('GET', '/orders')).json.items).toHaveLength(1)
  })
})
