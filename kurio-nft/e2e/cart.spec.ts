import { LUCAS, expect, test } from './fixtures'

const itens = [{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }]
const resumo = (page: import('@playwright/test').Page) => page.getByRole('complementary', { name: 'Resumo da carteira' })

test.describe('Carrinho', () => {
  test('visitante: itens, totais da API (precisão decimal), quantidade e remoção', async ({ app, page }) => {
    await app.seedGuestCart(itens)
    await app.open('/carrinho')
    await expect(page.getByRole('list', { name: 'Itens do carrinho' }).getByRole('listitem')).toHaveCount(2)
    await expect(page.getByTestId('quote-total')).toHaveText('3.786 ETH') // 2×1.19 + 1.39 + taxa 0.016
    await expect(resumo(page).getByText('Taxa estimada')).toBeVisible()
    await page.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('4.976 ETH')
    await page.getByRole('button', { name: 'Diminuir quantidade de Emerald Ape #042' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('3.786 ETH')
    await page.getByRole('button', { name: 'Remover Violet Nomad #314' }).click()
    await expect(page.getByRole('list', { name: 'Itens do carrinho' }).getByRole('listitem')).toHaveCount(1)
    await expect(page.getByTestId('quote-total')).toHaveText('2.396 ETH')
    await page.getByRole('button', { name: 'Remover Emerald Ape #042' }).click()
    await expect(page.getByText('Seu carrinho está vazio')).toBeVisible()
  })

  test('o carrinho do visitante persiste após recarregar a página', async ({ app, page }) => {
    await app.seedGuestCart(itens)
    await app.open('/carrinho')
    await page.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('4.976 ETH')
    await page.reload(); await app.ready()
    await expect(page.getByTestId('quote-total')).toHaveText('4.976 ETH')
  })

  test('cupom: inválido e expirado dão erro; válido aplica desconto e pode ser removido', async ({ app, page }) => {
    await app.seedGuestCart(itens)
    await app.open('/carrinho')
    await expect(page.getByTestId('quote-total')).toBeVisible()
    const campo = page.getByLabel('Código promocional')
    const aplicar = resumo(page).getByRole('button', { name: 'Aplicar' })
    await campo.fill('EXPIRADO20'); await aplicar.click()
    await expect(page.getByText('Este cupom expirou.')).toBeVisible()
    await campo.fill('XYZ'); await aplicar.click()
    await expect(page.getByText(/Cupom inválido/)).toBeVisible()
    await expect(page.getByTestId('quote-total')).toHaveText('3.786 ETH') // nada aplicado
    await campo.fill('lancamento10'); await aplicar.click()
    await expect(page.getByTestId('quote-total')).toHaveText('3.409 ETH') // 3.77 − 0.377 + 0.016
    await expect(resumo(page).getByText('LANCAMENTO10', { exact: false }).first()).toBeVisible()
    await page.reload(); await app.ready() // o cupom fica na sessão
    await expect(page.getByTestId('quote-total')).toHaveText('3.409 ETH')
    await page.getByRole('button', { name: 'Remover cupom' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('3.786 ETH')
  })

  test('ao entrar, os itens do visitante são preservados e seguem para o pagamento', async ({ app, page }) => {
    await app.seedGuestCart(itens)
    await app.open('/carrinho')
    await expect(page.getByTestId('quote-total')).toBeVisible()
    await page.getByRole('button', { name: 'Conectar e finalizar' }).click()
    await expect(page).toHaveURL(/\/login\?redirect=/)
    const form = page.getByRole('form', { name: 'Entrar' })
    await form.locator('input[name="email"]').fill(LUCAS.email); await form.locator('input[name="password"]').fill(LUCAS.password)
    await form.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/pagamento$/)
    await expect(page.getByRole('list', { name: 'Itens' }).getByRole('listitem')).toHaveCount(2)
    const servidor = await app.api<{ items: unknown[] }>('GET', '/cart')
    expect(servidor.json.items).toHaveLength(2)
    expect(await page.evaluate(() => localStorage.getItem('kurio.guestCart'))).toBe('[]') // carrinho local limpo
  })

  test('autenticado: o carrinho vive no servidor e persiste após recarregar', async ({ app, page }) => {
    await app.login(LUCAS)
    await app.seedCart(itens)
    await page.goto('/carrinho'); await app.ready()
    await expect(page.getByTestId('quote-total')).toHaveText('3.786 ETH')
    await page.getByRole('button', { name: 'Aumentar quantidade de Violet Nomad #314' }).click()
    await expect(page.getByTestId('quote-total')).toHaveText('5.176 ETH')
    await page.reload(); await app.ready()
    await expect(page.getByTestId('quote-total')).toHaveText('5.176 ETH')
  })

  test('limite de estoque: o botão "+" trava e item acima do estoque bloqueia a finalização', async ({ app, page }) => {
    await app.login(LUCAS)
    await app.patchNft('0042', { editions: { '1-10': 2 } }) // estoque primeiro, para a API aceitar a quantidade
    await app.seedCart([{ nftId: '0042', editionId: '1-10', quantity: 2 }])
    await page.goto('/carrinho'); await app.ready()
    await expect(page.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' })).toBeDisabled()
    await app.patchNft('0042', { editions: { '1-10': 1 } }) // estoque cai com o carrinho aberto
    await expect(page.getByText(/Só restam 1 unidades/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Conectar e finalizar' })).toBeDisabled()
  })
})
