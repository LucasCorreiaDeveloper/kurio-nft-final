import { useState, type FormEvent } from 'react'
import { useSaveWallet, useWallets } from '@/api/account'
import type { Wallet, WalletInput } from '@/api/types'
import { AccountLayout, AccountSkeleton } from '@/components/account/AccountLayout'
import { Button } from '@/components/ui/button'
import { Field, SelectField, TextField } from '@/components/ui/field'
import { toast } from '@/components/ui/toaster'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { NETWORKS } from '@/lib/catalog'
import { EMAIL_RE, apiErrors, focusFirstInvalid, type Errors } from '@/lib/forms'

const PROVIDERS = ['MetaMask', 'WalletConnect', 'Coinbase Wallet'] as const
const empty = { displayName: '', nickname: '', network: '', profileName: '', address: '', secondaryRef: '', provider: '', referralCode: '', email: '', ens: '' }
type Values = typeof empty

const fromWallet = (w?: Wallet): Values => (w ? { displayName: w.displayName, nickname: w.nickname, network: w.network, profileName: w.profileName, address: w.address, secondaryRef: w.secondaryRef ?? '', provider: w.provider, referralCode: w.referralCode, email: w.email, ens: w.ens } : empty)

function validate(v: Values): Errors {
  const e: Errors = {}
  if (!v.displayName.trim()) e.displayName = 'Informe o nome de exibição.'
  if (!v.nickname.trim()) e.nickname = 'Informe o apelido da carteira.'
  if (!v.network) e.network = 'Selecione uma rede.'
  if (!v.profileName.trim()) e.profileName = 'Informe o nome do perfil.'
  if (!/^0x[a-fA-F0-9]{40}$/.test(v.address.trim())) e.address = 'Endereço 0x inválido (40 caracteres hexadecimais).'
  if (!v.provider) e.provider = 'Selecione uma carteira.'
  if (!/^[A-Za-z0-9-]{4,16}$/.test(v.referralCode.trim())) e.referralCode = 'Use 4 a 16 letras, números ou hífen.'
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'Informe um e-mail válido.'
  if (!/^[a-z0-9][a-z0-9.-]{1,}$/.test(v.ens.trim().toLowerCase())) e.ens = 'Informe o nome ENS (ex.: seunome).'
  return e
}

function WalletForm({ kind, wallet, onSaved }: { kind: 'primary' | 'secondary'; wallet?: Wallet; onSaved?: () => void }) {
  const [v, setV] = useState<Values>(() => fromWallet(wallet))
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState('')
  const save = useSaveWallet()
  const set = (k: keyof Values) => (x: string) => setV((s) => ({ ...s, [k]: x }))
  const name = kind === 'primary' ? 'principal' : 'secundária'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (save.isPending) return
    const er = validate(v)
    setErrors(er); setGeneral('')
    if (Object.keys(er).length) return focusFirstInvalid()
    const input: WalletInput = { kind, displayName: v.displayName.trim(), nickname: v.nickname.trim(), network: v.network as WalletInput['network'], profileName: v.profileName.trim(), address: v.address.trim(), provider: v.provider as WalletInput['provider'], referralCode: v.referralCode.trim().toUpperCase(), email: v.email.trim(), ens: v.ens.trim().toLowerCase(), secondaryRef: v.secondaryRef.trim() || undefined }
    save.mutate({ id: wallet?.id, input }, {
      onSuccess: () => { toast(`Carteira ${name} salva.`, 'success'); onSaved?.() },
      onError: (err) => { const r = apiErrors(err); setErrors(r.fields); setGeneral(r.general ?? ''); focusFirstInvalid() },
    })
  }
  return (
    <form onSubmit={submit} noValidate aria-label={`Carteira ${name}`}>
      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <TextField label="Nome de exibição" name="displayName" required value={v.displayName} onChange={set('displayName')} error={errors.displayName} />
        <TextField label="Apelido da carteira" name="nickname" required value={v.nickname} onChange={set('nickname')} error={errors.nickname} />
        <SelectField label="Rede" name="network" required value={v.network} onChange={set('network')} options={NETWORKS} placeholder="Selecione uma rede" error={errors.network} />
        <TextField label="Nome do perfil" name="profileName" required value={v.profileName} onChange={set('profileName')} error={errors.profileName} />
        <TextField label="Endereço da carteira" name="address" required value={v.address} onChange={set('address')} error={errors.address} placeholder="Endereço 0x da carteira" />
        <TextField label="ENS ou carteira secundária (opcional)" name="secondaryRef" value={v.secondaryRef} onChange={set('secondaryRef')} error={errors.secondaryRef} placeholder="ENS ou carteira secundária (opcional)" />
        <SelectField label="Tipo de carteira" name="provider" required value={v.provider} onChange={set('provider')} options={PROVIDERS} placeholder="Selecione uma carteira" error={errors.provider} />
        <TextField label="Código de indicação" name="referralCode" required value={v.referralCode} onChange={set('referralCode')} error={errors.referralCode} />
        <TextField label="E-mail" name="email" required type="email" value={v.email} onChange={set('email')} error={errors.email} />
        <Field label="Nome ENS" required error={errors.ens}>
          {(a) => (
            <div className="flex gap-3">
              <span aria-hidden className="bg-bg border-line text-muted flex h-12 items-center rounded-md border px-4 text-sm">.eth</span>
              <input {...a} name="ens" value={v.ens} onChange={(e) => set('ens')(e.target.value)} aria-label="Nome ENS (sufixo .eth)" className="bg-bg border-line focus:border-accent aria-[invalid=true]:border-danger h-12 min-w-0 flex-1 rounded-md border px-4 text-sm" />
            </div>
          )}
        </Field>
      </div>
      {errors.kind && <p role="alert" className="text-danger mt-4 text-sm">{errors.kind}</p>}
      {general && <p role="alert" className="text-danger mt-4 text-sm">{general}</p>}
      <Button type="submit" className="mt-6" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Salvar carteira'}</Button>
    </form>
  )
}

