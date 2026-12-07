import { LUCAS, expect, test, type App } from './fixtures'
import type { Page } from '@playwright/test'

const RECIBO = 'Seus NFTs agora estão na sua carteira'
const itens = [{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }]

/** usuário logado com carrinho no servidor, direto na tela de pagamento */
async function checkout(app: App, page: Page, cart = itens) {
  await app.login(LUCAS)
  await app.seedCart(cart)
  await page.goto('/pagamento'); await app.ready()
  await expect(page.getByRole('form', { name: 'Pagamento' })).toBeVisible()
}
const enviar = (d: import('@playwright/test').Locator) => d.getByRole('button', { name: /^Confirmar e enviar|Confirmar com os novos valores/ })

test.describe('Compra completa', () => {
  test('do catálogo ao recibo confirmado (com login no meio do fluxo)', async ({ app, page }) => {
    await app.open('/')
    await page.getByRole('link', { name: 'Emerald Ape #042' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await page.getByRole('button', { name: app.isMobile ? 'Comprar NFT' : 'COMPRAR' }).click()
    await expect(page).toHaveURL(/\/carrinho$/)
    await expect(page.getByTestId('quote-total')).toHaveText('1.206 ETH')
    await page.getByRole('button', { name: 'Conectar e finalizar' }).click()
    // visitante: entra e retorna ao pagamento com o carrinho preservado
    const login = page.getByRole('form', { name: 'Entrar' })
    await login.locator('input[name="email"]').fill(LUCAS.email); await login.locator('input[name="password"]').fill(LUCAS.password)
    await login.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/pagamento$/)
    await expect(page.getByRole('list', { name: 'Itens' }).getByText('Emerald Ape #042')).toBeVisible()

    const dialog = await app.openReview()
    await expect(dialog.getByText('Revise seu pedido')).toBeVisible()
    await enviar(dialog).click()
    await expect(page).toHaveURL(/\/pedido\/ord_/)
    await expect(page.getByText('Aguardando confirmação da rede')).toBeVisible() // pendente: sem recibo
    await expect(page.getByText(RECIBO)).toHaveCount(0)
    await expect(page.getByText(RECIBO)).toBeVisible({ timeout: 15_000 }) // confirmado
    await expect(page.getByRole('table', { name: 'Itens comprados' }).getByText('Emerald Ape #042')).toBeVisible()
    await expect(page.getByText('Transação confirmada na Ethereum.', { exact: false })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ver no Etherscan/ })).toHaveAttribute('href', /etherscan\.io\/tx\/0x/)
    // o carrinho foi esvaziado
    await page.goto('/carrinho'); await app.ready()
    await expect(page.getByText('Seu carrinho está vazio')).toBeVisible()
  })

  test('validação do formulário e conexão de carteira antes da revisão', async ({ app, page }) => {
    await checkout(app, page)
    const pay = page.getByRole('form', { name: 'Pagamento' })
    await pay.locator('input[name="displayName"]').fill('')
    await pay.locator('input[name="email"]').fill('ruim')
    await pay.getByRole('button', { name: 'Confirmar compra' }).click()
    await expect(pay.getByText('Informe o nome de exibição.')).toBeVisible()
    await expect(pay.getByText('Informe um e-mail válido.')).toBeVisible()
    await expect(pay.locator('input[name="displayName"]')).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await pay.locator('input[name="displayName"]').fill('Lucas'); await pay.locator('input[name="email"]').fill(LUCAS.email)
    await pay.getByRole('button', { name: 'Confirmar compra' }).click()
    await expect(page.getByText('Conecte a carteira para confirmar a compra.')).toBeVisible() // exige conexão
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('conexão da carteira: recusa, conexão e desconexão simuladas', async ({ app, page }) => {
    await checkout(app, page)
    await app.setScenario('wallet-refused')
    await page.getByRole('button', { name: /^Conectar MetaMask/ }).click()
    await expect(page.getByText('A carteira recusou a conexão.')).toBeVisible()
    await expect(page.getByText('Carteira desconectada')).toBeVisible()
    await app.setScenario('default')
    await app.connectWallet()
    await page.getByRole('button', { name: 'Desconectar' }).click()
    await expect(page.getByText('Carteira desconectada')).toBeVisible()
  })
})

test.describe('Falhas e recuperação do pedido', () => {
  test('pagamento recusado: estado terminal, sem recibo, itens preservados', async ({ app, page }) => {
    await checkout(app, page)
    await app.setScenario('payment-rejected')
    const d = await app.openReview(); await enviar(d).click()
    await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(RECIBO)).toHaveCount(0)
    const cart = await app.api<{ items: unknown[] }>('GET', '/cart')
    expect(cart.json.items).toHaveLength(2)
    await page.getByRole('link', { name: 'Voltar ao pagamento' }).click()
    await expect(page.getByRole('form', { name: 'Pagamento' })).toBeVisible()
  })

  test('clique repetido cria um único pedido', async ({ app, page }) => {
    await checkout(app, page)
    const d = await app.openReview()
    await enviar(d).dblclick()
    await expect(page).toHaveURL(/\/pedido\/ord_/)
    const pedidos = await app.api<{ items: unknown[] }>('GET', '/orders')
    expect(pedidos.json.items).toHaveLength(1)
  })

  test('timeout após criar o pedido: reenviar recupera o MESMO pedido (idempotência)', async ({ app, page }) => {
    await page.clock.install() // relógio controlado: o timeout de 8 s é avançado sem esperar
    await checkout(app, page)
    await app.setScenario('timeout-after-create')
    const d = await app.openReview()
    await enviar(d).click()
    await page.clock.fastForward(9_000)
    await expect(d.getByText(/Não recebemos a resposta do servidor/)).toBeVisible()
    const antes = await app.api<{ items: { id: string }[] }>('GET', '/orders')
    expect(antes.json.items).toHaveLength(1) // o servidor criou o pedido
    await d.getByRole('button', { name: 'Verificar pedido' }).click()
    await expect(page).toHaveURL(new RegExp(`/pedido/${antes.json.items[0].id}$`))
    const depois = await app.api<{ items: unknown[] }>('GET', '/orders')
    expect(depois.json.items).toHaveLength(1) // nenhuma segunda compra
  })

  test('preço muda durante a compra: mostra a mudança e exige nova confirmação', async ({ app, page }) => {
    await checkout(app, page)
    await app.setScenario('price-changed')
    const d = await app.openReview(); await enviar(d).click()
    await expect(d.getByText('Os valores mudaram. Revise e confirme novamente.')).toBeVisible()
    await expect(d.getByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.29 ETH/)).toBeVisible()
    expect((await app.api<{ items: unknown[] }>('GET', '/orders')).json.items).toHaveLength(0) // nada foi criado
    await d.getByRole('button', { name: 'Confirmar com os novos valores' }).click()
    await expect(page).toHaveURL(/\/pedido\/ord_/)
  })

  test('edição esgotada durante a compra: bloqueia e leva ao carrinho', async ({ app, page }) => {
    await checkout(app, page)
    await app.setScenario('sold-out')
    const d = await app.openReview(); await enviar(d).click()
    await expect(d.getByText('Há itens indisponíveis.')).toBeVisible()
    await expect(d.getByRole('link', { name: 'Ajustar carrinho' })).toBeVisible()
    expect((await app.api<{ items: unknown[] }>('GET', '/orders')).json.items).toHaveLength(0)
  })

  test('pedido pendente sobrevive ao refresh: não cria outro e termina confirmado', async ({ app, page }) => {
    await checkout(app, page)
    await app.setSettleMs(600_000) // mantém pendente enquanto a página está aberta
    const d = await app.openReview(); await enviar(d).click()
    await expect(page.getByText('Aguardando confirmação da rede')).toBeVisible()
    const url = page.url()
    await page.reload(); await app.ready() // refresh com o pedido pendente
    await expect(page).toHaveURL(url)
    await expect(page.getByText(RECIBO)).toBeVisible({ timeout: 20_000 }) // recuperado pela API, sem nova compra
    expect((await app.api<{ items: unknown[] }>('GET', '/orders')).json.items).toHaveLength(1)
  })

  test('sessão expira no checkout: login devolve ao pagamento com os dados preenchidos', async ({ app, page }) => {
    await checkout(app, page)
    await page.getByLabel('Observação do colecionador (opcional)').fill('entregar na carteira de reserva')
    await app.expireSession()
    // a próxima requisição autenticada derruba a sessão; se uma consulta em segundo plano chegar antes do clique, a página já redirecionou
    await page.getByRole('button', { name: /^Conectar MetaMask/ }).click({ timeout: 3_000 }).catch(() => undefined)
    await expect(page).toHaveURL(/\/login\?redirect=/)
    expect(decodeURIComponent(app.param('redirect') ?? '')).toBe('/pagamento')
    const form = page.getByRole('form', { name: 'Entrar' })
    await form.locator('input[name="email"]').fill(LUCAS.email); await form.locator('input[name="password"]').fill(LUCAS.password)
    await form.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/pagamento$/)
    await expect(page.getByLabel('Observação do colecionador (opcional)')).toHaveValue('entregar na carteira de reserva')
  })
})
