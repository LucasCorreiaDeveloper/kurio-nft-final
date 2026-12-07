import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import type { ApiErrorBody } from './types'
import { whenReady } from './gate'

const TOKEN_KEY = 'kurio.token'
const subs = new Set<() => void>()
const notify = () => subs.forEach((fn) => fn())
export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t) } catch { /* storage indisponível */ } notify() },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY) } catch { /* noop */ } notify() },
  subscribe: (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } },
}

declare module 'axios' { interface InternalAxiosRequestConfig { _timer?: ReturnType<typeof setTimeout>; _ctl?: AbortController } }

export const http = axios.create({ baseURL: '/api' })
let timeoutMs = 8000
export const setHttpTimeout = (ms: number) => { timeoutMs = ms }

/** Timeout via AbortController (igual em navegador, MSW e testes): aborta, limpa o timer e vira ApiError retryable. */
http.interceptors.request.use(async (cfg: InternalAxiosRequestConfig) => {
  await whenReady() // o timeout só começa a contar depois que a camada de dados está pronta
  const ctl = new AbortController()
  const outer = cfg.signal as AbortSignal | undefined
  if (outer) { if (outer.aborted) ctl.abort(outer.reason); else outer.addEventListener('abort', () => ctl.abort(outer.reason), { once: true }) }
  cfg._ctl = ctl
  cfg._timer = setTimeout(() => ctl.abort(new DOMException('Tempo esgotado', 'TimeoutError')), timeoutMs)
  cfg.signal = ctl.signal
  return cfg
})
http.interceptors.response.use((res) => {
  clearTimeout(res.config._timer)
  // a API responde JSON; HTML aqui significa que a requisição não chegou à API (ex.: camada de dados ainda não ativa).
  // Vira um erro transitório (com nova tentativa automática) em vez de quebrar a tela ao ler campos inexistentes.
  if (typeof res.data === 'string' && /text\/html/i.test(String(res.headers?.['content-type'] ?? ''))) {
    throw new ApiError(502, { code: 'TRANSIENT', message: 'Resposta inesperada do servidor. Tente novamente.' })
  }
  return res
})

http.interceptors.request.use((cfg) => {
  const t = tokenStore.get()
  if (t) cfg.headers.set('Authorization', `Bearer ${t}`)
  return cfg
})

/** Erro normalizado: a UI nunca lida com AxiosError diretamente. */
export class ApiError extends Error {
  status: number
  body: ApiErrorBody
  isNetwork: boolean
  constructor(status: number, body: ApiErrorBody, isNetwork = false) {
    super(body.message)
    this.status = status
    this.body = body
    this.isNetwork = isNetwork
  }
  get retryable() { return this.isNetwork || this.status >= 500 || this.body.code === 'TRANSIENT' }
}

let onSessionExpired: (() => void) | null = null
export const setSessionExpiredHandler = (fn: (() => void) | null) => { onSessionExpired = fn }

http.interceptors.response.use(undefined, (err: AxiosError<ApiErrorBody>) => {
  clearTimeout(err.config?._timer)
  const timedOut = (err.config?._ctl?.signal.reason as { name?: string } | undefined)?.name === 'TimeoutError'
  if (axios.isCancel(err) && !timedOut) return Promise.reject(err) // cancelamento pedido pela própria UI/consulta
  if (!err.response) {
    const timeout = timedOut || err.code === 'ECONNABORTED'
    return Promise.reject(new ApiError(0, { code: 'TRANSIENT', message: timeout ? 'A requisição demorou demais.' : 'Sem conexão com o servidor.' }, true))
  }
  const body = err.response.data?.code ? err.response.data : { code: 'TRANSIENT' as const, message: 'Erro inesperado.' }
  if (body.code === 'SESSION_EXPIRED') onSessionExpired?.()
  return Promise.reject(new ApiError(err.response.status, body))
})
