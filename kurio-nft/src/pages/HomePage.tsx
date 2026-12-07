import { useEffect, useState } from 'react'
import { Link, getRouteApi } from '@tanstack/react-router'
import { Heart, Home, Scan, SlidersHorizontal, Search, ShoppingBag, User } from 'lucide-react'
import { useNfts, useNft } from '@/api/nfts'
import type { NftQuery } from '@/api/types'
import type { CatalogSearch } from '@/router'
import { NftCard, NftCardSkeleton } from '@/components/nft/NftCard'
import { Filters } from '@/components/nft/Filters'
import { Pagination } from '@/components/nft/Pagination'
import { Hero } from '@/components/nft/Hero'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useCart } from '@/features/cart/cart'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { PAGE_SIZE, SORT_LABELS, TAB_LABELS } from '@/lib/catalog'
import type { CatalogTab, SortKey } from '@/api/types'
import { cn } from '@/lib/utils'

const route = getRouteApi('/')

function FeaturedNft() {
  const { data } = useNft('0118')
  return (
    <aside aria-label="NFT em destaque" className="bg-surface mt-8 overflow-hidden rounded-md">
      <div className="px-5 pt-5"><p className="text-accent text-xl font-bold">NFT EM DESTAQUE</p><p className="mt-3 text-center text-base font-bold">OFERTA LIMITADA</p></div>
      {data ? (
        <Link to="/nft/$nftId" params={{ nftId: data.id }} className="mt-2 block" aria-label={`Ver ${data.name}`}><img src={data.image} alt={data.name} width={480} height={480} loading="lazy" className="aspect-[6/7] w-full rounded-2xl object-cover" /></Link>
      ) : <Skeleton className="mt-2 aspect-[6/7] w-full rounded-2xl" />}
    </aside>
  )
}

function Promos() {
  const items = [
    { title: 'Lançamentos gênesis de edição limitada', text: 'Colecione edições escassas diretamente dos criadores antes da revelação pública.', img: '/nfts/emerald-ape.webp', search: { tab: 'new' as CatalogTab } },
    { title: 'Arte digital selecionada e muito mais', text: 'Explore novos artistas, coleções verificadas e obras digitais que definem a cultura.', img: '/nfts/ivory-baron.webp', search: { category: 'Arte digital' } },
  ]
  return (
    <section aria-label="Explorar mais" className="mt-16 grid gap-6 md:grid-cols-2">
      {items.map((p) => (
        <div key={p.title} className="bg-surface grid grid-cols-[200px_1fr] items-center gap-4 overflow-hidden rounded-md pr-6">
          <img src={p.img} alt="" width={480} height={480} loading="lazy" className="aspect-square h-full w-[200px] object-cover" />
          <div className="py-4 text-right">
            <h2 className="text-base font-bold leading-6">{p.title}</h2>
            <p className="text-muted mt-2 text-xs leading-5">{p.text}</p>
            <Button asChild size="sm" className="mt-3"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1, ...p.search }} hash="catalogo">Explorar →</Link></Button>
          </div>
        </div>
      ))}
    </section>
  )
}

