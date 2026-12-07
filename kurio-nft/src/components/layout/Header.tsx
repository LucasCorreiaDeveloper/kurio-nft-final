import { Link, useRouterState } from '@tanstack/react-router'
import { LogIn, LogOut, ShoppingBag, UserRound } from 'lucide-react'
import { useAuth } from '@/auth/session'
import { useLogout } from '@/auth/actions'
import { useCart } from '@/features/cart/cart'
import { SearchDialog } from './SearchDialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const navCls = (active: boolean) => cn('border-b-2 px-1 py-4 text-base', active ? 'border-accent text-accent font-bold' : 'border-transparent hover:text-accent')

export function CartLink({ className }: { className?: string }) {
  const { count } = useCart()
  return (
    <Link to="/carrinho" aria-label={`Carrinho de NFTs, ${count} ${count === 1 ? 'item' : 'itens'}`} className={cn('relative hover:text-accent', className)}>
      <ShoppingBag size={20} aria-hidden />
      {count > 0 && <span aria-hidden className="bg-accent text-bg absolute -right-2 -top-2 grid min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold">{count}</span>}
    </Link>
  )
}

export function Header() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const { user, pending } = useAuth()
  const logout = useLogout()
  const market = ['/nft', '/carrinho', '/pagamento', '/pedido'].some((p) => path.startsWith(p))
  const soon = 'Em breve: fora do escopo desta entrega'
  return (
    <header className="border-line hidden border-b md:block">
      <div className="mx-auto grid h-16 max-w-[1200px] grid-cols-[1fr_auto_1fr] items-center px-6">
        <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="text-sm font-bold tracking-[0.3em]">KURIO</Link>
        <nav aria-label="Principal" className="flex gap-5 lg:gap-8">
          <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} aria-current={path === '/' ? 'page' : undefined} className={navCls(path === '/')}>Início</Link>
          <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" aria-current={market ? 'page' : undefined} className={navCls(market)}>Mercado</Link>
          <span aria-disabled="true" title={soon} className={cn(navCls(false), 'cursor-not-allowed opacity-70')}>Criadores</span>
          <span aria-disabled="true" title={soon} className={cn(navCls(false), 'cursor-not-allowed opacity-70')}>Aprenda</span>
        </nav>
        <div className="flex items-center justify-end gap-3 lg:gap-5">
          <SearchDialog />
          <CartLink />
          {pending ? <span aria-hidden className="skeleton block h-8 w-24 rounded-md" /> : user ? (
            <>
              <Link to="/perfil" aria-label={`Meu perfil: ${user.displayName}`} className="hover:text-accent flex max-w-40 items-center gap-2 text-sm">{user.avatarUrl ? <img src={user.avatarUrl} alt="" className="size-7 rounded-full object-cover" /> : <UserRound size={18} aria-hidden className="lg:hidden" />}<span className="truncate max-lg:sr-only">{user.displayName}</span></Link>
              <Button size="sm" variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}><LogOut size={14} aria-hidden /> Sair</Button>
            </>
          ) : (
            <Button asChild size="sm"><Link to="/login" search={{}}><LogIn size={14} aria-hidden /> Entrar</Link></Button>
          )}
        </div>
      </div>
    </header>
  )
}
