import { useEffect, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError, http, tokenStore } from '@/api/client'
import type { Session } from '@/api/types'

export const sessionKey = ['session'] as const
export const useToken = () => useSyncExternalStore(tokenStore.subscribe, tokenStore.get, () => null)

/** A chave inclui o token: trocar de usuário nunca reaproveita a sessão anterior. */
export function useSession() {
  const token = useToken()
  const q = useQuery({
    queryKey: [...sessionKey, token],
    queryFn: ({ signal }) => http.get<Session>('/auth/session', { signal }).then((r) => r.data),
    enabled: !!token,
    staleTime: 5 * 60_000,
  })
  // token recusado pela API: descarta (falhas de rede mantêm o token e tentam de novo)
  useEffect(() => { if (q.error instanceof ApiError && q.error.status === 401) tokenStore.clear() }, [q.error])
  return q
}

/**
 * Estado de autenticação com um terceiro valor: `pending` (há token, mas a sessão ainda não foi confirmada).
 * Nesse intervalo o usuário NÃO deve ser tratado como visitante (carrinho local, botão Entrar, etc.).
 */
export function useAuth() {
  const token = useToken()
  const q = useSession()
  const user = token ? (q.data?.user ?? null) : null
  return { token, user, userId: user?.id ?? null, pending: !!token && !user, failed: !!token && !user && q.isError && !(q.error instanceof ApiError && q.error.status === 401) }
}

export const useUser = () => useAuth().user
export const useUserId = () => useAuth().userId
