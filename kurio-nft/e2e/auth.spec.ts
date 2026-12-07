import { ANA, LUCAS, expect, test } from './fixtures'

const token = (page: import('@playwright/test').Page) => page.evaluate(() => localStorage.getItem('kurio.token'))
const RAIZ = /\/(\?.*)?$/ // o roteador acrescenta os parâmetros padrão do catálogo à URL

test.describe('Cadastro, login, sessão e troca de usuário', () => {
  test('cadastro: valida no cliente, mostra conflito da API e cria a conta', async ({ app, page }) => {
    await app.open('/cadastro')
    const form = page.getByRole('form', { name: 'Criar conta' })
    const f = (n: string) => form.locator(`input[name="${n}"]`)
    await f('username').fill('novo.usuario'); await f('email').fill('novo@kurio.dev'); await f('password').fill('abc'); await f('confirm').fill('xyz')
    await form.getByRole('button', { name: 'Criar conta' }).click()
    await expect(form.getByText('Use ao menos 8 caracteres.')).toBeVisible()
    await expect(form.getByText('As senhas não coincidem.')).toBeVisible()
    await expect(f('password')).toBeFocused() // foco no primeiro campo inválido
    // conflito de cadastro vindo da API
    await f('username').fill('lucas'); await f('email').fill(LUCAS.email); await f('password').fill('Senha@999'); await f('confirm').fill('Senha@999')
    await form.getByRole('button', { name: 'Criar conta' }).click()
    await expect(form.getByText('Este e-mail já está cadastrado.')).toBeVisible()
    await expect(f('email')).toHaveAttribute('aria-invalid', 'true')
    // sucesso
    await f('username').fill('novo.usuario'); await f('email').fill('novo@kurio.dev')
    await form.getByRole('button', { name: 'Criar conta' }).click()
    await expect(page).toHaveURL(RAIZ)
    expect(await token(page)).toMatch(/^tok_u3_/)
  })

  test('login: erro de credenciais, sucesso com retorno ao fluxo e bloqueio de redirecionamento aberto', async ({ app, page }) => {
    await app.open('/login?redirect=/perfil/carteiras')
    const form = page.getByRole('form', { name: 'Entrar' })
    await form.locator('input[name="email"]').fill(LUCAS.email)
    await form.locator('input[name="password"]').fill('errada123')
    await form.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible()
    expect(await token(page)).toBeNull()
    await form.locator('input[name="password"]').fill(LUCAS.password)
    await form.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/perfil\/carteiras$/) // volta ao fluxo anterior
    await expect(page.getByRole('heading', { name: 'Carteira principal' })).toBeVisible()
  })

  test('redirect para site externo é ignorado', async ({ app, page }) => {
    await app.login(LUCAS, '//evil.example')
    await expect(page).toHaveURL(/localhost:\d+\/$/)
  })

  test('quem já está autenticado não vê o login', async ({ app, page }) => {
    await app.open('/'); await app.loginAs()
    await page.goto('/login'); await app.ready()
    await expect(page).toHaveURL(RAIZ)
  })

  test('sessão expirada: volta ao login guardando o destino e limpa a sessão', async ({ app, page }) => {
    await app.login(LUCAS)
    await expect(page).toHaveURL(RAIZ)
    await page.goto('/perfil'); await app.ready()
    await expect(page.locator('input[name="displayName"]')).toHaveValue(LUCAS.name)
    await app.expireSession()
    await page.getByRole('navigation', { name: 'Meu perfil' }).getByRole('link', { name: 'Carteiras' }).click()
    await expect(page).toHaveURL(/\/login\?redirect=/)
    expect(decodeURIComponent(app.param('redirect') ?? '')).toBe('/perfil/carteiras')
    await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible()
    expect(await token(page)).toBeNull()
    // entrar de novo retoma o destino
    const form = page.getByRole('form', { name: 'Entrar' })
    await form.locator('input[name="email"]').fill(LUCAS.email); await form.locator('input[name="password"]').fill(LUCAS.password)
    await form.getByRole('button', { name: 'Entrar' }).click()
    await expect(page).toHaveURL(/\/perfil\/carteiras$/)
  })

  test('logout e troca de usuário não vazam dados privados (favoritos)', async ({ app, page }) => {
    await app.login(LUCAS)
    await expect(page.getByRole('article').first()).toBeVisible()
    const coracao = () => page.getByRole('button', { name: /favoritos: Emerald Ape #042/ })
    await coracao().first().click()
    await expect(coracao().first()).toHaveAttribute('aria-pressed', 'true')
    // sair pelo menu do perfil
    await page.goto('/perfil'); await app.ready()
    await page.getByRole('navigation', { name: 'Meu perfil' }).getByRole('button', { name: 'Sair' }).click()
    await expect(page).toHaveURL(RAIZ)
    await expect.poll(() => token(page)).toBeNull()
    // outro usuário na mesma aba
    await app.login(ANA)
    await expect(page.getByRole('article').first()).toBeVisible()
    await expect(coracao().first()).toHaveAttribute('aria-pressed', 'false')
    await expect(coracao().first()).toHaveAccessibleName(/Adicionar aos favoritos/)
  })
})
