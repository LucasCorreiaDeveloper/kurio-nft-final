import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import { http, tokenStore } from '@/api/client'
import type { Cart, Session } from '@/api/types'
import { guestCart, cartKey } from '@/features/cart/cart'
import { toast } from '@/components/ui/toaster'
import { clearPrivateData } from './actions'
import { sessionKey } from './session'
import { safeRedirect } from '@/lib/forms'

interface AuthResponse { token: string; session: Session }

/** Login/cadastro: troca de usuário limpa dados privados; carrinho do visitante é fundido; retorna ao fluxo anterior. */
export function useAuthSubmit(kind: 'login' | 'signup', redirect?: string) {
  const qc = useQueryClient()
  const router = useRouter()
  return useMutation({
    mutationFn: async (body: Record<string, string>) => (await http.post<AuthResponse>(`/auth/${kind}`, body)).data,
    onSuccess: async ({ token, session }) => {
      clearPrivateData(qc) // nunca reaproveita cache/subscriptions de outro usuário
      tokenStore.set(token)
      qc.setQueryData([...sessionKey, token], session)
      const guest = guestCart.get()
      if (guest.length) {
        try {
          const { data } = await http.post<Cart & { skipped: string[] }>('/cart/merge', { items: guest })
          qc.setQueryData(cartKey(session.user.id), { items: data.items, version: data.version })
          guestCart.clear()
          if (data.skipped.length) toast('Alguns itens do seu carrinho estavam indisponíveis e não foram mantidos.', 'info')
        } catch { toast('Não foi possível trazer o carrinho de visitante agora. Os itens continuam salvos neste dispositivo.', 'error') }
      }
      toast(kind === 'signup' ? 'Conta criada. Bem-vindo à Kurio!' : `Olá, ${session.user.displayName}!`, 'success')
      router.history.push(safeRedirect(redirect))
    },
  })
}
