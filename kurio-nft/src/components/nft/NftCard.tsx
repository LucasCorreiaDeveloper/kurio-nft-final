import { Link, useNavigate } from '@tanstack/react-router'
import { Eye, Heart, ShoppingCart } from 'lucide-react'
import type { Nft } from '@/api/types'
import { useFavorites, useToggleFavorite } from '@/api/favorites'
import { useAddToCart } from '@/features/cart/cart'
import { useAuth } from '@/auth/session'
import { defaultEdition } from '@/lib/catalog'
import { Eth } from '@/components/Eth'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toaster'
import { ApiError } from '@/api/client'
import { cn } from '@/lib/utils'
import { CARD_SIZES, nftSrcSet } from '@/lib/images'

export function useFavoriteAction(nft: Pick<Nft, 'id' | 'name'>) {
  const { user, pending } = useAuth() // `pending`: há token, mas a sessão ainda não foi confirmada
  const navigate = useNavigate()
  const favs = useFavorites()
  const toggle = useToggleFavorite()
  const isFav = !!favs.data?.includes(nft.id)
  const onClick = () => {
    if (!user) { toast('Entre na sua conta para favoritar NFTs.', 'info'); void navigate({ to: '/login', search: { redirect: location.pathname + location.search } }); return }
    toggle.mutate({ nftId: nft.id, on: !isFav, name: nft.name })
  }
  return { isFav, onClick, pending }
}

export function useQuickAdd() {
  const add = useAddToCart()
  return (nft: Nft) => {
    const ed = defaultEdition(nft.editions)
    if (!ed || ed.available < 1) { toast(`${nft.name} está esgotado.`, 'error'); return }
    add.mutate({ nftId: nft.id, editionId: ed.id, quantity: 1, max: ed.available }, {
      onSuccess: () => toast(`${nft.name} (${ed.label}) adicionado ao carrinho.`, 'success'),
      onError: (e) => toast(e instanceof ApiError ? e.message : 'Não foi possível adicionar ao carrinho.', 'error'),
    })
  }
}

const iconBtn = 'bg-bg/80 hover:bg-bg text-accent grid size-9 place-items-center rounded-md backdrop-blur'

export function NftCard({ nft, priority }: { nft: Nft; priority?: boolean }) {
  const fav = useFavoriteAction(nft)
  const quickAdd = useQuickAdd()
  const soldOut = nft.editions.every((e) => e.available < 1)
  const titleId = `nft-${nft.id}`
  return (
    <article aria-labelledby={titleId} className="group">
      <div className="bg-surface relative rounded-xl p-[6%]">
        <Link to="/nft/$nftId" params={{ nftId: nft.id }} tabIndex={-1} aria-hidden className="block">
          <img src={nft.image} srcSet={nftSrcSet(nft.image)} sizes={CARD_SIZES} alt="" width={480} height={480} loading={priority ? 'eager' : 'lazy'} decoding="async" fetchPriority={priority ? 'high' : undefined} className="aspect-square w-full rounded-xl object-cover" />
        </Link>
        {nft.rare && <span className="bg-accent text-bg absolute left-[6%] top-[9%] px-3 py-1 text-xs font-bold">RARO</span>}
        {soldOut && <span className="bg-bg/85 text-danger absolute left-[6%] bottom-[9%] px-3 py-1 text-xs font-bold">ESGOTADO</span>}
        <button type="button" onClick={fav.onClick} aria-pressed={fav.isFav} aria-label={`${fav.isFav ? 'Remover dos' : 'Adicionar aos'} favoritos: ${nft.name}`}
          disabled={fav.pending} className={cn(iconBtn, 'absolute right-[9%] top-[9%] md:hidden disabled:opacity-60')}><Heart size={16} aria-hidden fill={fav.isFav ? 'currentColor' : 'none'} /></button>
        <div className="absolute inset-x-0 bottom-[9%] hidden justify-center gap-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 md:flex">
          <button type="button" onClick={() => quickAdd(nft)} disabled={soldOut || fav.pending} aria-label={`Adicionar ao carrinho: ${nft.name}`} className={cn(iconBtn, 'disabled:opacity-40')}><ShoppingCart size={16} aria-hidden /></button>
          <button type="button" onClick={fav.onClick} aria-pressed={fav.isFav} aria-label={`${fav.isFav ? 'Remover dos' : 'Adicionar aos'} favoritos: ${nft.name}`} disabled={fav.pending} className={cn(iconBtn, 'disabled:opacity-60')}><Heart size={16} aria-hidden fill={fav.isFav ? 'currentColor' : 'none'} /></button>
          <Link to="/nft/$nftId" params={{ nftId: nft.id }} aria-label={`Ver detalhes: ${nft.name}`} className={iconBtn}><Eye size={16} aria-hidden /></Link>
        </div>
      </div>
      <h3 id={titleId} className="mt-3 text-base"><Link to="/nft/$nftId" params={{ nftId: nft.id }} className="hover:text-accent">{nft.name}</Link></h3>
      <p className="mt-1 text-base font-bold">
        <Eth value={nft.price} className="text-accent" data-testid="nft-price" />
        {nft.oldPrice && <span className="text-muted ml-2 font-normal line-through"><span className="sr-only">preço anterior </span>{nft.oldPrice} ETH</span>}
      </p>
    </article>
  )
}

/** Mesmas dimensões do cartão real: evita deslocamento de layout. */
export function NftCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="bg-surface rounded-xl p-[6%]"><Skeleton className="aspect-square w-full rounded-xl" /></div>
      <Skeleton className="mt-3 h-5 w-3/4" />
      <Skeleton className="mt-2 h-5 w-1/3" />
    </div>
  )
}
