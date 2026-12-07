import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import { fetchQuote } from '@/api/quote'
import { attemptKey, clearAttempt, createOrder, orderKey, pendingOrderKey, type OrderInput } from '@/api/orders'
import type { Nft, Quote, Wallet } from '@/api/types'
import { useUserId } from '@/auth/session'
import { useCoupon } from '@/features/cart/coupon'
import { SummaryLines } from '@/components/cart/Summary'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toaster'
import { eqEth, formatEth } from '@/lib/money'
import { shortAddress } from '@/lib/format'
import type { Errors } from '@/lib/forms'

export function diffQuotes(a: Quote | null | undefined, b: Quote, nameOf: (id: string) => string): string[] {
  if (!a) return []
  const out: string[] = []
  for (const l of b.lines) {
    const o = a.lines.find((x) => x.nftId === l.nftId && x.editionId === l.editionId)
    if (!o) out.push(`${nameOf(l.nftId)} entrou na cotação.`)
    else if (!eqEth(o.unitPrice, l.unitPrice)) out.push(`O preço de ${nameOf(l.nftId)} mudou de ${formatEth(o.unitPrice)} para ${formatEth(l.unitPrice)}.`)
    else if (o.quantity !== l.quantity) out.push(`A quantidade de ${nameOf(l.nftId)} mudou de ${o.quantity} para ${l.quantity}.`)
  }
  for (const o of a.lines) if (!b.lines.some((x) => x.nftId === o.nftId && x.editionId === o.editionId)) out.push(`${nameOf(o.nftId)} saiu da cotação.`)
  if (!out.length && !eqEth(a.total, b.total)) out.push(`O total mudou de ${formatEth(a.total, 3)} para ${formatEth(b.total, 3)}.`)
  return out
}

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  body: Omit<OrderInput, 'quoteId' | 'coupon'>
  wallet: Wallet
  pageQuote?: Quote
  nfts: Record<string, Nft | undefined>
  onFieldErrors: (e: Errors) => void
}

type Phase = 'loading' | 'ready' | 'sending' | 'uncertain'

