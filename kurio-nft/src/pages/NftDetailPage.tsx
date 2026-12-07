import { useEffect, useState } from 'react'
import { Link, getRouteApi, useNavigate, useRouter } from '@tanstack/react-router'
import { ChevronLeft, Heart, Mail, Search, ShoppingCart, Star } from 'lucide-react'
import { useNft, useNfts } from '@/api/nfts'
import { ApiError } from '@/api/client'
import type { Nft } from '@/api/types'
import { useAddToCart } from '@/features/cart/cart'
import { NftCard, NftCardSkeleton, useFavoriteAction } from '@/components/nft/NftCard'
import { Eth } from '@/components/Eth'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Linkedin, XLogo } from '@/components/icons'
import { Quantity as Qty } from '@/components/ui/quantity'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/toaster'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { defaultEdition } from '@/lib/catalog'
import { mulEth } from '@/lib/money'
import { cn } from '@/lib/utils'

const route = getRouteApi('/nft/$nftId')

const Stars = ({ value }: { value: number }) => (
  <span className="inline-flex gap-0.5 text-accent" role="img" aria-label={`Nota ${value.toString().replace('.', ',')} de 5`}>
    {Array.from({ length: 5 }, (_, i) => <Star key={i} size={14} aria-hidden fill={i < Math.round(value) ? 'currentColor' : 'none'} />)}
  </span>
)

function Skeletons() {
  return (
    <div role="status" aria-label="Carregando NFT" className="grid min-h-dvh content-start gap-8 px-4 pt-6 md:grid-cols-[96px_minmax(0,474px)_1fr] md:px-0">
      <div className="hidden flex-col gap-4 md:flex">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="size-24" />)}</div>
      <Skeleton className="aspect-square w-full rounded-2xl" />
      <div className="space-y-4"><Skeleton className="h-9 w-2/3" /><Skeleton className="h-7 w-24" /><Skeleton className="h-24 w-full" /><Skeleton className="h-8 w-48" /><Skeleton className="h-11 w-full" /></div>
    </div>
  )
}

