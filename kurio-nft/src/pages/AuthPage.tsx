import { useEffect, useState, type FormEvent } from 'react'
import { Link, getRouteApi, useRouter } from '@tanstack/react-router'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/components/ui/toaster'
import { useAuthSubmit } from '@/auth/auth'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { EMAIL_RE, apiErrors, focusFirstInvalid, passwordProblem, safeRedirect, type Errors } from '@/lib/forms'
import { cn } from '@/lib/utils'

const loginRoute = getRouteApi('/login')
const signupRoute = getRouteApi('/cadastro')

const Google = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.500-.2-2.200H12v4.200h5.900a5 5 0 0 1-2.200 3.300v2.700h3.500c2.100-1.900 3.300-4.700 3.300-8z" /><path fill="#34A853" d="M12 23c3 0 5.400-1 7.200-2.700l-3.500-2.700c-1 .7-2.200 1-3.700 1-2.800 0-5.300-1.900-6.100-4.500H2.300v2.800A11 11 0 0 0 12 23z" /><path fill="#FBBC05" d="M5.900 14.100a6.600 6.600 0 0 1 0-4.200V7.100H2.300a11 11 0 0 0 0 9.800z" /><path fill="#EA4335" d="M12 5.400c1.600 0 3 .6 4.200 1.600l3.100-3.100A10.600 10.600 0 0 0 12 1 11 11 0 0 0 2.300 7.100l3.600 2.800C6.700 7.300 9.200 5.400 12 5.400z" /></svg>
const Facebook = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="#3b5998"><path d="M13.500 22v-8.200h2.800l.5-3.300h-3.300V8.400c0-1 .4-1.700 1.800-1.700h1.600V3.800c-.3 0-1.300-.1-2.400-.1-2.500 0-4.100 1.500-4.100 4.200v2.600H7.600v3.300h2.800V22z" /></svg>

/** Entrar com Google/Facebook está fora do escopo: o clique informa e nunca simula sucesso. */
function Social() {
  const soon = (n: string) => () => toast(`Entrar com ${n} não está disponível nesta demonstração. Use e-mail e senha.`, 'info')
  const cls = 'border-line text-muted hover:border-accent flex h-12 w-full items-center justify-center gap-3 rounded-md border text-sm'
  return (
    <>
      <p className="text-muted my-5 flex items-center gap-3 text-sm before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">Ou continue com</p>
      <div className="space-y-3">
        <button type="button" onClick={soon('Google')} className={cls}><Google /> Continuar com Google</button>
        <button type="button" onClick={soon('Facebook')} className={cls}><Facebook /> Continuar com Facebook</button>
      </div>
    </>
  )
}

function LoginForm({ redirect }: { redirect?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState('')
  const m = useAuthSubmit('login', redirect)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (m.isPending) return // evita envio duplicado
    const v: Errors = {}
    if (!EMAIL_RE.test(email.trim())) v.email = 'Informe um e-mail válido.'
    if (!password) v.password = 'Informe a senha.'
    setErrors(v); setGeneral('')
    if (Object.keys(v).length) return focusFirstInvalid()
    m.mutate({ email: email.trim(), password }, { onError: (err) => { const r = apiErrors(err); setErrors(r.fields); setGeneral(r.general ?? ''); focusFirstInvalid() } })
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Entrar" className="space-y-4">
      <TextField label="E-mail" name="email" hideLabel type="email" value={email} onChange={setEmail} error={errors.email} placeholder="contato@email.com" autoComplete="email" required />
      <TextField label="Senha" name="password" hideLabel type="password" value={password} onChange={setPassword} error={errors.password} placeholder="Senha" autoComplete="current-password" required />
      <div className="text-right"><button type="button" onClick={() => toast('A recuperação de senha não está disponível nesta demonstração.', 'info')} className="text-accent text-sm">Esqueceu a senha?</button></div>
      {general && <p role="alert" className="text-danger text-sm">{general}</p>}
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={m.isPending}>{m.isPending ? 'Entrando…' : 'Entrar'}</Button>
    </form>
  )
}

