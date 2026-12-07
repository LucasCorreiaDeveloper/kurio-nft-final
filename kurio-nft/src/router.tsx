import { createBrowserHistory, createRootRoute, createRoute, createRouter, lazyRouteComponent, Link, redirect, type RouterHistory } from '@tanstack/react-router'
import { RootLayout } from '@/components/layout/RootLayout'
import { tokenStore } from '@/api/client'
import { HomePage } from '@/pages/HomePage'

/** Telas fora do Início carregam sob demanda por rota (menor bundle inicial). */
const NftDetailPage = lazyRouteComponent(() => import('@/pages/NftDetailPage'), 'NftDetailPage')
const LoginPage = lazyRouteComponent(() => import('@/pages/AuthPage'), 'LoginPage')
const SignupPage = lazyRouteComponent(() => import('@/pages/AuthPage'), 'SignupPage')
const CartPage = lazyRouteComponent(() => import('@/pages/CartPage'), 'CartPage')
const CheckoutPage = lazyRouteComponent(() => import('@/pages/CheckoutPage'), 'CheckoutPage')
const OrderPage = lazyRouteComponent(() => import('@/pages/OrderPage'), 'OrderPage')
const ProfilePage = lazyRouteComponent(() => import('@/pages/ProfilePage'), 'ProfilePage')
const WalletsPage = lazyRouteComponent(() => import('@/pages/WalletsPage'), 'WalletsPage')

/**
 * Filtros, busca, ordenação e paginação vivem na URL (sobrevivem a refresh e histórico).
 * Validação manual (em vez de uma biblioteca de schemas): valores inválidos voltam ao padrão sem quebrar a tela.
 */
const NETWORKS = ['Ethereum', 'Polygon', 'Solana'] as const
const SORTS = ['recent', 'price-asc', 'price-desc', 'name'] as const
const TABS = ['all', 'new', 'trending'] as const
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => list.find((x) => x === v)
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
/** o parser da URL pode entregar "0.02" como número; aceitamos os dois e guardamos como string decimal */
const decimal = (v: unknown) => { const t = typeof v === 'number' ? String(v) : v; return typeof t === 'string' && /^\d+(\.\d+)?$/.test(t) ? t : undefined }

export interface CatalogSearch { q?: string; category?: string; network?: (typeof NETWORKS)[number]; minPrice?: string; maxPrice?: string; sort: (typeof SORTS)[number]; tab: (typeof TABS)[number]; page: number }
export const catalogSearch = (s: Record<string, unknown>): CatalogSearch => {
  const page = Number(s.page)
  return { q: text(s.q), category: text(s.category), network: oneOf(s.network, NETWORKS), minPrice: decimal(s.minPrice), maxPrice: decimal(s.maxPrice), sort: oneOf(s.sort, SORTS) ?? 'recent', tab: oneOf(s.tab, TABS) ?? 'all', page: Number.isInteger(page) && page >= 1 ? page : 1 }
}

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: () => (
    <div className="py-20 text-center">
      <h1 className="text-lg font-bold">Página não encontrada</h1>
      <p className="text-muted mt-2 text-sm">O endereço não existe ou foi movido.</p>
      <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="text-accent mt-6 inline-block underline">Voltar ao início</Link>
    </div>
  ),
})

/** Fluxos privados: sem token, volta ao login guardando o destino (retorno ao fluxo anterior). */
const requireAuth = ({ location }: { location: { href: string } }) => {
  if (!tokenStore.get()) throw redirect({ to: '/login', search: { redirect: location.href } })
}


const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage, validateSearch: catalogSearch })
const nftRoute = createRoute({ getParentRoute: () => rootRoute, path: '/nft/$nftId', component: NftDetailPage })
const cartRoute = createRoute({ getParentRoute: () => rootRoute, path: '/carrinho', component: CartPage })
/** Quem já está autenticado não volta ao login. */
const redirectIfAuthed = () => { if (tokenStore.get()) throw redirect({ to: '/', search: { sort: 'recent', tab: 'all', page: 1 } }) }
const authSearch = (s: Record<string, unknown>): { redirect?: string } => ({ redirect: text(s.redirect) })
const signupRoute = createRoute({ getParentRoute: () => rootRoute, path: '/cadastro', component: SignupPage, validateSearch: authSearch, beforeLoad: redirectIfAuthed })
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginPage, validateSearch: authSearch, beforeLoad: redirectIfAuthed })
const checkoutRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pagamento', component: CheckoutPage, beforeLoad: requireAuth })
const orderRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pedido/$orderId', component: OrderPage, beforeLoad: requireAuth })
const profileRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil', component: ProfilePage, beforeLoad: requireAuth })
const walletsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil/carteiras', component: WalletsPage, beforeLoad: requireAuth })

const routeTree = rootRoute.addChildren([
  indexRoute, nftRoute, cartRoute, checkoutRoute, orderRoute, loginRoute, signupRoute, profileRoute, walletsRoute,
])

export const createAppRouter = (history?: RouterHistory) => createRouter({ routeTree, history: history ?? createBrowserHistory(), defaultPreload: 'intent' })
export const router = createAppRouter()
declare module '@tanstack/react-router' { interface Register { router: ReturnType<typeof createAppRouter> } }
