import { LUCAS, expect, test } from './fixtures'

const coracao = (page: import('@playwright/test').Page) => page.getByRole('button', { name: /favoritos: Emerald Ape #042/ }).first()

test.describe('Favoritos', () => {
  test('visitante é levado ao login ao favoritar', async ({ app, page }) => {
    await app.open('/')
    await expect(app.cards()).toHaveCount(9)
    await coracao(page).click()
    await expect(page).toHaveURL(/\/login\?redirect=/)
  })

  test('autenticado: favorita, anuncia o resultado e persiste após recarregar; desfavorita', async ({ app, page }) => {
    await app.login(LUCAS)
    await expect(app.cards()).toHaveCount(9)
    await coracao(page).click()
    await expect(coracao(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Emerald Ape #042 adicionado aos favoritos.')).toBeVisible()
    await page.reload(); await app.ready()
    await expect(coracao(page)).toHaveAttribute('aria-pressed', 'true') // veio da API
    await coracao(page).click()
    await expect(coracao(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByText('Emerald Ape #042 removido dos favoritos.')).toBeVisible()
  })

  test('falha da mutation desfaz a alteração otimista, avisa e permite tentar de novo', async ({ app, page }) => {
    await app.login(LUCAS)
    await expect(app.cards()).toHaveCount(9)
    await app.setScenario('favorites-fail')
    await coracao(page).click()
    await expect(page.getByText(/Não foi possível salvar o favorito\. A alteração foi desfeita\./)).toBeVisible()
    await expect(coracao(page)).toHaveAttribute('aria-pressed', 'false')
    await app.setScenario('default') // recuperação
    await coracao(page).click()
    await expect(coracao(page)).toHaveAttribute('aria-pressed', 'true')
    const favs = await app.api<{ nftIds: string[] }>('GET', '/favorites')
    expect(favs.json.nftIds).toContain('0042')
  })

  test('favoritar também funciona na página de detalhe', async ({ app, page }) => {
    await app.login(LUCAS)
    await page.goto('/nft/0042'); await app.ready()
    const botao = page.getByRole('button', { name: app.isMobile ? /favoritos$/ : /Favoritar|Favoritado/ }).first()
    await botao.click()
    await expect.poll(async () => (await app.api<{ nftIds: string[] }>('GET', '/favorites')).json.nftIds).toContain('0042')
  })
})