function SignupForm({ redirect }: { redirect?: string }) {
  const [v, setV] = useState({ username: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState('')
  const m = useAuthSubmit('signup', redirect)
  const set = (k: keyof typeof v) => (x: string) => setV((s) => ({ ...s, [k]: x }))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (m.isPending) return
    const er: Errors = {}
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(v.username.trim())) er.username = 'Use 3 a 20 caracteres: letras, números, ponto ou _.'
    if (!EMAIL_RE.test(v.email.trim())) er.email = 'Informe um e-mail válido.'
    const pp = passwordProblem(v.password); if (pp) er.password = pp
    if (v.password !== v.confirm) er.confirm = 'As senhas não coincidem.'
    setErrors(er); setGeneral('')
    if (Object.keys(er).length) return focusFirstInvalid()
    m.mutate({ username: v.username.trim(), email: v.email.trim(), password: v.password, confirm: v.confirm }, { onError: (err) => { const r = apiErrors(err); setErrors(r.fields); setGeneral(Object.keys(r.fields).length ? '' : (r.general ?? '')); focusFirstInvalid() } })
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Criar conta" className="space-y-4">
      <TextField label="Nome de usuário" name="username" hideLabel value={v.username} onChange={set('username')} error={errors.username} placeholder="Nome de usuário" autoComplete="username" required />
      <TextField label="E-mail" name="email" hideLabel type="email" value={v.email} onChange={set('email')} error={errors.email} placeholder="Digite seu e-mail" autoComplete="email" required />
      <TextField label="Senha" name="password" hideLabel type="password" value={v.password} onChange={set('password')} error={errors.password} placeholder="Senha" autoComplete="new-password" required />
      <TextField label="Confirmar senha" name="confirm" hideLabel type="password" value={v.confirm} onChange={set('confirm')} error={errors.confirm} placeholder="Confirmar senha" autoComplete="new-password" required />
      {general && <p role="alert" className="text-danger text-sm">{general}</p>}
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={m.isPending}>{m.isPending ? 'Criando…' : 'Criar conta'}</Button>
    </form>
  )
}

function AuthScreen({ mode, redirect }: { mode: 'login' | 'signup'; redirect?: string }) {
  useDocumentTitle(mode === 'login' ? 'Entrar' : 'Criar conta')
  const desktop = useMediaQuery('(min-width: 768px)')
  const router = useRouter()
  const [open, setOpen] = useState(true)
  useEffect(() => setOpen(true), [mode])
  const linkSearch = { redirect } as const
  const isLogin = mode === 'login'
  const form = isLogin ? <LoginForm redirect={redirect} /> : <SignupForm redirect={redirect} />

  if (desktop) {
    return (
      <>
      <div aria-hidden className="min-h-[60dvh]" />
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) router.history.push(safeRedirect(redirect)) }}>
        <DialogContent className="w-[min(92vw,420px)] px-8 pb-8 pt-10">
          <DialogTitle className="text-center text-lg font-bold">
            <Link to="/login" search={linkSearch} aria-current={isLogin ? 'page' : undefined} className={isLogin ? 'text-accent' : 'hover:text-accent'}>Entrar</Link>
            <span aria-hidden className="bg-accent mx-3 inline-block h-5 w-px align-middle" />
            <Link to="/cadastro" search={linkSearch} aria-current={!isLogin ? 'page' : undefined} className={!isLogin ? 'text-accent' : 'hover:text-accent'}>Criar conta</Link>
          </DialogTitle>
          <DialogDescription className="mb-6 mt-4 text-center text-sm">{isLogin ? 'Entre para gerenciar sua carteira, coleção e perfil de criador.' : 'Crie seu perfil de colecionador e conecte uma carteira quando quiser.'}</DialogDescription>
          {form}<Social />
        </DialogContent>
      </Dialog>
      </>
    )
  }
  return (
    <div className="bg-bg flex min-h-dvh flex-col px-6 pb-10 pt-16">
      <p aria-hidden className="text-center text-4xl font-bold tracking-[0.3em]">KURIO</p>
      <h1 className="mt-16 text-center text-lg font-bold">{isLogin ? 'Entrar' : 'Criar perfil de colecionador'}</h1>
      <div className="mt-8">{form}<Social /></div>
      <p className="text-muted mt-auto pt-10 text-center text-sm">
        {isLogin ? 'Novo na Kurio? ' : 'Já tem uma conta? '}
        <Link to={isLogin ? '/cadastro' : '/login'} search={linkSearch} className={cn('text-ink underline underline-offset-4')}>{isLogin ? 'Crie uma conta' : 'Entre'}</Link>
      </p>
    </div>
  )
}

export const LoginPage = () => <AuthScreen mode="login" redirect={loginRoute.useSearch().redirect} />
export const SignupPage = () => <AuthScreen mode="signup" redirect={signupRoute.useSearch().redirect} />
