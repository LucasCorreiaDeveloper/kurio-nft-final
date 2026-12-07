import { afterEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setHttpTimeout } from '@/api/client'
import { db, patchNft } from '@/mocks/db'
import { setScenario, setSettleMs } from '@/mocks/scenarios'
import { loginAs, renderApp } from './helpers'

const lbl = (l: string) => new RegExp(`^${l}\\*?$`)
const T = { timeout: 10000 }
const form = () => within(screen.getByRole('form', { name: 'Pagamento' }))
const field = (l: string) => form().getByLabelText(lbl(l))
const items = () => [{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }]

async function openCheckout(cart = items()) {
  await loginAs()
  db.carts.u1 = cart
  const app = await renderApp('/pagamento')
  await screen.findByRole('form', { name: 'Pagamento' }, T)
  await waitFor(() => expect(within(screen.getByRole('form', { name: 'Pagamento' })).getByTestId('quote-total')).toBeInTheDocument(), T)
  await waitFor(() => expect(form().getByRole('button', { name: 'Confirmar compra' })).toBeEnabled(), T)
  return app
}
const connect = async () => { await userEvent.click(form().getByRole('button', { name: /^Conectar/ })); await form().findByText('conectada', { selector: 'strong' }, T) }
const confirm = () => userEvent.click(form().getByRole('button', { name: 'Confirmar compra' }))
const dialog = async () => within(await screen.findByRole('dialog', {}, T))
/** abre a revisão e espera a revalidação terminar */
async function review() {
  await connect(); await confirm()
  const d = await dialog()
  await waitFor(() => expect(d.getByRole('button', { name: /^Confirmar/ })).toBeEnabled(), T)
  return d
}

afterEach(() => setHttpTimeout(8000))

