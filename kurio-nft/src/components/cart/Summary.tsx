import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { fetchQuote } from '@/api/quote'
import type { CartItem, Quote } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toaster'
import { couponStore, useCoupon } from '@/features/cart/coupon'
import { useUserId } from '@/auth/session'
import { formatEth, eqEth } from '@/lib/money'
import { cn } from '@/lib/utils'

/** Subtotal, desconto, taxa de rede e total exatamente como respondidos pela API. */
export function SummaryLines({ quote, loading, className }: { quote?: Quote; loading?: boolean; className?: string }) {
  const row = 'flex items-baseline justify-between gap-4'
  if (!quote) {
    return <div role="status" aria-label="Calculando valores" className={cn('space-y-3', className)}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-5 w-full" />)}</div>
  }
  return (
    <dl className={cn('space-y-3 text-base', className)} aria-busy={loading}>
      <div className={row}><dt>Subtotal</dt><dd>{formatEth(quote.subtotal)}</dd></div>
      <div className={row}><dt>Desconto do lançamento{quote.coupon?.valid ? ` (${quote.coupon.code})` : ''}</dt><dd>(-) {formatEth(quote.discount)}</dd></div>
      <div className={row}><dt>Taxa de rede</dt><dd className="text-right">{formatEth(quote.networkFee, 3)}<span className="text-accent block text-xs">Taxa estimada</span></dd></div>
      <div className={cn(row, 'pt-2 text-lg font-bold')}><dt>Total</dt><dd className="text-accent" data-testid="quote-total">{formatEth(quote.total, 3)}</dd></div>
    </dl>
  )
}

/** Valida o código na API antes de aplicar; códigos inválidos/expirados nunca ficam aplicados. */
export function CouponForm({ items, tone = 'bar' }: { items: CartItem[]; tone?: 'bar' | 'link' }) {
  const uid = useUserId()
  const applied = useCoupon()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const check = useMutation({
    mutationFn: (c: string) => fetchQuote(uid ? undefined : items, c),
    onSuccess: (q, c) => {
      if (q.coupon?.valid) { couponStore.set(q.coupon.code); setCode(''); setError(''); toast(`Cupom ${q.coupon.code} aplicado.`, 'success') }
      else setError(q.coupon?.reason === 'expired' ? 'Este cupom expirou.' : 'Cupom inválido. Confira o código.')
      void c
    },
    onError: () => setError('Não foi possível validar o cupom agora. Tente novamente.'),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const c = code.trim()
    if (!c) return setError('Digite o código promocional.')
    if (!check.isPending) { setError(''); check.mutate(c) }
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Cupom">
      <label htmlFor="coupon" className={cn('mb-2 block text-sm font-bold', tone === 'bar' && 'max-md:sr-only')}>Código promocional</label>
      <div className="border-line focus-within:border-accent focus-within:outline-accent flex overflow-hidden rounded-md border focus-within:outline-2 focus-within:outline-offset-2 max-md:rounded-full">
        <input id="coupon" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Digite o código promocional..." autoComplete="off" aria-invalid={!!error} aria-describedby={error ? 'coupon-err' : undefined}
          className="bg-bg min-w-0 flex-1 px-3 py-2.5 text-sm outline-none max-md:bg-transparent max-md:px-4" />
        <Button type="submit" className="rounded-none max-md:rounded-full" disabled={check.isPending}>{check.isPending ? 'Validando…' : 'Aplicar'}</Button>
      </div>
      {error && <p id="coupon-err" role="alert" className="text-danger mt-2 text-xs">{error}</p>}
      {applied && (
        <p className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span>Cupom <strong>{applied}</strong> aplicado</span>
          <button type="button" onClick={() => { couponStore.set(null); toast('Cupom removido.', 'info') }} className="text-accent inline-flex items-center gap-1 underline"><X size={12} aria-hidden /> Remover cupom</button>
        </p>
      )}
    </form>
  )
}

/** Avisa (e anuncia) quando preço ou cupom mudam enquanto a tela está aberta, e solta cupom que deixou de valer. */
export function useQuoteChanges(quote: Quote | undefined, nameOf: (id: string) => string) {
  const prev = useRef<Quote | null>(null)
  const [messages, setMessages] = useState<string[]>([])
  const applied = useCoupon()
  useEffect(() => {
    if (!quote) return
    const old = prev.current
    if (old) {
      const msgs: string[] = []
      for (const l of quote.lines) {
        const o = old.lines.find((x) => x.nftId === l.nftId && x.editionId === l.editionId)
        if (o && !eqEth(o.unitPrice, l.unitPrice)) msgs.push(`O preço de ${nameOf(l.nftId)} mudou de ${formatEth(o.unitPrice)} para ${formatEth(l.unitPrice)}.`)
      }
      if (msgs.length) setMessages(msgs)
    }
    prev.current = quote
    if (applied && quote.coupon && !quote.coupon.valid) { couponStore.set(null); setMessages((m) => [...m, `O cupom ${applied} não é mais válido e foi removido.`]) }
  }, [quote]) // eslint-disable-line react-hooks/exhaustive-deps
  return { messages, dismiss: () => setMessages([]) }
}

export function ChangeNotice({ messages, onDismiss }: { messages: string[]; onDismiss: () => void }) {
  if (!messages.length) return null
  return (
    <div role="status" aria-live="polite" className="border-accent bg-accent/10 mb-4 flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm">
      <div><p className="font-bold">Valores atualizados</p><ul className="mt-1 list-disc pl-5">{messages.map((m) => <li key={m}>{m}</li>)}</ul></div>
      <button type="button" onClick={onDismiss} aria-label="Dispensar aviso" className="text-accent"><X size={16} aria-hidden /></button>
    </div>
  )
}
