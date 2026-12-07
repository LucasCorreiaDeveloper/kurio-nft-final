import { useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { CATEGORIES } from '@/lib/catalog'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { Facebook, Instagram, Linkedin, XLogo as Twitter, Youtube } from '@/components/icons'

const soon = 'Em breve: fora do escopo desta entrega'
const Soon = ({ children }: { children: string }) => <li><span aria-disabled="true" title={soon} className="text-muted cursor-not-allowed text-sm">{children}</span></li>
const benefits = [
  ['W', 'Segurança da carteira', 'Proteja sua carteira e colecione arte digital verificada com confiança.'],
  ['C', 'Criadores em destaque', 'Conheça artistas, estúdios e comunidades que moldam a cultura digital na rede.'],
  ['D', 'Alertas de lançamentos', 'Receba calendários de cunhagem, novidades de listas de acesso e análises do mercado.'],
]

export function Footer() {
  const wide = useMediaQuery('(min-width: 768px)')
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    // A newsletter está fora do escopo: nunca aparenta sucesso.
    setMsg(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'A assinatura de novidades não está disponível nesta demonstração.' : 'Informe um e-mail válido.')
  }
  const social = [[Facebook, 'Facebook', 'https://www.facebook.com'], [Instagram, 'Instagram', 'https://www.instagram.com'], [Twitter, 'Twitter', 'https://twitter.com'], [Linkedin, 'LinkedIn', 'https://www.linkedin.com'], [Youtube, 'YouTube', 'https://www.youtube.com']] as const
  if (!wide) return null // o layout mobile não tem rodapé
  return (
    <footer className="mx-auto mt-20 hidden w-full max-w-[1200px] px-6 md:block">
      <div className="bg-surface grid gap-y-8 p-10 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.2fr] lg:gap-y-0">
        {benefits.map(([l, t, d]) => (
          <div key={t} className="border-accent-strong/60 px-6 first:pl-6 lg:border-r">
            <span aria-hidden className="bg-accent text-bg grid size-14 place-items-center rounded-full text-lg font-bold">{l}</span>
            <h2 className="mt-4 text-base font-bold">{t}</h2>
            <p className="text-muted mt-2 text-sm leading-6">{d}</p>
          </div>
        ))}
        <form onSubmit={submit} className="min-w-0 px-6" noValidate>
          <h2 className="text-base font-bold leading-5">Antecipe-se ao próximo lançamento</h2>
          <div className="mt-3 flex">
            <label htmlFor="newsletter" className="sr-only">E-mail</label>
            <input id="newsletter" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="digite seu e-mail..." aria-describedby="newsletter-msg"
              className="bg-bg text-ink h-10 min-w-0 flex-1 px-3 text-sm" />
            <button type="submit" className="bg-accent text-bg px-4 text-sm font-bold">Enviar</button>
          </div>
          <p id="newsletter-msg" role="status" className="text-muted mt-3 text-sm leading-5">{msg || 'Receba lançamentos selecionados, histórias de criadores e novidades do mercado.'}</p>
        </form>
      </div>
      <div className="bg-[#3a2314] grid items-center gap-6 px-10 py-6 text-sm md:grid-cols-2 lg:grid-cols-4">
        <span className="font-bold tracking-[0.3em]">KURIO</span>
        <span>Feito para colecionadores, criadores e cultura</span>
        <span>contato@email.com</span>
        <span>+55 11 4002 8922</span>
      </div>
      <div className="bg-surface grid gap-6 px-10 py-8 md:grid-cols-2 lg:grid-cols-4">
        <nav aria-labelledby="f-perfil"><h2 id="f-perfil" className="text-base font-bold">Meu perfil</h2>
          <ul className="mt-3 space-y-2"><li><Link to="/perfil" className="text-sm hover:text-accent">Meu perfil</Link></li><Soon>Minha coleção</Soon><Soon>Atividade</Soon><Soon>Estúdio do criador</Soon><Soon>Lista de interesse</Soon></ul></nav>
        <nav aria-labelledby="f-ajuda"><h2 id="f-ajuda" className="text-base font-bold">Central de ajuda</h2>
          <ul className="mt-3 space-y-2"><Soon>Central de ajuda</Soon><Soon>Como comprar NFTs</Soon><Soon>Carteira e segurança</Soon><Soon>Política do mercado</Soon><Soon>Denunciar item</Soon></ul></nav>
        <nav aria-labelledby="f-colecoes"><h2 id="f-colecoes" className="text-base font-bold">Coleções</h2>
          <ul className="mt-3 space-y-2">{CATEGORIES.slice(0, 5).map((c) => <li key={c}><Link to="/" search={{ category: c, sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" className="text-sm hover:text-accent">{c}</Link></li>)}</ul></nav>
        <div>
          <h2 className="text-base font-bold">Redes sociais</h2>
          <ul className="mt-3 flex gap-2">{social.map(([Icon, name, href]) => <li key={name}><a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} (abre em nova aba)`} className="border-accent-strong hover:bg-accent/10 grid size-9 place-items-center rounded border"><Icon /></a></li>)}</ul>
          <h2 className="mt-6 text-base font-bold">Carteiras compatíveis</h2>
          <p className="border-line text-accent mt-3 inline-block rounded border bg-bg px-2 py-1 text-[10px] font-bold tracking-wide">METAMASK · WALLETCONNECT · COINBASE</p>
        </div>
      </div>
      <p className="text-muted py-6 text-center text-xs">© 2026 Kurio. Propriedade digital para todos.</p>
    </footer>
  )
}
