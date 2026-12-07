import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { http } from './client'
import { useUserId } from '@/auth/session'
import { toast } from '@/components/ui/toaster'

/** Dados privados sempre levam o id do usuário na chave: logout/troca de usuário não vaza cache. */
export const favoritesKey = (uid: string | null) => ['favorites', uid] as const

export function useFavorites() {
  const uid = useUserId()
  return useQuery({
    queryKey: favoritesKey(uid),
    queryFn: ({ signal }) => http.get<{ nftIds: string[] }>('/favorites', { signal }).then((r) => r.data.nftIds),
    enabled: !!uid,
  })
}

/** Atualização otimista com rollback em falha e anúncio acessível do resultado. */
export function useToggleFavorite() {
  const qc = useQueryClient()
  const uid = useUserId()
  const key = favoritesKey(uid)
  return useMutation({
    mutationFn: ({ nftId, on }: { nftId: string; on: boolean; name: string }) =>
      (on ? http.put(`/favorites/${nftId}`) : http.delete(`/favorites/${nftId}`)).then(() => undefined),
    onMutate: async ({ nftId, on }) => {
      await qc.cancelQueries({ queryKey: key })
      const previous = qc.getQueryData<string[]>(key) ?? [] // `undefined` não restauraria nada no cache
      qc.setQueryData<string[]>(key, (old = []) => (on ? [...new Set([...old, nftId])] : old.filter((i) => i !== nftId)))
      return { previous }
    },
    onSuccess: (_d, v) => toast(v.on ? `${v.name} adicionado aos favoritos.` : `${v.name} removido dos favoritos.`, 'success'),
    onError: (_e, v, ctx) => {
      qc.setQueryData(key, ctx?.previous)
      toast(`Não foi possível ${v.on ? 'salvar' : 'remover'} o favorito. A alteração foi desfeita.`, 'error')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}