function Journal() {
  const posts = [['12 de setembro', '6 min', 'Como funciona a propriedade de NFTs', '/nfts/ivory-baron.webp'], ['13 de setembro', '2 min', '10 artistas digitais para acompanhar', '/nfts/emerald-ape.webp'], ['15 de setembro', '3 min', 'Raridade, atributos e procedência', '/nfts/sage-nomad.webp'], ['15 de setembro', '2 min', 'Como proteger sua carteira', '/nfts/golden-beat.webp']]
  return (
    <section aria-labelledby="diario" className="mt-20">
      <h2 id="diario" className="text-center text-2xl font-bold">Diário da Cunhagem</h2>
      <p className="text-accent mt-3 text-center text-sm">Histórias, guias e insights para colecionadores sobre o universo da propriedade digital.</p>
      <ul className="mt-8 grid grid-cols-4 gap-6">
        {posts.map(([d, r, t, img]) => (
          <li key={t} className="bg-surface overflow-hidden rounded-md">
            <img src={img} alt="" width={480} height={480} loading="lazy" className="aspect-[4/3] w-full object-cover object-top" />
            <div className="p-4"><p className="text-accent text-[11px]">{d} | Leitura de {r}</p><h3 className="mt-2 text-sm font-bold">{t}</h3>
              <span aria-disabled="true" title="Conteúdo editorial: fora do escopo desta entrega" className="text-accent mt-3 inline-block cursor-not-allowed text-[11px] font-bold opacity-70">Ler mais →</span></div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function BottomNav() {
  const { count } = useCart()
  const cls = 'grid size-11 place-items-center text-accent'
  return (
    <nav aria-label="Navegação móvel" className="bg-surface fixed inset-x-3 bottom-3 z-40 flex h-16 items-center justify-between rounded-full px-6 md:hidden">
      <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} aria-label="Início" className={cls}><Home size={22} aria-hidden fill="currentColor" /></Link>
      <button type="button" disabled aria-label="Favoritos (em breve)" className={cn(cls, 'opacity-50')}><Heart size={22} aria-hidden /></button>
      <button type="button" disabled aria-label="Ler QR code (em breve)" className="bg-accent text-bg -mt-8 grid size-14 place-items-center rounded-full opacity-60"><Scan size={24} aria-hidden /></button>
      <Link to="/carrinho" aria-label={`Carrinho, ${count} itens`} className={cn(cls, 'relative')}><ShoppingBag size={22} aria-hidden />{count > 0 && <span aria-hidden className="bg-accent text-bg absolute right-0 top-0 rounded-full px-1 text-[10px] font-bold">{count}</span>}</Link>
      <Link to="/perfil" aria-label="Perfil" className={cls}><User size={22} aria-hidden /></Link>
    </nav>
  )
}

export function HomePage() {
  useDocumentTitle('Marketplace de NFTs')
  const wide = useMediaQuery('(min-width: 768px)') // seções só de desktop não são renderizadas no mobile (menos DOM, imagens e requisições)
  const search = route.useSearch()
  const navigate = route.useNavigate()
  /** Qualquer mudança de filtro/busca/ordem/aba reinicia a paginação. */
  const update = (patch: Partial<CatalogSearch>) => void navigate({ search: (prev) => ({ ...prev, ...patch, page: patch.page ?? 1 }) })

  const query: NftQuery = { q: search.q, category: search.category, network: search.network, minPrice: search.minPrice, maxPrice: search.maxPrice, sort: search.sort, tab: search.tab, page: search.page, pageSize: PAGE_SIZE }
  const { data, isPending, isError, isFetching, isPlaceholderData, refetch, error } = useNfts(query)

  const [term, setTerm] = useState(search.q ?? '')
  useEffect(() => setTerm(search.q ?? ''), [search.q])
  useEffect(() => {
    if (term.trim() === (search.q ?? '')) return
    const t = setTimeout(() => void navigate({ search: (prev) => ({ ...prev, q: term.trim() || undefined, page: 1 }), replace: true }), 350)
    return () => clearTimeout(t)
  }, [term]) // eslint-disable-line react-hooks/exhaustive-deps
  const [drawer, setDrawer] = useState(false)

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const clear = () => void navigate({ search: { sort: 'recent', tab: 'all', page: 1 } })
  const filters = <Filters key={`${search.minPrice}-${search.maxPrice}`} search={search} facets={data?.facets} onChange={update} />

  return (
    <div className="pb-28 md:pb-0">
      {/* topo móvel: busca + filtros */}
      <Dialog open={drawer} onOpenChange={setDrawer}>
      <div className="flex gap-3 px-4 pt-4 md:hidden">
        <label className="bg-surface focus-within:outline-accent flex h-12 flex-1 items-center gap-2 rounded-xl px-3 text-sm focus-within:outline-2 focus-within:outline-offset-2">
          <Search size={18} aria-hidden className="text-accent" />
          <span className="sr-only">Buscar NFTs</span>
          <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Explorar coleções" className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <DialogTrigger asChild><Button variant="pill" size="icon" className="size-12 rounded-xl" aria-label="Abrir filtros"><SlidersHorizontal size={18} aria-hidden /></Button></DialogTrigger>
      </div>
        <DialogContent side="bottom">
          <DialogTitle className="text-base font-bold">Filtros</DialogTitle>
          <DialogDescription className="sr-only">Filtrar por coleção, preço e rede</DialogDescription>
          <div className="mt-4">{filters}</div>
          <Button className="mt-6 w-full" onClick={() => setDrawer(false)}>Ver {data?.total ?? ''} resultados</Button>
        </DialogContent>
      </Dialog>

      <div className="px-4 pt-4 md:px-0 md:pt-0"><Hero /></div>

      <div id="catalogo" tabIndex={-1} className="mt-8 grid scroll-mt-4 gap-12 outline-none md:mt-16 md:grid-cols-[300px_1fr]">
        <div className="hidden md:block">
          <div className="bg-surface rounded-md p-4">{filters}</div>
          {wide && <FeaturedNft />}
        </div>
        <section aria-labelledby="catalogo-titulo" className="px-4 md:px-0">
          <h2 id="catalogo-titulo" className="sr-only">Catálogo de NFTs</h2>
          <Tabs value={search.tab} onValueChange={(v) => update({ tab: v as CatalogTab })} className="contents">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label="Seções do catálogo" className="gap-4 md:gap-6">
              {(Object.keys(TAB_LABELS) as CatalogTab[]).map((t) => <TabsTrigger key={t} value={t}>{TAB_LABELS[t]}</TabsTrigger>)}
            </TabsList>
            <div className="hidden items-center gap-1 text-sm md:flex">
              <span id="sort-label">Ordenar por:</span>
              <Select value={search.sort} onValueChange={(v) => update({ sort: v as SortKey })} disabled={search.tab === 'trending'}>
                <SelectTrigger aria-labelledby="sort-label sort-value"><span id="sort-value"><SelectValue /></span></SelectTrigger>
                <SelectContent>{(Object.keys(SORT_LABELS) as SortKey[]).map((k) => <SelectItem key={k} value={k}>{SORT_LABELS[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <p role="status" aria-label="Resultados da busca" className="text-muted mt-2 h-5 text-xs">{data && !isPending ? `${data.total} ${data.total === 1 ? 'resultado' : 'resultados'}` : ''}{isFetching && !isPending ? ' · Atualizando…' : ''}</p>

          <TabsContent value={search.tab} className="mt-3 outline-none" aria-busy={isPending || isPlaceholderData}>
            {isError && !data ? (
              <div role="alert" className="bg-surface rounded-md p-8 text-center">
                <p className="font-bold">Não foi possível carregar o catálogo.</p>
                <p className="text-muted mt-1 text-sm">{error instanceof Error ? error.message : 'Tente novamente.'}</p>
                <Button className="mt-4" onClick={() => void refetch()}>Tentar novamente</Button>
              </div>
            ) : isPending ? (
              <div role="status" aria-label="Carregando NFTs" className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-x-6 md:gap-y-10">{Array.from({ length: PAGE_SIZE }, (_, i) => <NftCardSkeleton key={i} />)}</div>
            ) : data.items.length === 0 ? (
              <div className="bg-surface rounded-md p-10 text-center">
                <p className="text-lg font-bold">Nenhum NFT encontrado</p>
                <p className="text-muted mt-1 text-sm">Ajuste a busca ou remova alguns filtros.</p>
                <Button className="mt-4" onClick={clear}>Limpar filtros</Button>
              </div>
            ) : (
              <ul className={cn('grid grid-cols-2 gap-4 transition-opacity md:grid-cols-3 md:gap-x-6 md:gap-y-10 max-md:[&>li:nth-child(even)]:mt-10', isPlaceholderData && 'opacity-60')}>
                {data.items.map((n, i) => <li key={n.id}><NftCard nft={n} priority={i < 3} /></li>)}
              </ul>
            )}
            {isError && data && <p role="alert" className="text-danger mt-4 text-sm">Falha ao atualizar. Exibindo os últimos resultados. <button className="underline" onClick={() => void refetch()}>Tentar novamente</button></p>}
          </TabsContent>
          </Tabs>
          <div className="mt-10"><Pagination page={search.page} totalPages={totalPages} /></div>
        </section>
      </div>

      {wide && <div><Promos /><Journal /></div>}
      <BottomNav />
    </div>
  )
}
