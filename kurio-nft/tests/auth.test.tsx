import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/mocks/db'
import { tokenStore } from '@/api/client'
import { guestCart } from '@/features/cart/cart'
import { renderApp } from './helpers'

/** Rótulos têm `*` de obrigatório: casa o texto exato com asterisco opcional. */
const lbl = (l: string) => new RegExp(`^${l}\\*?$`)
const form = () => within(screen.getByRole('form'))
const field = (label: string) => form().getByLabelText(lbl(label))
const type = async (label: string, text: string) => userEvent.type(field(label), text)
const fillLogin = async (email: string, pwd: string) => { await type('E-mail', email); await type('Senha', pwd) }
const submitLogin = () => userEvent.click(form().getByRole('button', { name: 'Entrar' }))

describe('Login', () => {
  it('valida campos com erro associado (aria-invalid/describedby) e foca o primeiro inválido', async () => {
    await renderApp('/login')
    await submitLogin()
    const email = field('E-mail')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    const msg = document.getElementById(email.getAttribute('aria-describedby')!)
    expect(msg).toHaveTextContent('Informe um e-mail válido.')
    await waitFor(() => expect(email).toHaveFocus())
  })

  it('credenciais erradas mostram alerta e mantêm a tela', async () => {
    const { router } = await renderApp('/login')
    await fillLogin('lucas@kurio.dev', 'errada123'); await submitLogin()
    expect(await screen.findByText('E-mail ou senha incorretos.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(tokenStore.get()).toBeNull()
  })

  it('login ok volta ao fluxo anterior (redirect) e guarda a sessão', async () => {
    const { router } = await renderApp('/login?redirect=/perfil/carteiras')
    await fillLogin('lucas@kurio.dev', 'Senha@123'); await submitLogin()
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfil/carteiras'), { timeout: 4000 })
    expect(tokenStore.get()).toMatch(/^tok_u1_/)
  })

  it('bloqueia redirecionamento aberto (//site-externo)', async () => {
    const { router } = await renderApp('/login?redirect=//evil.example')
    await fillLogin('lucas@kurio.dev', 'Senha@123'); await submitLogin()
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 4000 })
  })

  it('clique duplo envia uma única requisição de login', async () => {
    await renderApp('/login')
    await fillLogin('lucas@kurio.dev', 'Senha@123')
    const before = Object.keys(db.sessions).length
    const btn = form().getByRole('button', { name: 'Entrar' })
    await userEvent.dblClick(btn)
    await waitFor(() => expect(tokenStore.get()).not.toBeNull(), { timeout: 4000 })
    expect(Object.keys(db.sessions).length - before).toBe(1)
  })

  it('itens do carrinho do visitante são fundidos ao autenticar', async () => {
    guestCart.set([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
    await renderApp('/login')
    await fillLogin('lucas@kurio.dev', 'Senha@123'); await submitLogin()
    await waitFor(() => expect(guestCart.get()).toEqual([]), { timeout: 4000 })
    expect(db.carts.u1).toEqual([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
  })

  it('rota privada sem sessão redireciona ao login e retoma o destino depois', async () => {
    const { router } = await renderApp('/perfil')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search.redirect).toBe('/perfil')
    await fillLogin('lucas@kurio.dev', 'Senha@123'); await submitLogin()
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfil'), { timeout: 4000 })
    expect(await screen.findByDisplayValue('Lucas Colecionador')).toBeInTheDocument()
  })

  it('quem já está autenticado não vê o login', async () => {
    tokenStore.set('tok_x')
    const { router } = await renderApp('/login')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('Cadastro', () => {
  it('valida no cliente (senha fraca, confirmação diferente)', async () => {
    await renderApp('/cadastro')
    await type('Nome de usuário', 'novo.usuario'); await type('E-mail', 'novo@kurio.dev')
    await type('Senha', 'abc'); await type('Confirmar senha', 'xyz')
    await userEvent.click(form().getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Use ao menos 8 caracteres.')).toBeInTheDocument()
    expect(screen.getByText('As senhas não coincidem.')).toBeInTheDocument()
  })

  it('conflito de e-mail/usuário vem da API e aparece no campo', async () => {
    await renderApp('/cadastro')
    await type('Nome de usuário', 'lucas'); await type('E-mail', 'lucas@kurio.dev')
    await type('Senha', 'Senha@999'); await type('Confirmar senha', 'Senha@999')
    await userEvent.click(form().getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByText('Este e-mail já está cadastrado.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByText('Este nome de usuário já existe.')).toBeInTheDocument()
    expect(field('E-mail')).toHaveAttribute('aria-invalid', 'true')
  })

  it('cadastro válido cria a conta e já entra', async () => {
    const { router } = await renderApp('/cadastro')
    await type('Nome de usuário', 'novo.usuario'); await type('E-mail', 'novo@kurio.dev')
    await type('Senha', 'Senha@999'); await type('Confirmar senha', 'Senha@999')
    await userEvent.click(form().getByRole('button', { name: 'Criar conta' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'), { timeout: 4000 })
    expect(tokenStore.get()).toMatch(/^tok_u3_/)
    expect(db.users.some((u) => u.email === 'novo@kurio.dev' && u.passwordHash.length === 64)).toBe(true) // senha só em hash
  })
})

describe('Sessão', () => {
  it('sessão expirada leva ao login com o destino guardado e limpa dados privados', async () => {
    await (await import('./helpers')).loginAs()
    const { router, queryClient } = await renderApp('/perfil')
    expect(await screen.findByDisplayValue('Lucas Colecionador', {}, { timeout: 4000 })).toBeInTheDocument()
    db.expiredTokens.push(...Object.keys(db.sessions))
    await queryClient.fetchQuery({ queryKey: ['wallets', 'u1'], queryFn: async () => (await import('@/api/client')).http.get('/wallets') }).catch(() => undefined)
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'), { timeout: 4000 })
    expect(router.state.location.search.redirect).toBe('/perfil')
    expect(tokenStore.get()).toBeNull()
    expect(queryClient.getQueryData(['wallets', 'u1'])).toBeUndefined()
  })

  it('logout e troca de usuário não vazam favoritos em cache', async () => {
    await (await import('./helpers')).loginAs()
    const { queryClient } = await renderApp('/')
    await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(9), { timeout: 4000 })
    await userEvent.click(screen.getAllByRole('button', { name: /Adicionar aos favoritos: Emerald Ape #042/ })[0])
    await waitFor(() => expect(queryClient.getQueryData(['favorites', 'u1'])).toEqual(['0042']))
    await userEvent.click(screen.getAllByRole('button', { name: 'Sair' })[0])
    await waitFor(() => expect(tokenStore.get()).toBeNull())
    expect(queryClient.getQueryData(['favorites', 'u1'])).toBeUndefined()
    expect(queryClient.getQueryData(['cart', 'u1'])).toBeUndefined()
  })
})

describe('Login em diálogo (desktop)', () => {
  it('abre como diálogo, prende o foco e fecha com Esc', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: /min-width/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) as MediaQueryList)
    const { router } = await renderApp('/login')
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveAccessibleName(/Entrar/)
    expect(dialog.contains(document.activeElement)).toBe(true)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    mm.mockRestore()
  })
})
