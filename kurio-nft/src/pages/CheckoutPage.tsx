import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { useWallets } from '@/api/account'
import { ApiError, http } from '@/api/client'
import { useNftMap } from '@/api/nfts'
import { usePendingOrder } from '@/api/orders'
import { useQuote } from '@/api/quote'
import type { Network, Wallet } from '@/api/types'
import { useAuth } from '@/auth/session'
import { useCart } from '@/features/cart/cart'
import { useCoupon } from '@/features/cart/coupon'
import { CouponForm, SummaryLines } from '@/components/cart/Summary'
import { ReviewDialog } from '@/components/cart/ReviewDialog'
import { Field, SelectField, TextField } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Eth } from '@/components/Eth'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { NETWORKS } from '@/lib/catalog'
import { EMAIL_RE, focusFirstInvalid, type Errors } from '@/lib/forms'
import { shortAddress } from '@/lib/format'
import { cn } from '@/lib/utils'

const PROVIDERS = [['WalletConnect', 'W'], ['MetaMask', 'M'], ['Coinbase Wallet', 'C']] as const
const STORE = 'kurio.checkout'

interface Values { displayName: string; username: string; email: string; ens: string; profileName: string; referralCode: string; note: string }
interface Draft { v: Values; walletId: string; network: string; provider: string }

const build = (user: NonNullable<ReturnType<typeof useAuth>['user']>, wallets: Wallet[]): Draft => {
  const w = wallets.find((x) => x.kind === 'primary') ?? wallets[0]
  return {
    v: { displayName: user.displayName, username: user.username, email: user.email, ens: user.ens ?? '', profileName: w?.profileName ?? user.displayName, referralCode: w?.referralCode ?? '', note: '' },
    walletId: w?.id ?? '', network: w?.network ?? '', provider: w?.provider ?? '',
  }
}

/** Rascunho só é restaurado para o mesmo usuário (retomada após expirar a sessão sem vazar dados entre contas). */
const restore = (uid: string, wallets: Wallet[]): Draft | null => {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as { uid: string; draft: Draft } | null
    if (s?.uid === uid && wallets.some((w) => w.id === s.draft.walletId)) return s.draft
  } catch { /* ignora */ }
  return null
}

