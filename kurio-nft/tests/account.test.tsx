import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db } from '@/mocks/db'
import { hashPassword } from '@/mocks/db'
import { loginAs, renderApp } from './helpers'

const lbl = (l: string) => new RegExp(`^${l}\\*?$`)
const main = () => within(screen.getByRole('main'))
const field = (l: string) => main().getByLabelText(lbl(l))
const clear = async (l: string) => userEvent.clear(field(l))
const replace = async (l: string, v: string) => { await clear(l); await userEvent.type(field(l), v) }
const save = () => userEvent.click(main().getByRole('button', { name: 'Salvar' }))

async function openProfile(email = 'lucas@kurio.dev', pwd = 'Senha@123') {
  await loginAs(email, pwd)
  const app = await renderApp('/perfil')
  await screen.findByDisplayValue(email === 'lucas@kurio.dev' ? 'Lucas Colecionador' : 'Ana Curadora', {}, { timeout: 4000 })
  return app
}

describe('Perfil: dados', () => {
  it('edita os dados e a alteração persiste (após recarregar a tela)', async () => {
    await openProfile()
    await replace('Nome de exibição', 'Lucas Novo'); await save()
    expect(await screen.findByText('Perfil atualizado.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(db.users[0].displayName).toBe('Lucas Novo')
    // "refresh": novo app, mesma sessão
    const { unmount } = await renderApp('/perfil')
    expect((await screen.findAllByDisplayValue('Lucas Novo', {}, { timeout: 4000 })).length).toBeGreaterThan(0)
    unmount()
  })

  it('valida campos obrigatórios com mensagens associadas e foca o primeiro erro', async () => {
    await openProfile()
    await clear('Nome de exibição'); await replace('E-mail', 'invalido'); await clear('Nome ENS')
    await save()
    expect(await screen.findByText('Informe o nome de exibição.')).toBeInTheDocument()
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(screen.getByText(/Informe o nome ENS/)).toBeInTheDocument()
    const first = field('Nome de exibição')
    expect(first).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(first).toHaveFocus())
    expect(db.users[0].displayName).toBe('Lucas Colecionador') // nada foi salvo
  })

  it('erro de conflito retornado pela API aparece no campo', async () => {
    await openProfile()
    await replace('E-mail', 'ana@kurio.dev'); await save()
    expect(await screen.findByText('Este e-mail já está em uso.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(field('E-mail')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('Perfil: senha', () => {
  it('senha atual errada e confirmação diferente geram erros por campo', async () => {
    await openProfile()
    await userEvent.type(field('Senha atual'), 'errada123')
    await userEvent.type(field('Nova senha'), 'NovaSenha1'); await userEvent.type(field('Confirmar nova senha'), 'Diferente1')
    await save()
    expect(await screen.findByText('As senhas não coincidem.')).toBeInTheDocument()
    await replace('Confirmar nova senha', 'NovaSenha1'); await save()
    expect(await screen.findByText('Senha atual incorreta.', {}, { timeout: 3000 })).toBeInTheDocument()
  })

  it('troca de senha com sucesso: nova senha vale e a antiga deixa de valer (guardada só em hash)', async () => {
    await openProfile()
    await userEvent.type(field('Senha atual'), 'Senha@123')
    await userEvent.type(field('Nova senha'), 'NovaSenha1'); await userEvent.type(field('Confirmar nova senha'), 'NovaSenha1')
    await save()
    expect(await screen.findByText('Perfil e senha atualizados.', {}, { timeout: 3000 })).toBeInTheDocument()
    const u = db.users[0]
    expect(u.passwordHash).toBe(await hashPassword('NovaSenha1', u.salt))
    expect(u.passwordHash).not.toBe(await hashPassword('Senha@123', u.salt))
    expect(field('Senha atual')).toHaveValue('') // campos de senha são limpos
  })
})

describe('Perfil: avatar', () => {
  const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' })

  it('envia, mostra e remove o avatar; rejeita tipo inválido', async () => {
    await openProfile()
    const input = screen.getByTestId('avatar-input')
    await userEvent.upload(input, new File(['x'], 'a.gif', { type: 'image/gif' }), { applyAccept: false })
    expect(await screen.findByText('Envie uma imagem PNG, JPG ou WebP.')).toBeInTheDocument()
    await userEvent.upload(input, png())
    await waitFor(() => expect(db.users[0].avatarUrl).toMatch(/^data:image\/png;base64,/), { timeout: 4000 })
    expect(await screen.findByAltText('Avatar de Lucas Colecionador')).toBeInTheDocument()
    await userEvent.click(main().getByRole('button', { name: 'Remover' }))
    await waitFor(() => expect(db.users[0].avatarUrl).toBeUndefined())
  })
})

describe('Carteiras', () => {
  const openWallets = async (email = 'lucas@kurio.dev', pwd = 'Senha@123') => {
    await loginAs(email, pwd)
    return renderApp('/perfil/carteiras')
  }
  const primary = () => within(screen.getByRole('form', { name: 'Carteira principal' }))

  it('carrega a carteira principal e a secundária do usuário', async () => {
    await openWallets()
    expect(await screen.findByDisplayValue('0xA91F0c7e2b94d1a65f38e07c4b19d2a85f6eE82C', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByDisplayValue('Reserva Polygon')).toBeInTheDocument()
  })

  it('valida endereço e campos obrigatórios; edição confirmada persiste', async () => {
    await openWallets()
    await screen.findByDisplayValue('Cofre principal', {}, { timeout: 4000 })
    const addr = primary().getByLabelText(lbl('Endereço da carteira'))
    await userEvent.clear(addr); await userEvent.type(addr, '0x123')
    await userEvent.click(primary().getByRole('button', { name: 'Salvar carteira' }))
    expect(await screen.findByText(/Endereço 0x inválido/)).toBeInTheDocument()
    expect(addr).toHaveAttribute('aria-invalid', 'true')
    await userEvent.clear(addr); await userEvent.type(addr, '0xA91F0c7e2b94d1a65f38e07c4b19d2a85f6eE82C')
    const nick = primary().getByLabelText(lbl('Apelido da carteira'))
    await userEvent.clear(nick); await userEvent.type(nick, 'Cofre novo')
    await userEvent.click(primary().getByRole('button', { name: 'Salvar carteira' }))
    expect(await screen.findByText('Carteira principal salva.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(db.wallets.u1.find((w) => w.kind === 'primary')!.nickname).toBe('Cofre novo')
  })

  it('usuário sem carteiras cadastra a principal e adiciona a secundária; endereço repetido é recusado pela API', async () => {
    await openWallets('ana@kurio.dev', 'Senha@456')
    await screen.findByText('Você ainda não adicionou uma carteira secundária.', {}, { timeout: 4000 })
    const fill = async (scope: ReturnType<typeof within>, addr: string) => {
      await userEvent.type(scope.getByLabelText(lbl('Nome de exibição')), 'Ana')
      await userEvent.type(scope.getByLabelText(lbl('Apelido da carteira')), 'Ana wallet')
      await userEvent.selectOptions(scope.getByLabelText(lbl('Rede')), 'Polygon')
      await userEvent.type(scope.getByLabelText(lbl('Nome do perfil')), 'Ana Curadora')
      await userEvent.type(scope.getByLabelText(lbl('Endereço da carteira')), addr)
      await userEvent.selectOptions(scope.getByLabelText(lbl('Tipo de carteira')), 'MetaMask')
      await userEvent.type(scope.getByLabelText(lbl('Código de indicação')), 'ANA-2026')
      await userEvent.type(scope.getByLabelText(lbl('E-mail')), 'ana@kurio.dev')
      await userEvent.type(scope.getByLabelText('Nome ENS (sufixo .eth)'), 'ana')
    }
    const A = '0x1111111111111111111111111111111111111111'
    await fill(primary(), A)
    await userEvent.click(primary().getByRole('button', { name: 'Salvar carteira' }))
    await waitFor(() => expect(db.wallets.u2).toHaveLength(1), { timeout: 4000 })
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
    const sec = within(await screen.findByRole('form', { name: 'Carteira secundária' }))
    await fill(sec, A) // mesmo endereço da principal
    await userEvent.click(sec.getByRole('button', { name: 'Salvar carteira' }))
    expect(await screen.findByText('Endereço já cadastrado.', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(db.wallets.u2).toHaveLength(1)
  })
})
