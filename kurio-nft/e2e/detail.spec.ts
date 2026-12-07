import { expect, test } from './fixtures'

test.describe('Detalhes do NFT e rotas', () => {
  test('acesso direto mostra os dados do NFT com a edição padrão 1/50', async ({ app, page }) => {
    await app.open('/nft/0042')
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible()
    await expect(page.getByRole('radio', { name: '1/50' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('ID do token: #0042')).toBeVisible()
    await expect(page.getByText('Coleção: Kurio Apes')).toBeVisible()
    await expect(page).toHaveTitle(/Emerald Ape #042 \| Kurio/)
  })

  test('NFT inexistente mostra o estado de não encontrado e permite voltar', async ({ app, page }) => {
    await app.open('/nft/9999')
    await expect(page.getByRole('heading', { name: 'NFT não encontrado' })).toBeVisible()
    await page.getByRole('link', { name: 'Voltar ao mercado' }).click()
    await expect(app.cards()).toHaveCount(9)
  })

  test('rota inexistente mostra "Página não encontrada"', async ({ app, page }) => {
    await app.open('/rota-que-nao-existe')
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
    await page.getByRole('link', { name: 'Voltar ao início' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/SEJA DONO/)
  })

  test('edição esgotada fica desabilitada e a quantidade respeita o limite da edição', async ({ app, page }) => {
    await app.open('/nft/0042')
    await app.patchNft('0042', { editions: { '1-1': 0, '1-10': 2 } })
    await page.reload(); await app.ready()
    await expect(page.getByRole('radio', { name: /^1\/1 \(esgotada\)/ })).toBeDisabled()
    await page.getByRole('radio', { name: '1/10' }).click()
    const mais = page.getByRole('button', { name: 'Aumentar quantidade' })
    await mais.click()
    await expect(page.getByRole('status').filter({ hasText: /limite atingido/ })).toBeVisible()
    await expect(mais).toBeDisabled()
  })

  test('NFT totalmente esgotado bloqueia a compra', async ({ app, page }) => {
    await app.open('/nft/0042')
    await app.patchNft('0042', { editions: { '1-1': 0, '1-10': 0, '1-50': 0, open: 0 } })
    await page.reload(); await app.ready()
    await expect(page.getByText(/Todas as edições deste NFT estão esgotadas/)).toBeVisible()
    await expect(page.getByRole('button', { name: app.isMobile ? 'Comprar NFT' : 'COMPRAR' })).toBeDisabled()
  })

  test('visitante compra: guarda no carrinho local e vai ao carrinho', async ({ app, page }) => {
    await app.open('/nft/0042')
    await page.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await page.getByRole('button', { name: app.isMobile ? 'Comprar NFT' : 'COMPRAR' }).click()
    await expect(page).toHaveURL(/\/carrinho$/)
    await expect(page.getByRole('link', { name: 'Emerald Ape #042' })).toBeVisible()
    await expect(page.getByTestId('quote-total')).toHaveText('2.396 ETH')
  })

  test('rotas previstas abrem por acesso direto e as privadas pedem login com retorno', async ({ app, page }) => {
    for (const rota of ['/', '/carrinho', '/login', '/cadastro']) {
      await app.open(rota)
      await expect(page.locator('main')).toBeVisible()
    }
    for (const rota of ['/pagamento', '/perfil', '/perfil/carteiras', '/pedido/ord_x']) {
      await app.open(rota)
      await expect(page).toHaveURL(/\/login\?redirect=/)
      expect(decodeURIComponent(app.param('redirect') ?? '')).toBe(rota)
    }
  })
})
