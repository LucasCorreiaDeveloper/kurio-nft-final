import { expect, test } from './fixtures'

test.describe('Catálogo: busca, filtros, ordenação e paginação', () => {
  test('carrega 9 cartões e o total, com skeleton antes dos dados', async ({ app, page }) => {
    await app.open('/', 'slow')
    await expect(page.getByRole('status', { name: 'Carregando NFTs' })).toBeVisible()
    await expect(app.cards()).toHaveCount(9)
    await expect(page.getByRole('status', { name: 'Resultados da busca' })).toContainText('120 resultados')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/SEJA DONO/)
  })

  test('busca entra na URL e filtra os resultados', async ({ app }) => {
    await app.open('/')
    await expect(app.cards()).toHaveCount(9)
    await app.search('emerald')
    await expect.poll(() => app.param('q')).toBe('emerald')
    await expect.poll(() => app.resultCount()).toBeLessThan(120) // espera a nova consulta (o primeiro cartão já era "Emerald")
    const n = await app.cards().count()
    for (let i = 0; i < n; i++) await expect(app.cards().nth(i)).toContainText('Emerald')
  })

  test('filtros combinados reduzem o resultado e o filtro reinicia a paginação', async ({ app, page }) => {
    await app.open('/?page=3')
    await expect(app.cards()).toHaveCount(9)
    expect(app.param('page')).toBe('3')
    await app.toggleFilter('Música')
    await expect.poll(() => app.param('category')).toBe('Música')
    expect(app.param('page')).not.toBe('3') // mudança de filtro volta à página 1
    await expect.poll(() => app.resultCount()).toBeLessThan(120)
    const totalCategoria = await app.resultCount()
    await app.toggleFilter('Polygon')
    await expect.poll(() => app.param('network')).toBe('Polygon')
    await expect.poll(() => app.resultCount()).toBeLessThan(totalCategoria)
    expect(app.param('category')).toBe('Música') // continuam combinados
    await app.openFilters() // no mobile os filtros ficam na gaveta
    await expect(page.getByRole('button', { name: /^Música/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: /^Polygon/ })).toHaveAttribute('aria-pressed', 'true')
    await app.closeFilters()
  })

  test('paginação por links reais: refresh e histórico restauram a página', async ({ app, page }) => {
    await app.open('/')
    await expect(app.cards()).toHaveCount(9)
    const primeiro = await app.cards().first().textContent()
    await page.getByRole('link', { name: 'Página 2' }).click()
    await expect.poll(() => app.param('page')).toBe('2')
    await expect(app.cards().first()).not.toHaveText(primeiro ?? '')
    await expect(page.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page')
    await page.reload(); await app.ready()
    expect(app.param('page')).toBe('2') // sobrevive ao refresh
    await expect(page.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page')
    await page.goBack()
    await expect.poll(() => app.param('page') ?? '1').toBe('1')
    await expect(app.cards().first()).toContainText('Emerald Ape #042')
    await page.goForward()
    await expect.poll(() => app.param('page')).toBe('2')
  })

  test('ordenação por preço (desktop)', async ({ app, page }) => {
    test.skip(app.isMobile, 'o seletor de ordenação existe apenas no desktop (como no layout)')
    await app.open('/')
    await expect(app.cards()).toHaveCount(9)
    await page.getByRole('combobox', { name: /Ordenar por/ }).click()
    await page.getByRole('option', { name: 'Menor preço' }).click()
    await expect.poll(() => app.param('sort')).toBe('price-asc')
    await expect(app.cards()).toHaveCount(9)
    const precos = async () => (await page.getByTestId('nft-price').allTextContents()).map((t) => Number(t.replace(' ETH', '')))
    await expect.poll(async () => { const p = await precos(); return p.length === 9 && p.every((v, i) => i === 0 || v >= p[i - 1]) }).toBe(true)
  })

  test('ordenação na URL vale também no mobile', async ({ app, page }) => {
    await app.open('/?sort=price-desc')
    await expect(app.cards()).toHaveCount(9)
    const precos = async () => (await page.getByTestId('nft-price').allTextContents()).map((t) => Number(t.replace(' ETH', '')))
    await expect.poll(async () => { const p = await precos(); return p.length === 9 && p.every((v, i) => i === 0 || v <= p[i - 1]) }).toBe(true)
  })

  test('resultado vazio e "Limpar filtros"', async ({ app, page }) => {
    await app.open('/?q=zzzzzz')
    await expect(page.getByText('Nenhum NFT encontrado')).toBeVisible()
    await page.getByRole('button', { name: 'Limpar filtros' }).click()
    await expect(app.cards()).toHaveCount(9)
  })

  test('URL inválida cai nos padrões sem quebrar', async ({ app }) => {
    await app.open('/?sort=xyz&page=-4&network=Marte')
    await expect(app.cards()).toHaveCount(9)
  })
})
