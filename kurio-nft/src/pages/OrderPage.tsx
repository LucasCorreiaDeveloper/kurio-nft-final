import { useEffect, useRef } from 'react'
import { Link, getRouteApi } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { ApiError } from '@/api/client'
import { clearAttempt, pendingOrderKey, useOrder } from '@/api/orders'
import type { Order } from '@/api/types'
import { useUserId } from '@/auth/session'
import { couponStore } from '@/features/cart/coupon'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { explorerName, explorerUrl, formatDate, shortHash } from '@/lib/format'
import { formatEth } from '@/lib/money'

const route = getRouteApi('/pedido/$orderId')

const ThankYou = () => (
  <svg viewBox="0 0 64 64" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden className="text-accent mx-auto">
    <path d="M10 28 32 46 54 28V54H10z" /><path d="M10 54 26 40M54 54 38 40" /><path d="M16 30V14a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v16" />
    <text x="32" y="22" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" stroke="none">THANK</text><text x="32" y="31" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" stroke="none">YOU</text>
  </svg>
)

/** Recibo = snapshot do pedido: nada aqui lê o catálogo, então alterações posteriores não mudam os valores. */
function Receipt({ order }: { order: Order }) {
  const s = order.snapshot
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => head.current?.focus(), [])
  return (
    <article aria-labelledby="recibo" className="bg-surface relative mx-auto mt-6 w-full max-w-[720px] pb-0 md:mt-12">
      <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} aria-label="Fechar e voltar ao início" className="text-accent absolute right-4 top-4"><X size={18} aria-hidden /></Link>
      <div className="px-6 pb-6 pt-8 text-center">
        <ThankYou />
        <h1 id="recibo" ref={head} tabIndex={-1} className="text-accent mt-3 text-lg font-bold outline-none">Seus NFTs agora estão na sua carteira</h1>
      </div>
      <dl className="border-line grid grid-cols-2 gap-y-3 border-y px-6 py-4 text-sm md:grid-cols-4 md:divide-x md:divide-accent-strong">
        <div className="md:pr-4"><dt className="font-bold">ID da transação</dt><dd className="text-muted" title={order.txHash}>{shortHash(order.txHash ?? '')}</dd></div>
        <div className="md:px-4"><dt className="text-muted">Data</dt><dd className="text-muted">{formatDate(order.createdAt)}</dd></div>
        <div className="md:px-4"><dt className="text-muted">Total</dt><dd className="text-muted">{formatEth(s.total, 3)}</dd></div>
        <div className="md:pl-4"><dt className="font-bold">Carteira</dt><dd className="text-muted">{order.provider}</dd></div>
      </dl>
      <div className="px-6 py-6">
        <h2 className="text-base font-bold">Detalhes da transação</h2>
        <table className="mt-3 w-full text-sm">
          <caption className="sr-only">Itens comprados</caption>
          <thead><tr className="border-line border-b text-left"><th scope="col" className="pb-2 font-bold">NFTs</th><th scope="col" className="pb-2 text-center font-bold">Edições</th><th scope="col" className="pb-2 text-right font-bold">Subtotal</th></tr></thead>
          <tbody>
            {s.lines.map((l, i) => {
              const it = s.items[i]
              return (
                <tr key={`${l.nftId}-${l.editionId}`}>
                  <td className="py-2"><span className="flex items-center gap-3"><img src={it.image} alt="" width={96} height={96} className="size-12 rounded-md object-cover" /><span><strong className="block">{it.name}</strong><span className="text-muted text-xs">ID do token: #{it.tokenId}</span></span></span></td>
                  <td className="text-muted text-center">(x {l.quantity})</td>
                  <td className="text-accent text-right font-bold">{formatEth(l.subtotal)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <dl className="mt-4 space-y-1 text-sm">
          {s.coupon?.valid && <div className="flex justify-between"><dt>Desconto ({s.coupon.code})</dt><dd>(-) {formatEth(s.discount)}</dd></div>}
          <div className="flex justify-between"><dt>Taxa de rede</dt><dd>{formatEth(s.networkFee, 3)}</dd></div>
          <div className="border-line flex justify-between border-t pt-2 text-base font-bold"><dt>Total</dt><dd className="text-accent">{formatEth(s.total, 3)}</dd></div>
        </dl>
        <p className="text-muted mx-auto mt-5 max-w-[520px] text-center text-sm">Transação confirmada na {order.network}. A propriedade foi transferida para sua carteira conectada e registrada na rede.</p>
        <div className="mt-5 text-center">
          <Button asChild><a href={explorerUrl(order.network, order.txHash ?? '')} target="_blank" rel="noopener noreferrer">Ver no {explorerName(order.network)}<span className="sr-only"> (abre em nova aba; referência simulada)</span></a></Button>
        </div>
      </div>
      <div className="bg-accent h-3" />
    </article>
  )
}

export function OrderPage() {
  useDocumentTitle('Pedido')
  const { orderId } = route.useParams()
  const qc = useQueryClient()
  const uid = useUserId()
  const { data: order, error, isPending, isFetching, refetch } = useOrder(orderId)
  const status = order?.status

  // pedido confirmado: carrinho, estoque e rascunhos refletem o que foi comprado (o servidor remove só os itens/quantidades comprados)
  useEffect(() => {
    if (status === 'confirmed' || status === 'rejected') void qc.invalidateQueries({ queryKey: pendingOrderKey(uid) })
    if (status === 'confirmed') {
      void qc.invalidateQueries({ queryKey: ['cart'] }); void qc.invalidateQueries({ queryKey: ['quote'] }); void qc.invalidateQueries({ queryKey: ['nfts'] })
      couponStore.set(null); clearAttempt()
      try { sessionStorage.removeItem('kurio.checkout') } catch { /* noop */ }
    }
  }, [status]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending && !error) return <div role="status" aria-label="Carregando pedido" className="mx-auto mt-12 min-h-dvh max-w-[720px] space-y-4 px-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>
  if (error instanceof ApiError && error.status === 404) {
    return <div className="px-4 py-20 text-center"><h1 className="text-xl font-bold">Pedido não encontrado</h1><Button asChild className="mt-6"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }}>Voltar ao início</Link></Button></div>
  }
  if (!order) {
    return <div role="alert" className="px-4 py-20 text-center"><h1 className="text-xl font-bold">Não foi possível carregar o pedido</h1><p className="text-muted mt-2 text-sm">{error instanceof Error ? error.message : 'Tente novamente.'}</p><Button className="mt-6" onClick={() => void refetch()}>Tentar novamente</Button></div>
  }

  if (order.status === 'confirmed') return <Receipt order={order} />

  if (order.status === 'rejected') {
    return (
      <div className="bg-surface mx-auto mt-12 max-w-[560px] rounded-md p-8 text-center">
        <h1 className="text-danger text-xl font-bold">Pagamento recusado</h1>
        <p className="mt-3 text-sm">{order.rejectionReason ?? 'A carteira recusou o pagamento.'}</p>
        <p className="text-muted mt-2 text-sm">Nenhuma cobrança foi feita e seus itens continuam no carrinho.</p>
        <div className="mt-6 flex justify-center gap-3"><Button asChild><Link to="/pagamento">Voltar ao pagamento</Link></Button><Button asChild variant="outline"><Link to="/carrinho">Ver carrinho</Link></Button></div>
      </div>
    )
  }

  return (
    <div className="bg-surface mx-auto mt-12 max-w-[560px] rounded-md p-8 text-center">
      <h1 className="text-xl font-bold">Aguardando confirmação da rede</h1>
      <p role="status" aria-live="polite" className="text-muted mt-3 text-sm">
        {error ? 'Sem conexão. Tentando novamente… seu pedido continua sendo processado.' : isFetching ? 'Atualizando o estado do pedido…' : 'Seu pedido foi enviado e está sendo processado.'}
      </p>
      <div aria-hidden className="skeleton mx-auto mt-6 h-2 w-48 rounded-full" />
      <p className="text-muted mt-6 text-xs">Pedido {order.id}. Você pode recarregar ou fechar esta página: ao voltar, o estado é recuperado sem criar outra compra.</p>
    </div>
  )
}
