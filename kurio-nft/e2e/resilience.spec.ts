import { expect, test } from './fixtures'

test.describe('Carregamento lento, falhas e recuperação', () => {
  test('skeletons com as dimensões do conteúdo: sem deslocamento de layout (CLS) na carga lenta', async ({ app, page }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __cls: number }).__cls = 0
      new PerformanceObserver((lista) => {
        for (const e of lista.getEntries() as unknown as { hadRecentInput: boolean; value: number }[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await app.open('/', 'slow')
    await expect(page.getByRole('status', { name: 'Carregando NFTs' })).toBeVisible()
    await expect(app.cards()).toHaveCount(9, { timeout: 20_000 })
    await app.settle()
    await page.waitForTimeout(500)
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls)
    expect(cls, `CLS = ${cls}`).toBeLessThan(0.1)
  })

  test('detalhe mostra skeleton enquanto carrega', async ({ app, page }) => {
    await app.open('/nft/0042', 'slow')
    await expect(page.getByRole('status', { name: 'Carregando NFT' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Emerald Ape #042' })).toBeVisible({ timeout: 20_000 })
  })

  test('o shimmer respeita a preferência por movimento reduzido', async ({ app, page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await app.open('/', 'slow')
    const sk = page.getByRole('status', { name: 'Carregando NFTs' }).locator('.skeleton').first()
    await expect(sk).toBeVisible()
    expect(await sk.evaluate((e) => getComputedStyle(e).animationName)).toBe('shimmer')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await sk.evaluate((e) => getComputedStyle(e).animationName)).toBe('none')
  })

  test('erro 5xx: mostra feedback, e "Tentar novamente" recupera quando o servidor volta', async ({ app, page }) => {
    await app.open('/', 'http-5xx')
    const alerta = page.getByRole('alert').filter({ hasText: 'Não foi possível carregar o catálogo' })
    await expect(alerta).toBeVisible({ timeout: 20_000 })
    await app.setScenario('default')
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(app.cards()).toHaveCount(9)
    await expect(alerta).toHaveCount(0)
  })

  test('sem conexão: feedback de falha e recuperação ao voltar', async ({ app, page }) => {
    await app.open('/', 'offline')
    await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível carregar o catálogo' })).toBeVisible({ timeout: 20_000 })
    await app.setScenario('default')
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(app.cards()).toHaveCount(9)
  })

  test('falha transitória (503) é repetida automaticamente e o catálogo carrega sozinho', async ({ app }) => {
    await app.open('/', 'flaky')
    await expect(app.cards()).toHaveCount(9, { timeout: 20_000 })
  })

  test('respostas fora de ordem: prevalece sempre a consulta mais recente', async ({ app, page }) => {
    await app.open('/', 'variable') // cada consulta nova responde mais rápido que a anterior
    await app.toggleFilter('Música')
    await app.toggleFilter('Música') // desfaz
    await app.toggleFilter('Fotografia')
    await expect.poll(() => app.param('category')).toBe('Fotografia')
    const esperado = await app.api<{ total: number }>('GET', '/nfts?category=Fotografia&sort=recent&tab=all&page=1&pageSize=9')
    await page.waitForTimeout(2500) // deixa as respostas antigas (mais lentas) chegarem
    await expect.poll(() => app.resultCount()).toBe(esperado.json.total)
    await app.openFilters()
    await expect(page.getByRole('button', { name: /^Fotografia/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: /^Música/ })).toHaveAttribute('aria-pressed', 'false')
  })

  test('carrinho: falha de rede mostra erro e permite tentar de novo', async ({ app, page }) => {
    await app.seedGuestCart([{ nftId: '0042', editionId: '1-50', quantity: 1 }])
    await app.open('/carrinho')
    await expect(page.getByTestId('quote-total')).toBeVisible()
    await app.setScenario('offline') // sem rede: a nova cotação (quantidade 2) não consegue ser calculada
    await page.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }).click()
    // a quantidade local muda; a cotação falha com feedback e recupera ao normalizar
    await expect(page.getByText(/Não foi possível calcular os valores/)).toBeVisible({ timeout: 20_000 })
    await app.setScenario('default')
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('2.396 ETH')
  })
})
