import { Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useQueries } from '@tanstack/react-query'
import { ChevronLeft, Trash2 } from 'lucide-react'
import { fetchNft, nftKeys, useNfts } from '@/api/nfts'
import { ApiError } from '@/api/client'
import { useQuote } from '@/api/quote'
import type { CartItem, Nft, Quote } from '@/api/types'
import { useUser } from '@/auth/session'
import { useCart, useCartActions } from '@/features/cart/cart'
import { useCoupon } from '@/features/cart/coupon'
import { ChangeNotice, CouponForm, SummaryLines, useQuoteChanges } from '@/components/cart/Summary'
import { NftCard, NftCardSkeleton } from '@/components/nft/NftCard'
import { Eth } from '@/components/Eth'
import { Button } from '@/components/ui/button'
import { Quantity } from '@/components/ui/quantity'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toaster'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'

function Row({ item, nft, notFound, line }: { item: CartItem; nft?: Nft; notFound: boolean; line?: Quote['lines'][number] }) {
  const { setQuantity, remove } = useCartActions()
  const edition = nft?.editions.find((e) => e.id === item.editionId)
  const available = edition?.available ?? 0
  const over = !!nft && item.quantity > available
  const name = nft?.name ?? `NFT ${item.nftId}`
  return (
    <li className="bg-surface grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 rounded-md p-3 md:grid-cols-[minmax(0,2.4fr)_1fr_1.2fr_1fr_auto] md:gap-4 md:bg-surface">
      <div className="flex items-center gap-4 max-md:col-span-2 max-md:items-start">
        {nft ? <img src={nft.image} alt="" width={160} height={160} className="size-24 shrink-0 rounded-md object-cover md:size-14" /> : <Skeleton className="size-24 shrink-0 md:size-14" />}
        <div className="min-w-0">
          {nft ? <Link to="/nft/$nftId" params={{ nftId: nft.id }} className="block truncate text-base font-bold hover:text-accent">{nft.name}</Link>
            : <p className="text-base font-bold">{notFound ? 'NFT indisponível' : <Skeleton className="h-5 w-40" />}</p>}
          <p className="text-muted text-sm md:hidden">Edição: {edition?.label ?? '…'}</p>
          <p className="text-muted hidden text-sm md:block">ID do token: #{nft?.tokenId ?? item.nftId}</p>
          <p className="text-muted hidden text-xs md:block">Edição: {edition?.label ?? '…'}</p>
        </div>
      </div>
      <p className="text-accent text-base font-bold max-md:col-start-1 max-md:row-start-2">{line ? <Eth value={line.unitPrice} /> : <Skeleton className="h-5 w-20" />}</p>
      <div className="max-md:col-start-2 max-md:row-start-2 max-md:justify-self-end">
        <Quantity name={name} value={item.quantity} max={Math.max(1, available)} disabled={!nft || setQuantity.isPending} onChange={(q) => setQuantity.mutate({ nftId: item.nftId, editionId: item.editionId, quantity: q })} />
      </div>
      <p className="text-accent hidden text-base font-bold md:block">{line ? <Eth value={line.subtotal} /> : <Skeleton className="h-5 w-20" />}</p>
      <button type="button" onClick={() => remove.mutate({ nftId: item.nftId, editionId: item.editionId }, { onSuccess: () => toast(`${name} removido do carrinho.`, 'info') })} aria-label={`Remover ${name}`} className="text-muted hover:text-danger justify-self-end max-md:col-start-2 max-md:row-start-3"><Trash2 size={18} aria-hidden /></button>
      {over && <p role="alert" className="text-danger text-xs max-md:col-span-2 md:col-span-5">{available ? `Só restam ${available} unidades desta edição. Ajuste a quantidade para continuar.` : 'Esta edição esgotou. Remova o item para continuar.'}</p>}
    </li>
  )
}