function Related({ nft }: { nft: Nft }) {
  const { data, isPending } = useNfts({ q: nft.collection, sort: 'recent', tab: 'all', page: 1, pageSize: 16 })
  const [page, setPage] = useState(0)
  const items = (data?.items ?? []).filter((n) => n.collection === nft.collection && n.id !== nft.id)
  const pages = Math.ceil(items.length / 5)
  if (!isPending && items.length === 0) return null
  return (
    <section aria-labelledby="mais" className="mt-16 px-4 md:px-0">
      <h2 id="mais" className="text-accent border-line border-b pb-3 text-base font-bold">Mais desta coleção</h2>
      <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5 md:gap-5">
        {isPending ? Array.from({ length: 5 }, (_, i) => <li key={i}><NftCardSkeleton /></li>) : items.slice(page * 5, page * 5 + 5).map((n) => <li key={n.id}><NftCard nft={n} /></li>)}
      </ul>
      {pages > 1 && (
        <div role="group" aria-label="Páginas da coleção" className="mt-6 flex justify-center gap-2">
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" onClick={() => setPage(i)} aria-label={`Página ${i + 1} de ${pages}`} aria-current={i === page} className="grid size-6 place-items-center">
              <span aria-hidden className={cn('size-3 rounded-full border border-accent', i === page && 'bg-accent')} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

export function NftDetailPage() {
  const { nftId } = route.useParams()
  const { data: nft, isPending, error, refetch } = useNft(nftId)
  useDocumentTitle(nft?.name ?? 'NFT')
  const router = useRouter()
  const navigate = useNavigate()
  const add = useAddToCart()

  const [editionId, setEditionId] = useState<string>()
  const [qty, setQty] = useState(1)
  const [img, setImg] = useState(0)
  const [zoom, setZoom] = useState(false)
  const fav = useFavoriteAction(nft ?? { id: nftId, name: 'NFT' })

  // seleciona a edição padrão quando o NFT chega; troca de NFT reinicia a seleção
  useEffect(() => { if (nft) { setEditionId(defaultEdition(nft.editions)?.id); setQty(1); setImg(0) } }, [nft?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending) return <Skeletons />
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="px-4 py-20 text-center">
        <h1 className="text-xl font-bold">NFT não encontrado</h1>
        <p className="text-muted mt-2 text-sm">O NFT “{nftId}” não existe ou foi removido.</p>
        <Button asChild className="mt-6"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }}>Voltar ao mercado</Link></Button>
      </div>
    )
  }
  if (error || !nft) {
    return (
      <div role="alert" className="px-4 py-20 text-center">
        <h1 className="text-xl font-bold">Não foi possível carregar o NFT</h1>
        <p className="text-muted mt-2 text-sm">{error instanceof Error ? error.message : 'Tente novamente.'}</p>
        <Button className="mt-6" onClick={() => void refetch()}>Tentar novamente</Button>
      </div>
    )
  }

  const edition = nft.editions.find((e) => e.id === editionId) ?? nft.editions[0]
  const max = edition.available
  const allSoldOut = nft.editions.every((e) => e.available < 1)
  const safeQty = Math.min(qty, Math.max(1, max))
  const addToCart = (goToCart: boolean) => add.mutate({ nftId: nft.id, editionId: edition.id, quantity: safeQty, max }, {
    onSuccess: () => { toast(`${nft.name} (${edition.label}) × ${safeQty} adicionado ao carrinho.`, 'success'); if (goToCart) void navigate({ to: '/carrinho' }) },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Não foi possível adicionar ao carrinho.', 'error'),
  })
  const shareUrl = encodeURIComponent(location.href)
  const shareText = encodeURIComponent(`${nft.name} na Kurio`)

  const purchase = (cls: string) => (
    <div className={cls}>
      <Qty value={safeQty} max={max} onChange={setQty} />
      <Eth value={mulEth(nft.price, safeQty)} className="text-accent text-xl font-bold md:hidden" />
    </div>
  )

  return (
    <article className="pb-32 md:pb-0">
      <nav aria-label="Trilha" className="hidden pt-6 text-sm font-bold md:block"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="hover:text-accent">Início</Link> / <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" className="hover:text-accent">Mercado</Link></nav>

      <div className="relative grid gap-6 md:mt-4 md:grid-cols-[96px_minmax(0,474px)_1fr] md:gap-8">
        {/* barra superior móvel */}
        <div className="absolute inset-x-4 top-4 z-10 flex justify-between md:hidden">
          <button type="button" onClick={() => router.history.back()} aria-label="Voltar" className="bg-bg/70 grid size-10 place-items-center rounded-full text-accent"><ChevronLeft size={18} aria-hidden /></button>
          <button type="button" onClick={fav.onClick} aria-pressed={fav.isFav} disabled={fav.pending} aria-label={fav.isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} className="bg-bg/70 grid size-10 place-items-center rounded-full text-accent"><Heart size={18} aria-hidden fill={fav.isFav ? 'currentColor' : 'none'} /></button>
        </div>

        <ul aria-label="Galeria" className="hidden flex-col gap-4 md:flex">
          {nft.gallery.map((src, i) => (
            <li key={i}><button type="button" onClick={() => setImg(i)} aria-pressed={img === i} aria-label={`Ver imagem ${i + 1} de ${nft.gallery.length}`} className={cn('overflow-hidden rounded-md border-2', img === i ? 'border-accent' : 'border-transparent')}>
              <img src={src} alt="" width={96} height={96} loading="lazy" className="size-24 object-cover" /></button></li>
          ))}
        </ul>

        <div className="bg-surface relative max-md:mx-4 max-md:mt-14 max-md:bg-transparent md:self-start md:rounded-md md:p-[4.5%]">
          <img src={nft.gallery[img]} alt={`${nft.name}, ${nft.attributes.join(', ')}`} width={880} height={880} fetchPriority="high" className="aspect-square w-full rounded-3xl object-cover md:rounded-2xl" />
          <button type="button" onClick={() => setZoom(true)} aria-label="Ampliar imagem" className="bg-bg/80 text-accent absolute right-[7%] top-[7%] hidden size-8 place-items-center rounded-full md:grid max-md:right-3 max-md:top-3"><Search size={16} aria-hidden /></button>
        </div>
        <Dialog open={zoom} onOpenChange={setZoom}>
          <DialogContent className="w-[min(92vw,720px)] p-3"><DialogTitle className="sr-only">{nft.name}</DialogTitle><DialogDescription className="sr-only">Imagem ampliada</DialogDescription>
            <img src={nft.gallery[img]} alt={nft.name} width={880} height={880} className="w-full rounded-xl" /></DialogContent>
        </Dialog>

        <div className="max-md:bg-surface max-md:-mt-12 max-md:rounded-t-3xl max-md:px-6 max-md:pb-8 max-md:pt-6">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-bold md:text-[32px] md:leading-tight">{nft.name}</h1>
            <span className="border-accent text-accent flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold md:hidden"><Star size={12} aria-hidden fill="currentColor" />{nft.rating.toFixed(1)}({nft.ratingCount})</span>
          </div>
          <div className="border-line mt-1 hidden items-center justify-between border-b pb-3 md:flex">
            <Eth value={nft.price} className="text-accent text-2xl font-bold" />
            <span className="flex items-center gap-2 text-sm"><Stars value={nft.rating} />{nft.ratingCount} avaliações de colecionadores</span>
          </div>
          <h2 className="mt-4 hidden text-base font-bold md:block">Sobre este NFT:</h2>
          <p className="text-muted mt-2 text-sm leading-6 md:mt-1 md:text-base md:leading-7">{nft.description}</p>

          <fieldset className="mt-4">
            <legend className="text-base font-bold">Edição:</legend>
            <div role="radiogroup" aria-label="Edição" className="mt-3 flex flex-wrap gap-2">
              {nft.editions.map((e) => {
                const out = e.available < 1
                const on = e.id === edition.id
                return (
                  <button key={e.id} type="button" role="radio" aria-checked={on} disabled={out} onClick={() => { setEditionId(e.id); setQty(1) }}
                    title={out ? 'Edição esgotada' : `${e.available} disponíveis`}
                    className={cn('rounded-full border px-3 py-1 text-xs', on ? 'border-accent text-accent font-bold' : 'border-line text-muted hover:border-accent', out && 'line-through opacity-50')}>
                    {e.label}{out && <span className="sr-only"> (esgotada)</span>}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <p role="status" className="mt-3 min-h-5 text-xs">
            {allSoldOut ? <span className="text-danger font-bold">Todas as edições deste NFT estão esgotadas.</span> : <span className="text-muted">{max < 1 ? 'Edição indisponível.' : `${max >= 999 ? 'Sem limite' : `Máximo: ${max}`} por compra${safeQty >= max && max < 999 ? ' (limite atingido)' : ''}.`}</span>}
          </p>

          <div className="mt-3 hidden items-center justify-between md:flex">
            <Qty value={safeQty} max={max} onChange={setQty} />
            <div className="flex gap-3">
              <Button disabled={allSoldOut || max < 1 || add.isPending || fav.pending} onClick={() => addToCart(true)}>COMPRAR</Button>
              <Button variant="outline" onClick={fav.onClick} aria-pressed={fav.isFav} disabled={fav.pending}><Heart size={16} aria-hidden fill={fav.isFav ? 'currentColor' : 'none'} />{fav.isFav ? 'Favoritado' : 'Favoritar'}</Button>
            </div>
          </div>

          <dl className="text-muted mt-5 space-y-3 text-sm md:text-base">
            <div><dt className="inline">ID do token: </dt><dd className="inline">#{nft.tokenId}</dd></div>
            <div><dt className="inline">Coleção: </dt><dd className="inline">{nft.collection}</dd></div>
            <div><dt className="inline">Atributos: </dt><dd className="inline">{nft.attributes.join(', ')}</dd></div>
          </dl>
          <p className="mt-3 hidden items-center gap-3 text-sm font-bold md:flex">Compartilhar este NFT:
            <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no LinkedIn (abre em nova aba)" className="hover:text-accent"><Linkedin /></a>
            <a href={`mailto:?subject=${shareText}&body=${shareUrl}`} aria-label="Compartilhar por e-mail" className="hover:text-accent"><Mail size={16} aria-hidden /></a>
            <a href={`https://twitter.com/intent/tweet?text=${shareText}&url=${shareUrl}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no X (abre em nova aba)" className="hover:text-accent"><XLogo /></a>
          </p>
        </div>
      </div>

      <Tabs defaultValue="detalhes" className="mt-14 px-4 max-md:hidden md:px-0">
        <TabsList aria-label="Informações do NFT" className="border-line gap-8 border-b">
          <TabsTrigger value="detalhes" className="text-base font-bold">Detalhes do NFT</TabsTrigger>
          <TabsTrigger value="avaliacoes" className="text-base">Avaliações de colecionadores ({nft.ratingCount})</TabsTrigger>
        </TabsList>
        <TabsContent value="detalhes" className="text-muted mt-4 space-y-4 text-sm leading-7">
          <p>{nft.name} é uma obra digital finalizada à mão da coleção Kurio Editions. Cada atributo fica armazenado nos metadados do token e verificado na {nft.network}. A obra explora identidade, movimento e luz em um mundo digital sem fronteiras.</p>
          <p>A propriedade inclui a arte em alta resolução, lançamentos exclusivos para colecionadores e um registro permanente de procedência registrada na rede. 5% de direitos autorais nas vendas secundárias apoiam novos trabalhos e lançamentos da comunidade.</p>
          <div><h3 className="text-ink font-bold">Rede:</h3><p>Cunhado na {nft.network} com procedência imutável e metadados armazenados no IPFS.</p></div>
          <div><h3 className="text-ink font-bold">Contrato:</h3><p>Direitos autorais do criador: 5% nas vendas secundárias, pagos automaticamente pelos mercados compatíveis.</p></div>
          <div><h3 className="text-ink font-bold">Direitos autorais:</h3><p>0x7A42…19E8 · Contrato inteligente ERC-721 verificado.</p></div>
        </TabsContent>
        <TabsContent value="avaliacoes" className="text-muted mt-4 text-sm">As avaliações individuais não fazem parte desta demonstração. Nota média: {nft.rating.toFixed(1)} em {nft.ratingCount} avaliações.</TabsContent>
      </Tabs>

      <Related nft={nft} />

      {/* barra de compra fixa (móvel) */}
      <div className="bg-surface fixed inset-x-0 bottom-0 z-30 rounded-t-3xl px-5 pb-5 pt-4 md:hidden">
        <div className="flex items-center justify-between">
          <span className="text-muted flex items-center gap-3 text-sm">Qtd. {purchase('contents')}</span>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button variant="pill" size="lg" className="flex-1" disabled={allSoldOut || max < 1 || add.isPending || fav.pending} onClick={() => addToCart(true)}>Comprar NFT</Button>
          <Button variant="soft" size="icon" className="size-14" aria-label="Adicionar ao carrinho" disabled={allSoldOut || max < 1 || add.isPending || fav.pending} onClick={() => addToCart(false)}><ShoppingCart size={20} aria-hidden /></Button>
        </div>
      </div>
    </article>
  )
}
