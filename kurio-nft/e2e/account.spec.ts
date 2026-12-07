import { ANA, LUCAS, expect, test } from './fixtures'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const campo = (page: import('@playwright/test').Page, n: string) => page.locator(`main input[name="${n}"]`)

test.describe('Perfil do colecionador', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.login(LUCAS)
    await page.goto('/perfil'); await app.ready()
    await expect(campo(page, 'displayName')).toHaveValue(LUCAS.name)
  })

  test('edita os dados e a alteração permanece após recarregar', async ({ page, app }) => {
    await campo(page, 'displayName').fill('Lucas Novo')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Perfil atualizado.')).toBeVisible()
    await page.reload(); await app.ready()
    await expect(campo(page, 'displayName')).toHaveValue('Lucas Novo')
  })

  test('valida campos obrigatórios com erro associado e foco no primeiro inválido', async ({ page }) => {
    await campo(page, 'displayName').fill('')
    await campo(page, 'email').fill('invalido')
    await campo(page, 'ens').fill('')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Informe o nome de exibição.')).toBeVisible()
    await expect(page.getByText('Informe um e-mail válido.')).toBeVisible()
    await expect(page.getByText(/Informe o nome ENS/)).toBeVisible()
    await expect(campo(page, 'displayName')).toBeFocused()
    await expect(campo(page, 'displayName')).toHaveAttribute('aria-invalid', 'true')
    const id = await campo(page, 'displayName').getAttribute('aria-describedby')
    await expect(page.locator(`[id="${id}"]`)).toHaveText('Informe o nome de exibição.')
  })

  test('erro de conflito retornado pela API aparece no campo', async ({ page }) => {
    await campo(page, 'email').fill(ANA.email)
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Este e-mail já está em uso.')).toBeVisible()
    await expect(campo(page, 'email')).toHaveAttribute('aria-invalid', 'true')
  })

  test('senha: erros por campo e troca com sucesso (a nova senha passa a valer)', async ({ page, app }) => {
    await campo(page, 'current').fill('errada123'); await campo(page, 'next').fill('NovaSenha1'); await campo(page, 'confirm').fill('Diferente1')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('As senhas não coincidem.')).toBeVisible()
    await campo(page, 'confirm').fill('NovaSenha1')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Senha atual incorreta.')).toBeVisible()
    await campo(page, 'current').fill(LUCAS.password)
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Perfil e senha atualizados.')).toBeVisible()
    await expect(campo(page, 'current')).toHaveValue('') // campos de senha são limpos
    // sai e entra com a senha nova
    await page.getByRole('navigation', { name: 'Meu perfil' }).getByRole('button', { name: 'Sair' }).click()
    await expect.poll(() => page.evaluate(() => localStorage.getItem('kurio.token'))).toBeNull() // espera o logout terminar
    await app.login({ ...LUCAS, password: 'NovaSenha1' })
    await expect.poll(() => page.evaluate(() => localStorage.getItem('kurio.token'))).toMatch(/^tok_u1_/)
  })

  test('avatar: rejeita tipo inválido, envia imagem válida e remove', async ({ page }) => {
    const entrada = page.getByTestId('avatar-input')
    await entrada.setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
    await expect(page.getByText('Envie uma imagem PNG, JPG ou WebP.')).toBeVisible()
    await entrada.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
    await expect(page.getByAltText('Avatar de Lucas Colecionador')).toBeVisible()
    await page.getByRole('button', { name: 'Remover' }).click()
    await expect(page.getByAltText('Avatar de Lucas Colecionador')).toHaveCount(0)
  })
})

test.describe('Carteiras', () => {
  const principal = (page: import('@playwright/test').Page) => page.getByRole('form', { name: 'Carteira principal' })

  test('mostra as carteiras, valida o endereço e a edição confirmada persiste', async ({ app, page }) => {
    await app.login(LUCAS)
    await page.goto('/perfil/carteiras'); await app.ready()
    const f = principal(page)
    await expect(f.locator('input[name="address"]')).toHaveValue('0xA91F0c7e2b94d1a65f38e07c4b19d2a85f6eE82C')
    await expect(page.getByRole('form', { name: 'Carteira secundária' }).locator('input[name="nickname"]')).toHaveValue('Reserva Polygon')
    await f.locator('input[name="address"]').fill('0x123')
    await f.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(f.getByText(/Endereço 0x inválido/)).toBeVisible()
    await expect(f.locator('input[name="address"]')).toHaveAttribute('aria-invalid', 'true')
    await f.locator('input[name="address"]').fill('0xA91F0c7e2b94d1a65f38e07c4b19d2a85f6eE82C')
    await f.locator('input[name="nickname"]').fill('Cofre novo')
    await f.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(page.getByText('Carteira principal salva.')).toBeVisible()
    await page.reload(); await app.ready()
    await expect(principal(page).locator('input[name="nickname"]')).toHaveValue('Cofre novo')
  })

  test('usuário sem carteiras cadastra a principal e a secundária; endereço repetido é recusado', async ({ app, page }) => {
    await app.login(ANA)
    await page.goto('/perfil/carteiras'); await app.ready()
    await expect(page.getByText('Você ainda não adicionou uma carteira secundária.')).toBeVisible()
    const preencher = async (f: import('@playwright/test').Locator, address: string) => {
      await f.locator('input[name="displayName"]').fill('Ana'); await f.locator('input[name="nickname"]').fill('Ana wallet')
      await f.locator('select[name="network"]').selectOption('Polygon'); await f.locator('input[name="profileName"]').fill('Ana Curadora')
      await f.locator('input[name="address"]').fill(address); await f.locator('select[name="provider"]').selectOption('MetaMask')
      await f.locator('input[name="referralCode"]').fill('ANA-2026'); await f.locator('input[name="email"]').fill(ANA.email); await f.locator('input[name="ens"]').fill('ana')
    }
    const A = '0x1111111111111111111111111111111111111111'
    await preencher(principal(page), A)
    await principal(page).getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(page.getByText('Carteira principal salva.')).toBeVisible()
    await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
    const sec = page.getByRole('form', { name: 'Carteira secundária' })
    await preencher(sec, A) // mesmo endereço da principal
    await sec.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(sec.getByText('Endereço já cadastrado.')).toBeVisible()
    await sec.locator('input[name="address"]').fill('0x2222222222222222222222222222222222222222')
    await sec.getByRole('button', { name: 'Salvar carteira' }).click()
    await expect(page.getByText('Carteira secundária salva.')).toBeVisible()
  })
})
