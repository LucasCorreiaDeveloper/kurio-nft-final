import type { ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Bell, ChevronLeft, Download, Heart, LogOut, MapPin, ShoppingCart, TriangleAlert, User } from 'lucide-react'
import { useLogout } from '@/auth/actions'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export const AccountSkeleton = () => (
  <div role="status" aria-label="Carregando" className="grid gap-4 md:grid-cols-2"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
)

const soon = 'Em breve: fora do escopo desta entrega'
const disabled = [[ShoppingCart, 'Atividade'], [Heart, 'Lista de interesse'], [Bell, 'Ofertas'], [Download, 'Arquivos baixados'], [TriangleAlert, 'Suporte']] as const

export function AccountLayout({ title, children }: { title: string; children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname })
  const logout = useLogout()
  const item = 'flex items-center gap-3 border-l-4 px-4 py-3 text-sm'
  return (
    <div className="px-4 pb-16 pt-4 md:grid md:grid-cols-[240px_1fr] md:gap-10 md:px-0 md:pt-8">
      <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="text-accent mb-3 inline-flex items-center gap-1 text-sm md:hidden"><ChevronLeft size={16} aria-hidden /> Início</Link>
      <nav aria-label="Meu perfil" className="bg-surface h-fit rounded-md max-md:mb-6">
        <h2 className="px-4 pb-2 pt-4 text-lg font-bold">Meu perfil</h2>
        <ul className="max-md:flex max-md:overflow-x-auto">
          <li><Link to="/perfil" aria-current={path === '/perfil' ? 'page' : undefined} className={cn(item, 'text-accent whitespace-nowrap', path === '/perfil' ? 'border-accent bg-accent/10' : 'border-transparent')}><User size={16} aria-hidden /> Dados do perfil</Link></li>
          <li><Link to="/perfil/carteiras" aria-current={path === '/perfil/carteiras' ? 'page' : undefined} className={cn(item, 'text-accent whitespace-nowrap', path === '/perfil/carteiras' ? 'border-accent bg-accent/10' : 'border-transparent')}><MapPin size={16} aria-hidden /> Carteiras</Link></li>
          {disabled.map(([Icon, label]) => <li key={label}><span aria-disabled="true" title={soon} className={cn(item, 'text-accent cursor-not-allowed whitespace-nowrap border-transparent opacity-60')}><Icon size={16} aria-hidden /> {label}</span></li>)}
          <li className="border-line md:border-t"><button type="button" onClick={() => logout.mutate()} disabled={logout.isPending} className={cn(item, 'text-accent w-full whitespace-nowrap border-transparent font-bold')}><LogOut size={16} aria-hidden /> Sair</button></li>
        </ul>
      </nav>
      <section aria-labelledby="account-title"><h1 id="account-title" className={cn('mb-6 text-base font-bold', !title && 'sr-only')}>{title || 'Carteiras'}</h1>{children}</section>
    </div>
  )
}
