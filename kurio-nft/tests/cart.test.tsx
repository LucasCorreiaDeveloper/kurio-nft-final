import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { db, patchNft } from '@/mocks/db'
import { guestCart } from '@/features/cart/cart'
import { couponStore } from '@/features/cart/coupon'
import { loginAs, renderApp } from './helpers'

const total = () => screen.findByTestId('quote-total')
const summary = () => within(screen.getByRole('complementary', { name: 'Resumo da carteira' }))
const rows = () => within(screen.getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem')
const addGuest = () => guestCart.set([{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }])

describe('Carrinho: visitante', () => {
  it('estado vazio com atalho para explorar', async () => {
    await renderApp('/carrinho')
    expect(await screen.findByText('Seu carrinho está vazio')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Explorar NFTs' })).toBeInTheDocument()
  })

  it('mostra itens e valores exatamente como a cotação da API (precisão decimal)', async () => {
    addGuest()
    await renderApp('/carrinho')
    expect((await total()).textContent).toBe('3.786 ETH') // 2×1.19 + 1×1.39 + taxa 0.016
    expect(rows()).toHaveLength(2)
    expect(within(summary().getByText('Subtotal').closest('div')!).getByText('3.77 ETH')).toBeInTheDocument()
    expect(summary().getByText('Taxa estimada')).toBeInTheDocument()
  })

  it('altera quantidade (limite da edição), remove item e persiste após refresh', async () => {
    addGuest()
    const { unmount } = await renderApp('/carrinho')
    await total()
    await userEvent.click(await screen.findByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }))
    await waitFor(() => expect(guestCart.get()[0].quantity).toBe(3), { timeout: 4000 })
    await waitFor(async () => expect((await total()).textContent).toBe('4.976 ETH'))
    // Violet Nomad na edição 1/50 tem estoque; força limite baixo
    patchNft('0314', { editions: { '1-50': 1 } })
    unmount()
    await renderApp('/carrinho') // "refresh"
    await total()
    expect(rows()).toHaveLength(2)
    expect(await screen.findByRole('button', { name: 'Aumentar quantidade de Violet Nomad #314' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Remover Violet Nomad #314' }))
    await waitFor(() => expect(guestCart.get()).toHaveLength(1), { timeout: 4000 })
    await waitFor(() => expect(rows()).toHaveLength(1), { timeout: 4000 })
  })

  it('cupom válido aplica desconto; expirado e inválido mostram erro e não ficam aplicados', async () => {
    addGuest()
    await renderApp('/carrinho')
    await total()
    const input = screen.getByLabelText('Código promocional')
    await userEvent.type(input, 'EXPIRADO20'); await userEvent.click(summary().getByRole('button', { name: 'Aplicar' }))
    expect(await screen.findByText('Este cupom expirou.')).toBeInTheDocument()
    expect(couponStore.get()).toBeNull()
    await userEvent.clear(input); await userEvent.type(input, 'XYZ'); await userEvent.click(summary().getByRole('button', { name: 'Aplicar' }))
    expect(await screen.findByText(/Cupom inválido/)).toBeInTheDocument()
    await userEvent.clear(input); await userEvent.type(input, 'lancamento10'); await userEvent.click(summary().getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(couponStore.get()).toBe('LANCAMENTO10'), { timeout: 4000 })
    await waitFor(async () => expect((await total()).textContent).toBe('3.409 ETH')) // 3.77 − 0.377 + 0.016
  })

  it('aviso de preço alterado enquanto o carrinho está aberto', async () => {
    addGuest()
    const { queryClient } = await renderApp('/carrinho')
    await total()
    patchNft('0042', { price: '1.29' })
    await queryClient.invalidateQueries({ queryKey: ['quote'] }) // o Socket.IO fará isso na Etapa 6
    expect(await screen.findByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.29 ETH/)).toBeInTheDocument()
  })

  it('"Conectar e finalizar" leva visitante ao login com retorno ao pagamento', async () => {
    addGuest()
    const { router } = await renderApp('/carrinho')
    await total()
    // só habilita depois de confirmar o estoque de cada item (detalhes do NFT carregados)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Conectar e finalizar' })).toBeEnabled(), { timeout: 5000 })
    await userEvent.click(screen.getByRole('button', { name: 'Conectar e finalizar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'), { timeout: 4000 })
    expect(router.state.location.search.redirect).toBe('/pagamento')
  })
})

describe('Carrinho: autenticado', () => {
  it('persiste no servidor, aplica otimista e reverte com aviso quando o estoque não cobre', async () => {
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-10', quantity: 1 }]
    patchNft('0042', { editions: { '1-10': 2 } })
    const { router } = await renderApp('/carrinho')
    await total()
    await userEvent.click(await screen.findByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }))
    await waitFor(() => expect(db.carts.u1[0].quantity).toBe(2), { timeout: 4000 })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' })).toBeDisabled(), { timeout: 4000 })
    // estoque cai para 1 por fora; a API recusa e a UI volta ao valor do servidor
    patchNft('0042', { editions: { '1-10': 1 } })
    await userEvent.click(screen.getByRole('button', { name: 'Diminuir quantidade de Emerald Ape #042' }))
    await waitFor(() => expect(db.carts.u1[0].quantity).toBe(1), { timeout: 4000 })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Conectar e finalizar' })).toBeEnabled(), { timeout: 4000 })
    await userEvent.click(screen.getByRole('button', { name: 'Conectar e finalizar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/pagamento'), { timeout: 4000 })
  })

  it('regressão: com sessão carregando, o usuário nunca vê nem altera o carrinho de visitante', async () => {
    guestCart.set([{ nftId: '0314', editionId: '1-50', quantity: 1 }]) // resto de um visitante neste aparelho
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-10', quantity: 1 }]
    await renderApp('/carrinho')
    expect(screen.queryByText('Violet Nomad #314')).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Emerald Ape #042' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Violet Nomad #314' })).not.toBeInTheDocument()
    expect(guestCart.get()).toHaveLength(1) // intacto
  })

  it('item acima do estoque bloqueia a finalização com mensagem', async () => {
    await loginAs()
    db.carts.u1 = [{ nftId: '0042', editionId: '1-10', quantity: 3 }]
    patchNft('0042', { editions: { '1-10': 2 } })
    await renderApp('/carrinho')
    expect(await screen.findByText(/Só restam 2 unidades/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conectar e finalizar' })).toBeDisabled()
  })
})
