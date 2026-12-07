import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { UserRound } from 'lucide-react'
import { useAvatar, useChangePassword, useUpdateProfile } from '@/api/account'
import { useUser } from '@/auth/session'
import { AccountLayout, AccountSkeleton } from '@/components/account/AccountLayout'
import { Button } from '@/components/ui/button'
import { Field, TextField } from '@/components/ui/field'
import { toast } from '@/components/ui/toaster'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { EMAIL_RE, apiErrors, focusFirstInvalid, passwordProblem, type Errors } from '@/lib/forms'

const MAX_AVATAR = 400 * 1024
const ENS_RE = /^[a-z0-9][a-z0-9.-]{1,}$/

export function ProfilePage() {
  useDocumentTitle('Perfil do colecionador')
  const user = useUser()
  const update = useUpdateProfile()
  const changePwd = useChangePassword()
  const { upload, remove } = useAvatar()
  const file = useRef<HTMLInputElement>(null)

  const [v, setV] = useState({ displayName: '', username: '', email: '', ens: '', walletNickname: '' })
  const [pwd, setPwd] = useState({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const loaded = useRef<string | null>(null)
  // preenche o formulário quando o usuário chega (e quando troca de usuário), sem sobrescrever edição em curso
  useEffect(() => {
    if (user && loaded.current !== user.id) {
      loaded.current = user.id
      setV({ displayName: user.displayName, username: user.username, email: user.email, ens: user.ens ?? '', walletNickname: user.walletNickname ?? '' })
    }
  }, [user])

  const set = (k: keyof typeof v) => (x: string) => setV((s) => ({ ...s, [k]: x }))
  const setP = (k: keyof typeof pwd) => (x: string) => setPwd((s) => ({ ...s, [k]: x }))
  const busy = update.isPending || changePwd.isPending

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const er: Errors = {}
    if (!v.displayName.trim()) er.displayName = 'Informe o nome de exibição.'
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(v.username.trim())) er.username = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!EMAIL_RE.test(v.email.trim())) er.email = 'Informe um e-mail válido.'
    if (!ENS_RE.test(v.ens.trim().toLowerCase())) er.ens = 'Informe o nome ENS (ex.: seunome).'
    if (v.walletNickname.trim().length < 2) er.walletNickname = 'Informe o apelido da carteira.'
    const wantsPwd = !!(pwd.current || pwd.next || pwd.confirm)
    if (wantsPwd) {
      if (!pwd.current) er.current = 'Informe a senha atual.'
      const pp = passwordProblem(pwd.next); if (pp) er.next = pp
      if (pwd.next !== pwd.confirm) er.confirm = 'As senhas não coincidem.'
    }
    setErrors(er); setGeneral('')
    if (Object.keys(er).length) return focusFirstInvalid()
    try {
      await update.mutateAsync({ displayName: v.displayName.trim(), username: v.username.trim(), email: v.email.trim(), ens: v.ens.trim().toLowerCase(), walletNickname: v.walletNickname.trim() })
    } catch (err) { const r = apiErrors(err); setErrors(r.fields); setGeneral(r.general ?? ''); return focusFirstInvalid() }
    if (wantsPwd) {
      try { await changePwd.mutateAsync({ ...pwd }); setPwd({ current: '', next: '', confirm: '' }) }
      catch (err) { const r = apiErrors(err); setErrors(r.fields); setGeneral(r.general ?? ''); toast('Dados salvos, mas a senha não foi alterada.', 'error'); return focusFirstInvalid() }
    }
    toast(wantsPwd ? 'Perfil e senha atualizados.' : 'Perfil atualizado.', 'success')
  }

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    setAvatarError('')
    if (!f) return
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return setAvatarError('Envie uma imagem PNG, JPG ou WebP.')
    if (f.size > MAX_AVATAR) return setAvatarError('A imagem excede 400 KB.')
    const r = new FileReader()
    r.onload = () => upload.mutate(String(r.result), { onSuccess: () => toast('Avatar atualizado.', 'success'), onError: (err) => setAvatarError(apiErrors(err).fields.avatar ?? 'Não foi possível enviar o avatar.') })
    r.readAsDataURL(f)
  }

  if (!user) return <AccountLayout title="Perfil do colecionador"><AccountSkeleton /></AccountLayout>
  return (
    <AccountLayout title="Perfil do colecionador">
      <form onSubmit={submit} noValidate className="max-w-[880px]">
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          <TextField label="Nome de exibição" name="displayName" required value={v.displayName} onChange={set('displayName')} error={errors.displayName} autoComplete="name" />
          <TextField label="Nome de usuário" name="username" required value={v.username} onChange={set('username')} error={errors.username} autoComplete="username" />
          <TextField label="E-mail" name="email" required type="email" value={v.email} onChange={set('email')} error={errors.email} autoComplete="email" />
          <div>
            <Field label="Nome ENS" required error={errors.ens}>
              {(a) => (
                <div className="flex gap-3">
                  <span className="bg-bg border-line text-muted flex h-12 items-center rounded-md border px-4 text-sm" aria-hidden>.eth</span>
                  <input {...a} name="ens" value={v.ens} onChange={(e) => set('ens')(e.target.value)} aria-label="Nome ENS (sufixo .eth)" className="bg-bg border-line focus:border-accent aria-[invalid=true]:border-danger h-12 min-w-0 flex-1 rounded-md border px-4 text-sm" />
                </div>
              )}
            </Field>
          </div>
          <TextField label="Apelido da carteira" name="walletNickname" required value={v.walletNickname} onChange={set('walletNickname')} error={errors.walletNickname} />
          <div>
            <p id="avatar-label" className="mb-2 text-sm">Avatar</p>
            <div className="flex items-center gap-4" role="group" aria-labelledby="avatar-label">
              <span className="bg-surface-2 text-accent grid size-16 place-items-center overflow-hidden rounded-full">
                {user.avatarUrl ? <img src={user.avatarUrl} alt={`Avatar de ${user.displayName}`} className="size-full object-cover" /> : <UserRound size={24} aria-hidden />}
              </span>
              <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} className="sr-only" tabIndex={-1} aria-label="Selecionar imagem do avatar" data-testid="avatar-input" />
              <Button type="button" size="sm" onClick={() => file.current?.click()} disabled={upload.isPending}>{upload.isPending ? 'Enviando…' : 'Alterar'}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => remove.mutate(undefined, { onSuccess: () => toast('Avatar removido.', 'success') })} disabled={!user.avatarUrl || remove.isPending}>Remover</Button>
            </div>
            {avatarError && <p role="alert" className="text-danger mt-2 text-xs">{avatarError}</p>}
          </div>
        </div>

        <h2 className="mb-5 mt-10 text-base font-bold">Alterar senha</h2>
        <div className="grid max-w-[420px] gap-5">
          <TextField label="Senha atual" name="current" type="password" value={pwd.current} onChange={setP('current')} error={errors.current} autoComplete="current-password" />
          <TextField label="Nova senha" name="next" type="password" value={pwd.next} onChange={setP('next')} error={errors.next} autoComplete="new-password" hint="Mínimo de 8 caracteres, com letras e números." />
          <TextField label="Confirmar nova senha" name="confirm" type="password" value={pwd.confirm} onChange={setP('confirm')} error={errors.confirm} autoComplete="new-password" />
        </div>
        {general && <p role="alert" className="text-danger mt-5 text-sm">{general}</p>}
        <Button type="submit" className="mt-8" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</Button>
      </form>
    </AccountLayout>
  )
}
