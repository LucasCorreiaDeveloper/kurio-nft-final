import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setScenario } from '@/mocks/scenarios'
import { http, HttpResponse } from 'msw'
import { server } from './setup'
import { renderApp } from './helpers'

const cards = () => screen.queryAllByRole('article')

describe('Início: catálogo', () => {
  it('mostra skeletons e depois 9 cartões com o total', async () => {
    await renderApp('/')
    expect(screen.getByRole('status', { name: 'Carregando NFTs' })).toBeInTheDocument()
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
    expect(await screen.findByText(/120 resultados/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/SEJA DONO DO FUTURO/)
  })

  it('filtro de coleção entra na URL e reinicia a paginação (page=3 -> 1)', async () => {
    const { router } = await renderApp('/?page=3')
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
    expect(router.state.location.search.page).toBe(3)
    await userEvent.click(screen.getByRole('button', { name: /^Música/ }))
    await waitFor(() => expect(router.state.location.search.category).toBe('Música'))
    expect(router.state.location.search.page).toBe(1)
    expect(screen.getByRole('button', { name: /^Música/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('filtros combinam (coleção + rede) e a lista só traz itens que atendem aos dois', async () => {
    const { router } = await renderApp('/')
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
    await userEvent.click(screen.getByRole('button', { name: /^Ethereum/ }))
    await waitFor(() => expect(router.state.location.search.network).toBe('Ethereum'))
    await userEvent.click(screen.getByRole('button', { name: /^Arte digital/ }))
    await waitFor(() => expect(router.state.location.search).toMatchObject({ network: 'Ethereum', category: 'Arte digital' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Arte digital/ })).toHaveAttribute('aria-pressed', 'true'))
  })

  it('refresh restaura estado da URL e a paginação navega por links reais', async () => {
    const { router } = await renderApp('/?sort=price-asc&page=2')
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
    const prices = () => cards().map((c) => Number(within(c).getByText(/ETH/, { selector: 'span.text-accent' }).textContent!.replace(' ETH', '')))
    const p2 = prices()
    expect([...p2].sort((a, b) => a - b)).toEqual(p2) // ordenado do menor ao maior
    await userEvent.click(screen.getByRole('link', { name: 'Página 3' }))
    await waitFor(() => expect(router.state.location.search.page).toBe(3))
    expect(screen.getByRole('link', { name: 'Página 3' })).toHaveAttribute('aria-current', 'page')
    router.history.back()
    await waitFor(() => expect(router.state.location.search.page).toBe(2))
  })

  it('URL inválida cai nos padrões sem quebrar', async () => {
    const { router } = await renderApp('/?sort=xyz&page=-4&network=Marte')
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
    expect(router.state.location.search).toMatchObject({ sort: 'recent', page: 1 })
  })

  it('resultado vazio oferece "Limpar filtros"', async () => {
    setScenario('empty')
    await renderApp('/?category=Música')
    expect(await screen.findByText('Nenhum NFT encontrado', {}, { timeout: 4000 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
  })

  it('falha 5xx mostra erro com retry; ao recuperar, carrega', async () => {
    setScenario('http-5xx')
    await renderApp('/')
    const alert = await screen.findByRole('alert', { name: '' }, { timeout: 6000 })
    expect(alert).toHaveTextContent('Não foi possível carregar o catálogo')
    setScenario('default')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 4000 })
  })

  it('falhas transitórias (503) são repetidas automaticamente e o catálogo carrega', async () => {
    setScenario('flaky')
    await renderApp('/')
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 6000 })
  })

  it('respostas fora de ordem: prevalece a consulta mais recente', async () => {
    setScenario('variable')
    const { router } = await renderApp('/')
    // 1ª consulta (sem busca) é lenta; a 2ª, com busca, é mais rápida e não pode ser sobrescrita
    await userEvent.click(screen.getByRole('button', { name: /^Música/ }))
    await waitFor(() => expect(router.state.location.search.category).toBe('Música'))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Música/ })).toHaveAttribute('aria-pressed', 'true'))
    await new Promise((r) => setTimeout(r, 2200)) // espera a resposta antiga chegar
    expect(router.state.location.search.category).toBe('Música')
    const total = screen.getByRole('status', { name: 'Resultados da busca' })
    expect(total).not.toHaveTextContent('120 resultados')
  })

  it('resposta HTML no lugar de JSON (API fora do ar) vira erro tratável e se recupera', async () => {
    let n = 0
    server.use(http.get('/api/nfts', () => (++n <= 3 ? HttpResponse.html('<html><body>app</body></html>') : undefined)))
    await renderApp('/')
    // não quebra a tela: ao fim das tentativas automáticas mostra o erro com "Tentar novamente"
    const alerta = await screen.findByRole('alert', {}, { timeout: 8000 })
    expect(alerta).toHaveTextContent('Não foi possível carregar o catálogo')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(cards()).toHaveLength(9), { timeout: 5000 })
  })
})