describe('Pagamento: formulário e carteira', () => {
  it('valida campos obrigatórios, associa erros e foca o primeiro inválido', async () => {
    await openCheckout()
    await userEvent.clear(field('Nome de exibição')); await userEvent.clear(field('E-mail')); await userEvent.type(field('E-mail'), 'ruim')
    await confirm()
    expect(await screen.findByText('Informe o nome de exibição.')).toBeInTheDocument()
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
    await waitFor(() => expect(field('Nome de exibição')).toHaveFocus())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exige carteira conectada antes da revisão', async () => {
    await openCheckout()
    await confirm()
    expect(await screen.findByText('Conecte a carteira para confirmar a compra.')).toBeInTheDocument()
    expect(form().getByRole('button', { name: /^Conectar/ })).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('simula recusa, conexão e desconexão', async () => {
    await openCheckout()
    setScenario('wallet-refused')
    await userEvent.click(form().getByRole('button', { name: /^Conectar/ }))
    expect(await screen.findByText('A carteira recusou a conexão.', {}, T)).toBeInTheDocument()
    expect(form().getByText('Carteira desconectada')).toBeInTheDocument()
    setScenario('default')
    await connect()
    await userEvent.click(form().getByRole('button', { name: 'Desconectar' }))
    expect(await form().findByText('Carteira desconectada', {}, T)).toBeInTheDocument()
  })

  it('trocar a carteira usada atualiza endereço e rede e exige reconectar', async () => {
    await openCheckout()
    await connect()
    await userEvent.click(form().getByLabelText('Usar outra carteira?'))
    await userEvent.click(form().getByRole('radio', { name: /Reserva/ }))
    expect(form().getByDisplayValue('0x7B3d9e12c4a85f06b7d3e91a2c48f05b6d7e93a1')).toBeInTheDocument()
    expect(form().getByLabelText(lbl('Rede'))).toHaveValue('Polygon')
    expect(form().getByText('Carteira desconectada')).toBeInTheDocument()
  })
})

describe('Pagamento: pedido', () => {
  it('compra completa: revisão → pendente (sem confirmação) → confirmado com recibo; carrinho esvaziado', async () => {
    const { router } = await openCheckout()
    const d = await review()
    expect(d.getByText('Revise seu pedido')).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\/ord_/), T)
    // pendente: a confirmação NÃO aparece
    expect(await screen.findByText('Aguardando confirmação da rede', {}, T)).toBeInTheDocument()
    expect(screen.queryByText('Seus NFTs agora estão na sua carteira')).not.toBeInTheDocument()
    // confirmado
    expect(await screen.findByText('Seus NFTs agora estão na sua carteira', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.getAllByText('3.786 ETH', { exact: false, selector: 'dd' }).length).toBeGreaterThanOrEqual(2) // cabeçalho do recibo + total
    expect(screen.getByText(/Transação confirmada na Ethereum/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ver no Etherscan/ })).toHaveAttribute('href', expect.stringContaining('etherscan.io/tx/0x'))
    expect(db.orders).toHaveLength(1)
    expect(db.carts.u1).toEqual([])
  }, 25000)

  it('após confirmar, remove só os itens e quantidades comprados', async () => {
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    db.carts.u1.push({ nftId: '0042', editionId: '1-50', quantity: 1 }, { nftId: '0207', editionId: '1-50', quantity: 3 }) // adicionados enquanto pendente
    await screen.findByText('Seus NFTs agora estão na sua carteira', {}, { timeout: 9000 })
    expect(db.carts.u1).toEqual([{ nftId: '0042', editionId: '1-50', quantity: 1 }, { nftId: '0207', editionId: '1-50', quantity: 3 }].map((i) => i)) // 0042 tinha 2+1=3, comprou 2
  }, 25000)

  it('pagamento recusado: estado terminal, sem recibo, itens preservados', async () => {
    setScenario('payment-rejected')
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    expect(await screen.findByText('Pagamento recusado', {}, { timeout: 9000 })).toBeInTheDocument()
    expect(screen.queryByText('Seus NFTs agora estão na sua carteira')).not.toBeInTheDocument()
    expect(db.carts.u1).toHaveLength(2)
    expect(db.orders[0].status).toBe('rejected')
  }, 25000)

  it('preço muda durante a compra: mostra as mudanças e exige nova confirmação', async () => {
    setScenario('price-changed')
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    expect(await d.findByText('Os valores mudaram. Revise e confirme novamente.', {}, T)).toBeInTheDocument()
    expect(d.getByText(/O preço de Emerald Ape #042 mudou de 1.19 ETH para 1.29 ETH/)).toBeInTheDocument()
    expect(db.orders).toHaveLength(0) // nada foi criado com a cotação desatualizada
    expect(router.state.location.pathname).toBe('/pagamento')
    await userEvent.click(d.getByRole('button', { name: 'Confirmar com os novos valores' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    expect(db.orders).toHaveLength(1)
    expect(db.orders[0].snapshot.lines[0].unitPrice).toBe('1.29')
  }, 25000)

  it('edição esgotada durante a compra bloqueia o pedido com mensagem', async () => {
    setScenario('sold-out')
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    expect(await d.findByText(/Uma edição do carrinho esgotou/, {}, T)).toBeInTheDocument()
    expect(d.getByText('Há itens indisponíveis.')).toBeInTheDocument()
    expect(d.getByRole('link', { name: 'Ajustar carrinho' })).toBeInTheDocument() // não oferece reconfirmar sem estoque
    expect(db.orders).toHaveLength(0)
    expect(router.state.location.pathname).toBe('/pagamento')
  }, 25000)

  it('clique repetido cria um único pedido', async () => {
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.dblClick(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    expect(db.orders).toHaveLength(1)
  }, 25000)

  it('timeout após criar o pedido: reenviar recupera o MESMO pedido (idempotência)', async () => {
    setScenario('timeout-after-create')
    const { router } = await openCheckout()
    const d = await review()
    setHttpTimeout(400) // só o envio precisa do timeout curto
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    expect(await d.findByText(/Não recebemos a resposta do servidor/, {}, T)).toBeInTheDocument()
    expect(db.orders).toHaveLength(1) // o servidor criou
    await userEvent.click(d.getByRole('button', { name: 'Verificar pedido' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/pedido/${db.orders[0].id}`), T)
    expect(db.orders).toHaveLength(1) // nenhuma segunda compra
  }, 25000)

  it('pedido pendente sobrevive a refresh: /pagamento bloqueia novo pedido e /pedido recupera o estado', async () => {
    setSettleMs(600_000) // mantém o pedido pendente durante o teste (sem depender do relógio)
    const { router, unmount } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/pedido\//), T)
    const id = db.orders[0].id
    unmount() // "refresh"
    const again = await renderApp('/pagamento')
    expect(await screen.findByText('Você tem um pedido aguardando confirmação.', {}, T)).toBeInTheDocument()
    expect(within(screen.getByRole('form', { name: 'Pagamento' })).getByRole('button', { name: 'Confirmar compra' })).toBeDisabled()
    again.unmount()
    await renderApp(`/pedido/${id}`)
    expect(await screen.findByText('Aguardando confirmação da rede', {}, T)).toBeInTheDocument()
    expect(screen.queryByText('Seus NFTs agora estão na sua carteira')).not.toBeInTheDocument()
    expect(db.orders).toHaveLength(1)
  }, 25000)

  it('o recibo é um snapshot: mudar o catálogo depois não altera os valores', async () => {
    const { router } = await openCheckout()
    const d = await review()
    await userEvent.click(d.getByRole('button', { name: 'Confirmar e enviar' }))
    await screen.findByText('Seus NFTs agora estão na sua carteira', {}, { timeout: 9000 })
    const id = router.state.location.pathname.split('/').pop()!
    patchNft('0042', { price: '9.99' }); patchNft('0314', { price: '8.88' })
    const { unmount } = await renderApp(`/pedido/${id}`)
    expect(await screen.findByText('Seus NFTs agora estão na sua carteira', {}, T)).toBeInTheDocument()
    expect(screen.getAllByText('3.786 ETH', { exact: false, selector: 'dd' }).length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('2.38 ETH').length).toBeGreaterThan(0)
    unmount()
  }, 30000)

  it('sessão expira durante o checkout: volta ao login e retoma o pagamento com os dados preenchidos', async () => {
    const { router } = await openCheckout()
    await userEvent.type(form().getByLabelText('Observação do colecionador (opcional)'), 'entregar na carteira de reserva')
    db.expiredTokens.push(...Object.keys(db.sessions))
    await userEvent.click(form().getByRole('button', { name: /^Conectar/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'), T)
    expect(router.state.location.search.redirect).toBe('/pagamento')
    const login = within(await screen.findByRole('form', { name: 'Entrar' }, T)) // a tela de login carrega sob demanda
    await userEvent.type(login.getByLabelText(lbl('E-mail')), 'lucas@kurio.dev'); await userEvent.type(login.getByLabelText(lbl('Senha')), 'Senha@123')
    await userEvent.click(login.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/pagamento'), T)
    expect(await screen.findByDisplayValue('entregar na carteira de reserva', {}, T)).toBeInTheDocument()
  }, 25000)
})