export function CartPage() {
  useDocumentTitle('Carrinho de NFTs')
  const router = useRouter()
  const navigate = useNavigate()
  const user = useUser()
  const { items, isLoading, isError, refetch } = useCart()
  const coupon = useCoupon()
  const quote = useQuote(items, coupon)
  const details = useQueries({ queries: items.map((i) => ({ queryKey: nftKeys.detail(i.nftId), queryFn: ({ signal }: { signal: AbortSignal }) => fetchNft(i.nftId, signal) })) })
  const nameOf = (id: string) => details.find((d) => d.data?.id === id)?.data?.name ?? `NFT ${id}`
  const changes = useQuoteChanges(quote.data, nameOf)
  const more = useNfts({ sort: 'recent', tab: 'trending', page: 1, pageSize: 5 })

  const blocked = items.some((it, i) => { const ed = details[i]?.data?.editions.find((e) => e.id === it.editionId); return !ed || it.quantity > ed.available })
  const finalize = () => {
    if (!user) { toast('Entre na sua conta para finalizar a compra.', 'info'); void navigate({ to: '/login', search: { redirect: '/pagamento' } }); return }
    void navigate({ to: '/pagamento' })
  }

  const summary = (
    <aside aria-label="Resumo da carteira" className="max-md:bg-surface max-md:rounded-t-3xl max-md:p-5 md:pt-0">
      <h2 className="border-line mb-4 hidden border-b pb-3 text-base font-bold md:block">Resumo da carteira</h2>
      <ChangeNotice messages={changes.messages} onDismiss={changes.dismiss} />
      <CouponForm items={items} />
      <SummaryLines quote={items.length ? quote.data : undefined} loading={quote.isFetching} className="mt-5" />
      {quote.isError && <p role="alert" className="text-danger mt-3 text-sm">Não foi possível calcular os valores. <button className="underline" onClick={() => void quote.refetch()}>Tentar novamente</button></p>}
      <Button size="lg" className="mt-6 w-full max-md:rounded-full" disabled={!items.length || !quote.data || blocked} onClick={finalize}>Conectar e finalizar</Button>
      <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" className="text-accent mt-4 block text-center text-sm hover:underline max-md:hidden">Continuar explorando</Link>
    </aside>
  )

  return (
    <div className="pb-8">
      <nav aria-label="Trilha" className="hidden pt-6 text-sm font-bold md:block"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="hover:text-accent">Início</Link> / <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" className="hover:text-accent">Mercado</Link> / Carrinho</nav>
      <div className="flex items-center gap-4 px-4 pt-4 md:px-0 md:pt-0">
        <button type="button" onClick={() => router.history.back()} aria-label="Voltar" className="bg-surface-2 text-accent grid size-10 place-items-center rounded-full md:hidden"><ChevronLeft size={18} aria-hidden /></button>
        <h1 className="flex-1 pr-10 text-center text-lg font-bold md:sr-only">Carrinho de NFTs</h1>
      </div>

      {isLoading ? (
        <div role="status" aria-label="Carregando carrinho" className="mt-4 space-y-3 px-4 md:px-0">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
      ) : isError ? (
        <div role="alert" className="bg-surface m-4 rounded-md p-6"><p className="font-bold">Não foi possível carregar o carrinho.</p><Button className="mt-4" onClick={() => void refetch()}>Tentar novamente</Button></div>
      ) : items.length === 0 ? (
        <div className="px-4 py-20 text-center">
          <p className="text-xl font-bold">Seu carrinho está vazio</p>
          <p className="text-muted mt-2 text-sm">Explore o mercado e adicione NFTs para continuar.</p>
          <Button asChild className="mt-6"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo">Explorar NFTs</Link></Button>
        </div>
      ) : (
        <div className="mt-4 md:grid md:grid-cols-[1fr_360px] md:gap-16">
          <div className="px-4 md:px-0">
            <div aria-hidden className="border-line text-muted mb-3 hidden grid-cols-[minmax(0,2.4fr)_1fr_1.2fr_1fr_auto] gap-4 border-b pb-3 text-sm font-bold md:grid"><span>NFTs</span><span>Preço</span><span>Edições</span><span>Total</span><span className="w-[18px]" /></div>
            <ul className="space-y-3" aria-label="Itens do carrinho">
              {items.map((it, i) => (
                <Row key={`${it.nftId}-${it.editionId}`} item={it} nft={details[i]?.data} notFound={details[i]?.error instanceof ApiError && details[i].error.status === 404}
                  line={quote.data?.lines.find((l) => l.nftId === it.nftId && l.editionId === it.editionId)} />
              ))}
            </ul>
          </div>
          <div className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:max-h-[70dvh] max-md:overflow-y-auto">{summary}</div>
          <div className="h-[420px] md:hidden" aria-hidden />
        </div>
      )}

      <section aria-labelledby="tambem" className="mt-16 hidden md:block">
        <h2 id="tambem" className="text-accent border-line border-b pb-3 text-base font-bold">Colecionadores também viram</h2>
        <ul className="mt-6 grid grid-cols-5 gap-5">
          {more.isPending ? Array.from({ length: 5 }, (_, i) => <li key={i}><NftCardSkeleton /></li>) : (more.data?.items ?? []).map((n) => <li key={n.id}><NftCard nft={n} /></li>)}
        </ul>
      </section>
    </div>
  )
}
