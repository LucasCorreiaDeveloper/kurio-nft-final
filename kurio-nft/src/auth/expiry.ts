import type { QueryClient } from '@tanstack/react-query'
import type { AnyRouter } from '@tanstack/react-router'
import { setSessionExpiredHandler, tokenStore } from '@/api/client'
import { toast } from '@/components/ui/toaster'
import { clearPrivateData } from './actions'

/**
 * Sessão expirada (durante a navegação ou o checkout): limpa dados privados, avisa e leva ao login
 * guardando o destino atual em `redirect`, para retomar o fluxo (inclusive /pagamento) depois de entrar.
 */
export function installSessionExpiry(router: AnyRouter, qc: QueryClient) {
  let expiring = false
  setSessionExpiredHandler(() => {
    // respostas 401 em voo depois da primeira não podem sobrescrever o destino guardado
    if (expiring || !tokenStore.get()) return
    expiring = true
    const back = router.state.location.href
    tokenStore.clear()
    clearPrivateData(qc)
    toast('Sua sessão expirou. Entre novamente para continuar.', 'error')
    void router.navigate({ to: '/login', search: { redirect: back } }).finally(() => { expiring = false })
  })
  return () => setSessionExpiredHandler(null)
}