export function CheckoutPage() {
  useDocumentTitle('Pagamento')
  const router = useRouter()
  const { user } = useAuth()
  const cart = useCart()
  const wallets = useWallets()
  const coupon = useCoupon()
  const quote = useQuote(cart.items, coupon)
  const pending = usePendingOrder()
  const nfts = useNftMap(cart.items.map((i) => i.nftId))

  const [draft, setDraft] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<Errors>({})
  const [useOther, setUseOther] = useState(false)
  const [showCoupon, setShowCoupon] = useState(false)
  const [connected, setConnected] = useState<string | null>(null)
  const [connectError, setConnectError] = useState('')
  const [review, setReview] = useState(false)
  const connectBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!draft && user && wallets.data) setDraft(restore(user.id, wallets.data) ?? build(user, wallets.data))
  }, [user, wallets.data, draft])
  useEffect(() => { if (draft && user) { try { sessionStorage.setItem(STORE, JSON.stringify({ uid: user.id, draft })) } catch { /* noop */ } } }, [draft, user])

  const connect = useMutation({
    mutationFn: (provider: string) => http.post<{ connected: boolean; provider: string }>('/wallets/connect', { provider }).then((r) => r.data),
    onSuccess: (r) => { setConnected(r.provider); setConnectError('') },
    onError: (e) => { setConnected(null); setConnectError(e instanceof ApiError ? e.message : 'Não foi possível conectar a carteira.') },
  })
  const disconnect = useMutation({ mutationFn: () => http.post('/wallets/disconnect').then(() => undefined), onSuccess: () => setConnected(null) })

  const wallet = wallets.data?.find((w) => w.id === draft?.walletId)
  const setV = (k: keyof Values) => (x: string) => setDraft((d) => (d ? { ...d, v: { ...d.v, [k]: x } } : d))
  const pickWallet = (w: Wallet) => { setDraft((d) => (d ? { ...d, walletId: w.id, network: w.network, provider: w.provider } : d)); setConnected(null); setConnectError('') }
  const pickProvider = (p: string) => { setDraft((d) => (d ? { ...d, provider: p } : d)); setConnected(null); setConnectError('') }

  const blocked = cart.items.some((it) => { const ed = nfts[it.nftId]?.editions.find((e) => e.id === it.editionId); return !ed || it.quantity > ed.available })
  const hasPending = !!pending.data

  const validate = (d: Draft): Errors => {
    const e: Errors = {}
    if (!d.v.displayName.trim()) e.displayName = 'Informe o nome de exibição.'
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(d.v.username.trim())) e.username = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!d.network) e.network = 'Selecione uma rede.'
    if (!d.v.profileName.trim()) e.profileName = 'Informe o nome do perfil.'
    if (!/^[A-Za-z0-9-]{4,16}$/.test(d.v.referralCode.trim())) e.referralCode = 'Use 4 a 16 letras, números ou hífen.'
    if (!EMAIL_RE.test(d.v.email.trim())) e.email = 'Informe um e-mail válido.'
    if (!/^[a-z0-9][a-z0-9.-]{1,}$/.test(d.v.ens.trim().toLowerCase())) e.ens = 'Informe o nome ENS (ex.: seunome).'
    return e
  }
  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    if (!draft || !wallet) return
    const er = validate(draft)
    setErrors(er)
    if (Object.keys(er).length) return focusFirstInvalid()
    if (!connected) { setConnectError('Conecte a carteira para confirmar a compra.'); connectBtn.current?.focus(); return }
    setReview(true)
  }

  // ---- estados da página ----
  const back = <button type="button" onClick={() => router.history.back()} aria-label="Voltar" className="bg-surface-2 text-accent grid size-10 place-items-center rounded-full md:hidden"><ChevronLeft size={18} aria-hidden /></button>
  const head = (
    <>
      <nav aria-label="Trilha" className="hidden pt-6 text-sm font-bold md:block"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} className="hover:text-accent">Início</Link> / <Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo" className="hover:text-accent">Mercado</Link> / Pagamento</nav>
      <div className="flex items-center gap-4 px-4 pt-4 md:px-0 md:pt-0">{back}<h1 className="flex-1 pr-10 text-center text-lg font-bold md:sr-only">Pagamento com carteira</h1></div>
    </>
  )
  if (!user || cart.isLoading || wallets.isPending || !draft) {
    return <div>{head}<div role="status" aria-label="Carregando pagamento" className="mt-6 grid gap-4 px-4 md:grid-cols-2 md:px-0">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-14" />)}</div></div>
  }
  if (cart.items.length === 0) {
    return (
      <div>{head}
        <div className="px-4 py-20 text-center">
          <p className="text-xl font-bold">Seu carrinho está vazio</p>
          <p className="text-muted mt-2 text-sm">Adicione NFTs para finalizar uma compra.</p>
          <Button asChild className="mt-6"><Link to="/" search={{ sort: 'recent', tab: 'all', page: 1 }} hash="catalogo">Explorar NFTs</Link></Button>
        </div>
      </div>
    )
  }
  if (!wallets.data?.length || !wallet) {
    return (
      <div>{head}
        <div className="px-4 py-20 text-center">
          <p className="text-xl font-bold">Cadastre uma carteira para comprar</p>
          <p className="text-muted mt-2 text-sm">As compras usam uma das suas carteiras cadastradas.</p>
          <Button asChild className="mt-6"><Link to="/perfil/carteiras">Cadastrar carteira</Link></Button>
        </div>
      </div>
    )
  }

  const radioCard = 'bg-surface has-[:checked]:border-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent flex cursor-pointer items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-sm'
  return (
    <div className="pb-10">
      {head}
      {hasPending && (
        <div role="status" className="border-accent bg-accent/10 mx-4 mt-4 rounded-md border px-4 py-3 text-sm md:mx-0">
          <p className="font-bold">Você tem um pedido aguardando confirmação.</p>
          <p className="mt-1">Para evitar compras duplicadas, acompanhe-o antes de criar outro. <Link to="/pedido/$orderId" params={{ orderId: pending.data!.id }} className="text-accent font-bold underline">Ver pedido</Link></p>
        </div>
      )}
      <form onSubmit={submit} noValidate aria-label="Pagamento" className="mt-4 px-4 md:mt-6 md:grid md:grid-cols-[1fr_400px] md:gap-14 md:px-0">
        <section aria-labelledby="colecionador">
          <h2 id="colecionador" className="mb-5 text-lg font-bold">Perfil do colecionador</h2>
          <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <TextField label="Nome de exibição" name="displayName" required value={draft.v.displayName} onChange={setV('displayName')} error={errors.displayName} autoComplete="name" />
            <TextField label="Nome de usuário" name="username" required value={draft.v.username} onChange={setV('username')} error={errors.username} autoComplete="username" />
            <SelectField label="Rede" name="network" required value={draft.network} onChange={(n) => { setDraft({ ...draft, network: n }); setConnected(null) }} options={NETWORKS as readonly Network[]} placeholder="Selecione uma rede" error={errors.network} />
            <TextField label="Nome do perfil" name="profileName" required value={draft.v.profileName} onChange={setV('profileName')} error={errors.profileName} />
            <TextField label="Endereço da carteira" name="address" required value={wallet.address} onChange={() => undefined} hint="Vem da carteira selecionada. Edite em Carteiras." className="[&_input]:cursor-not-allowed [&_input]:opacity-80" />
            <TextField label="ENS ou carteira secundária (opcional)" name="secondaryRef" value={wallet.secondaryRef ?? ''} onChange={() => undefined} className="[&_input]:cursor-not-allowed [&_input]:opacity-80" />
            <TextField label="Código de indicação" name="referralCode" required value={draft.v.referralCode} onChange={setV('referralCode')} error={errors.referralCode} />
            <TextField label="E-mail" name="email" required type="email" value={draft.v.email} onChange={setV('email')} error={errors.email} autoComplete="email" />
            <Field label="Nome ENS" required error={errors.ens}>
              {(a) => (
                <div className="flex gap-3"><span aria-hidden className="bg-bg border-line text-muted flex h-12 items-center rounded-md border px-4 text-sm">.eth</span>
                  <input {...a} name="ens" value={draft.v.ens} onChange={(e) => setV('ens')(e.target.value)} aria-label="Nome ENS (sufixo .eth)" className="bg-bg border-line focus:border-accent aria-[invalid=true]:border-danger h-12 min-w-0 flex-1 rounded-md border px-4 text-sm" /></div>
              )}
            </Field>
          </div>
          <label className="mt-6 flex items-center gap-2 text-sm"><input type="checkbox" checked={useOther} onChange={(e) => setUseOther(e.target.checked)} className="accent-accent size-4" /> Usar outra carteira?</label>
          {useOther && (
            <fieldset className="mt-3 space-y-2">
              <legend className="mb-2 text-sm font-bold">Suas carteiras cadastradas</legend>
              {wallets.data.map((w) => (
                <label key={w.id} className={radioCard}>
                  <input type="radio" name="wallet" value={w.id} checked={w.id === wallet.id} onChange={() => pickWallet(w)} className="accent-accent" />
                  <span><strong className="block">{w.displayName}</strong><span className="text-muted block">{w.ens ? `${w.ens}.eth` : shortAddress(w.address)}</span><span className="text-muted block">Rede {w.network}</span></span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="mt-6">
            <label htmlFor="note" className="mb-2 block text-sm">Observação do colecionador (opcional)</label>
            <textarea id="note" value={draft.v.note} onChange={(e) => setV('note')(e.target.value)} rows={5} maxLength={280} className="bg-bg border-line focus:border-accent w-full max-w-[520px] rounded-md border p-3 text-sm" />
          </div>
        </section>

        <aside aria-label="Resumo do pedido" className="mt-10 md:mt-0">
          <h2 className="mb-3 text-lg font-bold">Seus NFTs</h2>
          <ul className="space-y-2" aria-label="Itens">
            {cart.items.map((it) => {
              const n = nfts[it.nftId]; const line = quote.data?.lines.find((l) => l.nftId === it.nftId && l.editionId === it.editionId)
              return (
                <li key={`${it.nftId}-${it.editionId}`} className="bg-surface flex items-center gap-3 rounded-md p-2 text-sm">
                  {n ? <img src={n.image} alt="" width={96} height={96} className="size-12 rounded-md object-cover" /> : <Skeleton className="size-12" />}
                  <span className="min-w-0 flex-1"><strong className="block truncate">{n?.name ?? `NFT ${it.nftId}`}</strong><span className="text-muted block text-xs">ID do token: #{n?.tokenId ?? it.nftId}</span></span>
                  <span className="text-muted">(x {it.quantity})</span>
                  <span className="text-accent font-bold">{line ? <Eth value={line.subtotal} /> : <Skeleton className="h-5 w-16" />}</span>
                </li>
              )
            })}
          </ul>
          <div className="mt-4">
            {showCoupon || coupon ? <CouponForm items={cart.items} /> : <button type="button" onClick={() => setShowCoupon(true)} className="text-sm">Tem um código promocional? <span className="text-accent underline">Aplique aqui</span></button>}
          </div>
          <SummaryLines quote={quote.data} loading={quote.isFetching} className="mt-5" />

          <fieldset className="mt-8">
            <legend className="mb-3 w-full text-center text-base font-bold">Carteira e rede</legend>
            <div className="space-y-2" role="radiogroup" aria-label="Tipo de carteira">
              {PROVIDERS.map(([p, letter]) => (
                <label key={p} className={radioCard}>
                  <span aria-hidden className="bg-surface-2 text-accent grid size-8 place-items-center rounded-full text-xs font-bold">{letter}</span>
                  <span className="flex-1">{p}</span>
                  <input type="radio" name="provider" value={p} checked={draft.provider === p} onChange={() => pickProvider(p)} className="accent-accent size-4" />
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 flex items-center justify-between gap-3 text-sm" aria-live="polite">
            <span>{connected ? <>Carteira <strong>conectada</strong> via {connected}</> : 'Carteira desconectada'}</span>
            {connected
              ? <Button type="button" size="sm" variant="outline" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>Desconectar</Button>
              : <Button ref={connectBtn} type="button" size="sm" variant="outline" disabled={!draft.provider || connect.isPending} onClick={() => connect.mutate(draft.provider)}>{connect.isPending ? 'Conectando…' : `Conectar ${draft.provider || 'carteira'}`}</Button>}
          </div>
          {connectError && <p role="alert" className="text-danger mt-2 text-sm">{connectError}</p>}

          <Button type="submit" size="lg" className={cn('mt-6 w-full max-md:rounded-full')} disabled={hasPending || !quote.data || quote.isFetching || blocked}>Confirmar compra</Button>
          {blocked && <p role="alert" className="text-danger mt-2 text-xs">Há itens sem estoque suficiente. <Link to="/carrinho" className="underline">Ajuste o carrinho</Link>.</p>}
        </aside>
      </form>

      <ReviewDialog open={review} onOpenChange={setReview} wallet={wallet} pageQuote={quote.data} nfts={nfts} onFieldErrors={(e) => { setErrors(e); focusFirstInvalid() }}
        body={{ walletId: wallet.id, network: draft.network as Network, provider: draft.provider as Wallet['provider'], collector: { displayName: draft.v.displayName.trim(), username: draft.v.username.trim(), email: draft.v.email.trim(), ens: draft.v.ens.trim().toLowerCase(), profileName: draft.v.profileName.trim(), referralCode: draft.v.referralCode.trim().toUpperCase(), note: draft.v.note.trim() || undefined } }} />
    </div>
  )
}
