import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { http, tokenStore } from '@/api/client'

/** Remove dados privados do cache (e cancela consultas em voo) ao sair, expirar ou trocar de usuário. */
export function clearPrivateData(qc: QueryClient) {
  const isPrivate = (k: readonly unknown[]) => ['session', 'favorites', 'cart', 'quote', 'orders', 'profile', 'wallets'].includes(String(k[0]))
  qc.cancelQueries({ predicate: (q) => isPrivate(q.queryKey) })
  qc.removeQueries({ predicate: (q) => isPrivate(q.queryKey) })
}

export function useLogout() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => http.post('/auth/logout').catch(() => undefined), // sair localmente mesmo se a API falhar
    onSettled: () => {
      tokenStore.clear(); clearPrivateData(qc)
      // saída explícita descarta o rascunho do pagamento (a expiração de sessão, ao contrário, o preserva para retomar)
      try { sessionStorage.removeItem('kurio.checkout'); sessionStorage.removeItem('kurio.orderAttempt') } catch { /* noop */ }
      void navigate({ to: '/', search: { sort: 'recent', tab: 'all', page: 1 } })
    },
  })
}
