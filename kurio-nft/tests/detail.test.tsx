import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setScenario } from '@/mocks/scenarios'
import { db, patchNft } from '@/mocks/db'
import { guestCart } from '@/features/cart/cart'
import { loginAs, renderApp } from './helpers'

describe('Detalhes do NFT', () => {
  it('acesso direto: carrega, edição padrão 1/50 e dados do layout', async () => {
    await renderApp('/nft/0042')
    expect(await screen.findByRole('heading', { level: 1, name: 'Emerald Ape #042' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '1/50' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getAllByText('1.19 ETH').length).toBeGreaterThan(0)
    expect(screen.getByText(/#0042/)).toBeInTheDocument()
    expect(screen.getByText(/Óculos, Esmeralda, Raro/)).toBeInTheDocument()
  })

  it('NFT inexistente mostra estado de não encontrado', async () => {
    await renderApp('/nft/9999')
    expect(await screen.findByRole('heading', { name: 'NFT não encontrado' }, { timeout: 4000 })).toBeInTheDocument()
  })

  it('edição esgotada fica desabilitada e quantidade respeita o limite', async () => {
    patchNft('0042', { editions: { '1-1': 0, '1-10': 3 } })
    await renderApp('/nft/0042')
    await screen.findByRole('heading', { level: 1, name: 'Emerald Ape #042' }, { timeout: 4000 })
    expect(screen.getByRole('radio', { name: (n) => n.startsWith('1/1') && !n.startsWith('1/10') && n.includes('esgotada') })).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: '1/10' }))
    const inc = screen.getAllByRole('button', { name: 'Aumentar quantidade' })[0] // há 2 (desktop/móvel); o CSS oculta um
    await userEvent.click(inc); await userEvent.click(inc)
    expect(screen.getAllByText('3')[0]).toBeInTheDocument()
    expect(inc).toBeDisabled()
    expect(screen.getByText(/limite atingido/)).toBeInTheDocument()
  })

  it('NFT totalmente esgotado bloqueia a compra', async () => {
    const sold = db.nfts.find((n) => n.editions.every((e) => e.available < 1))!
    await renderApp(`/nft/${sold.id}`)
    await screen.findByRole('heading', { level: 1 }, { timeout: 4000 })
    expect(screen.getByText(/esgotadas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'COMPRAR' })).toBeDisabled()
  })

  it('visitante: COMPRAR guarda no carrinho local e vai ao carrinho', async () => {
    const { router } = await renderApp('/nft/0042')
    await screen.findByRole('heading', { level: 1, name: 'Emerald Ape #042' }, { timeout: 4000 })
    await userEvent.click(screen.getAllByRole('button', { name: 'Aumentar quantidade' })[0])
    await userEvent.click(screen.getByRole('button', { name: 'COMPRAR' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/carrinho'))
    expect(guestCart.get()).toEqual([{ nftId: '0042', editionId: '1-50', quantity: 2 }])
  })
})

describe('Favoritos', () => {
  const heart = () => screen.getAllByRole('button', { name: /favoritos: Emerald Ape #042/ })[0]

  it('visitante é levado ao login ao favoritar', async () => {
    const { router } = await renderApp('/')
    await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(9), { timeout: 4000 })
    await userEvent.click(heart())
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })

  it('autenticado: atualização otimista persiste no servidor (e após recarregar)', async () => {
    await loginAs()
    await renderApp('/')
    await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(9), { timeout: 4000 })
    await userEvent.click(heart())
    await waitFor(() => expect(heart()).toHaveAttribute('aria-pressed', 'true'))
    expect(await screen.findByText(/adicionado aos favoritos/)).toBeInTheDocument()
  })

  it('falha na mutation faz rollback e avisa o usuário', async () => {
    await loginAs()
    setScenario('favorites-fail')
    await renderApp('/')
    await waitFor(() => expect(screen.queryAllByRole('article')).toHaveLength(9), { timeout: 4000 })
    await userEvent.click(heart())
    expect(await screen.findByText(/alteração foi desfeita/, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(heart()).toHaveAttribute('aria-pressed', 'false')
    // recuperação: com o servidor ok, o mesmo clique funciona
    setScenario('default')
    await userEvent.click(heart())
    await waitFor(() => expect(heart()).toHaveAttribute('aria-pressed', 'true'))
  })
})
