import { LUCAS, expect, test } from './fixtures'

/**
 * Regressão visual das telas principais (desktop e mobile), com dados determinísticos (fixtures com semente fixa),
 * movimento reduzido e imagens/fontes carregadas. As baselines ficam em e2e/__screenshots__/<projeto>-<so>/.
 * Gere/atualize com: npm run test:e2e:update
 */
test.describe('Regressão visual', () => {
  test('Início', async ({ app, page }) => {
    await app.open('/')
    await expect(app.cards()).toHaveCount(9)
    await app.settle()
    await expect(page).toHaveScreenshot('inicio.png', { fullPage: true })
  })

  test('Detalhes do NFT', async ({ app, page }) => {
    await app.open('/nft/0042')
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await expect(page.getByRole('list').getByRole('article').first()).toBeVisible() // "Mais desta coleção"
    await app.settle()
    await expect(page).toHaveScreenshot('detalhe.png', { fullPage: true })
  })

  test('Carrinho', async ({ app, page }) => {
    await app.seedGuestCart([{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }, { nftId: '0088', editionId: '1-10', quantity: 2 }])
    await app.open('/carrinho')
    await expect(page.getByTestId('quote-total')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ivory Baron #088' })).toBeVisible()
    await app.settle()
    await expect(page).toHaveScreenshot('carrinho.png', { fullPage: true })
  })

  test('Pagamento', async ({ app, page }) => {
    await app.login(LUCAS)
    await app.seedCart([{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }, { nftId: '0088', editionId: '1-10', quantity: 2 }])
    await page.goto('/pagamento'); await app.ready()
    const pay = page.getByRole('form', { name: 'Pagamento' })
    await expect(pay.getByTestId('quote-total')).toBeVisible()
    await expect(pay.getByRole('button', { name: 'Confirmar compra' })).toBeEnabled()
    await app.settle()
    await expect(page).toHaveScreenshot('pagamento.png', { fullPage: true })
  })

  test('Login', async ({ app, page }) => {
    await app.open('/login')
    await expect(page.getByRole('form', { name: 'Entrar' })).toBeVisible()
    await app.settle()
    await expect(page).toHaveScreenshot('login.png')
  })
})