/** Revisão antes do envio: revalida preço/disponibilidade/cupom/taxas e só envia com confirmação explícita. */
export function ReviewDialog({ open, onOpenChange, body, wallet, pageQuote, nfts, onFieldErrors }: Props) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const uid = useUserId()
  const coupon = useCoupon()
  const [quote, setQuote] = useState<Quote | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [notice, setNotice] = useState<string[]>([])
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [soldOut, setSoldOut] = useState(false)
  const lock = useRef(false) // trava síncrona contra clique repetido
  const nameOf = (id: string) => nfts[id]?.name ?? `NFT ${id}`

  useEffect(() => {
    if (!open) return
    let alive = true
    setPhase('loading'); setError(''); setNotice([]); setQuote(null); setSoldOut(false)
    fetchQuote(undefined, coupon ?? undefined)
      .then((q) => {
        if (!alive) return
        setQuote(q); setPhase('ready')
        const d = diffQuotes(pageQuote, q, nameOf)
        if (d.length) setNotice(d)
        void qc.invalidateQueries({ queryKey: ['quote'] })
      })
      .catch(() => { if (alive) { setError('Não foi possível revalidar os valores. Tente novamente.'); setPhase('ready') } })
    return () => { alive = false }
  }, [open, reload]) // eslint-disable-line react-hooks/exhaustive-deps

  // evento em tempo real com a revisão aberta: a cotação da tela mudou, então a mostrada aqui está desatualizada
  useEffect(() => {
    if (!open || !quote || !pageQuote || phase === 'sending' || soldOut) return
    if (pageQuote.quoteId === quote.quoteId) return
    const d = diffQuotes(quote, pageQuote, nameOf)
    setNotice(d.length ? d : ['Os valores foram atualizados.'])
    setQuote(pageQuote)
    if (phase === 'uncertain') setPhase('ready')
  }, [pageQuote?.quoteId]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (lock.current || !quote) return
    lock.current = true
    setPhase('sending'); setError('')
    const input: OrderInput = { ...body, quoteId: quote.quoteId, coupon: coupon ?? undefined }
    try {
      const order = await createOrder(input, attemptKey(input))
      clearAttempt() // a próxima tentativa (ex.: após recusa) usa chave nova
      qc.setQueryData(orderKey(uid, order.id), order)
      void qc.invalidateQueries({ queryKey: pendingOrderKey(uid) })
      void navigate({ to: '/pedido/$orderId', params: { orderId: order.id } })
    } catch (e) {
      if (e instanceof ApiError && e.body.quote) {
        // preço/estoque/cupom mudaram: mostra o novo resumo e exige nova confirmação
        const d = diffQuotes(quote, e.body.quote, nameOf)
        const unavailable = e.body.code === 'AVAILABILITY_CONFLICT'
        setSoldOut(unavailable) // sem estoque não há o que reconfirmar: é preciso ajustar o carrinho
        setNotice(unavailable ? [e.message, ...d] : d.length ? d : [e.message])
        setQuote(e.body.quote); setPhase('ready')
        void qc.invalidateQueries({ queryKey: ['nfts'] }); void qc.invalidateQueries({ queryKey: ['cart'] }); void qc.invalidateQueries({ queryKey: ['quote'] })
      } else if (e instanceof ApiError && e.body.code === 'CONFLICT' && e.body.orderId) {
        toast('Você já tem um pedido em andamento. Abrindo o pedido.', 'info')
        void navigate({ to: '/pedido/$orderId', params: { orderId: e.body.orderId } })
      } else if (e instanceof ApiError && e.body.code === 'VALIDATION' && e.body.fields) {
        onFieldErrors(Object.fromEntries(Object.entries(e.body.fields).map(([k, v]) => [k.replace('collector.', ''), v])))
        onOpenChange(false)
      } else if (e instanceof ApiError && e.retryable) {
        // timeout/queda de conexão: o pedido PODE ter sido criado. Reenviar usa a mesma chave e recupera o mesmo pedido.
        setPhase('uncertain')
        setError('Não recebemos a resposta do servidor e seu pedido pode já ter sido criado. Use “Verificar pedido”: o reenvio nunca cria uma segunda compra.')
      } else {
        setPhase('ready'); setError(e instanceof Error ? e.message : 'Não foi possível enviar o pedido.')
      }
    } finally { lock.current = false }
  }

  const label = phase === 'sending' ? 'Enviando…' : phase === 'uncertain' ? 'Verificar pedido' : notice.length ? 'Confirmar com os novos valores' : 'Confirmar e enviar'
  return (
    <Dialog open={open} onOpenChange={(o) => { if (phase !== 'sending') onOpenChange(o) }}>
      <DialogContent className="max-h-[90dvh] w-[min(94vw,520px)] overflow-y-auto">
        <DialogTitle className="text-lg font-bold">Revise seu pedido</DialogTitle>
        <DialogDescription className="text-muted mt-1 text-sm">Os valores abaixo foram conferidos agora com a cotação da API.</DialogDescription>

        {notice.length > 0 && (
          <div role="alert" className="border-accent bg-accent/10 mt-4 rounded-md border px-4 py-3 text-sm">
            <p className="font-bold">{soldOut ? 'Há itens indisponíveis.' : 'Os valores mudaram. Revise e confirme novamente.'}</p>
            <ul className="mt-1 list-disc pl-5">{notice.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        )}
        {error && <p role="alert" className="text-danger mt-4 text-sm">{error}</p>}

        {quote ? (
          <>
            <ul className="border-line mt-4 divide-y divide-line border-y" aria-label="Itens do pedido">
              {quote.lines.map((l) => (
                <li key={`${l.nftId}-${l.editionId}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>{nameOf(l.nftId)} <span className="text-muted">(× {l.quantity})</span></span><span className="text-accent font-bold">{formatEth(l.subtotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="text-muted mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt>Carteira</dt><dd className="text-ink text-right">{wallet.displayName} ({shortAddress(wallet.address)})</dd>
              <dt>Rede</dt><dd className="text-ink text-right">{body.network}</dd>
              <dt>Conexão</dt><dd className="text-ink text-right">{body.provider}</dd>
            </dl>
            <SummaryLines quote={quote} className="mt-4" />
          </>
        ) : <div role="status" aria-label="Conferindo valores" className="mt-4 space-y-3"><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-full" /><Skeleton className="h-24 w-full" /></div>}

        <div className="mt-6 flex gap-3">
          <Button variant="outline" className="flex-1" disabled={phase === 'sending'} onClick={() => onOpenChange(false)}>Voltar</Button>
          {!quote && phase === 'ready' ? <Button className="flex-1" onClick={() => setReload((n) => n + 1)}>Tentar novamente</Button>
            : soldOut ? <Button asChild className="flex-1"><Link to="/carrinho">Ajustar carrinho</Link></Button>
            : <Button className="flex-1" disabled={!quote || phase === 'loading' || phase === 'sending' || !quote.lines.length} onClick={() => void submit()}>{label}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