export function WalletsPage() {
  useDocumentTitle('Carteiras')
  const { data, isPending, isError, refetch } = useWallets()
  const [addingSecondary, setAddingSecondary] = useState(false)
  const [sameAsPrimary, setSameAsPrimary] = useState(false)
  const primary = data?.find((w) => w.kind === 'primary')
  const secondary = data?.find((w) => w.kind === 'secondary')

  return (
    <AccountLayout title="">
      {isPending ? <AccountSkeleton /> : isError ? (
        <div role="alert" className="bg-surface rounded-md p-6"><p className="font-bold">Não foi possível carregar suas carteiras.</p><Button className="mt-4" onClick={() => void refetch()}>Tentar novamente</Button></div>
      ) : (
        <div className="max-w-[880px] space-y-12">
          <section aria-labelledby="w-main">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div><h2 id="w-main" className="text-base font-bold">Carteira principal</h2><p className="text-muted mt-1 text-sm">Estas carteiras ficam disponíveis no pagamento e para receber NFTs comprados.</p></div>
            </div>
            <WalletForm key={primary?.id ?? 'new-primary'} kind="primary" wallet={primary} />
          </section>
          <section aria-labelledby="w-sec">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
              <div><h2 id="w-sec" className="text-base font-bold">Carteira secundária</h2>
                {!secondary && !addingSecondary && <p className="text-muted mt-1 text-sm">Você ainda não adicionou uma carteira secundária.</p>}</div>
              {!secondary && (
                <div className="flex items-center gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={sameAsPrimary} onChange={(e) => { setSameAsPrimary(e.target.checked); if (e.target.checked) setAddingSecondary(false) }} className="accent-accent size-4" /> Igual à carteira principal</label>
                  <Button type="button" variant="ghost" size="sm" className="text-accent" disabled={sameAsPrimary || addingSecondary} onClick={() => setAddingSecondary(true)}>Adicionar</Button>
                </div>
              )}
            </div>
            {secondary ? <WalletForm key={secondary.id} kind="secondary" wallet={secondary} /> : addingSecondary ? <WalletForm kind="secondary" onSaved={() => setAddingSecondary(false)} /> : sameAsPrimary ? <p className="text-muted text-sm">A carteira secundária usará os mesmos dados da principal.</p> : null}
          </section>
        </div>
      )}
    </AccountLayout>
  )
}
