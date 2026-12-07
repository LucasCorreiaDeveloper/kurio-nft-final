import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { http } from './client'
import type { User, Wallet, WalletInput } from './types'
import { sessionKey, useToken, useUserId } from '@/auth/session'

export const walletsKey = (uid: string | null) => ['wallets', uid] as const

export interface ProfileInput { displayName: string; username: string; email: string; ens: string; walletNickname: string }
export interface PasswordInput { current: string; next: string; confirm: string }

/** Alterações confirmadas atualizam a sessão em cache e permanecem após refresh (persistidas na API). */
function useSessionRefresh() {
  const qc = useQueryClient()
  const token = useToken()
  return (user: User) => qc.setQueryData([...sessionKey, token], (old: { expiresAt: string } | undefined) => ({ expiresAt: old?.expiresAt ?? new Date(Date.now() + 3600_000).toISOString(), user }))
}

export function useUpdateProfile() {
  const refresh = useSessionRefresh()
  return useMutation({ mutationFn: (b: ProfileInput) => http.patch<User>('/profile', b).then((r) => r.data), onSuccess: refresh })
}
export const useChangePassword = () => useMutation({ mutationFn: (b: PasswordInput) => http.put('/profile/password', b).then(() => undefined) })
export function useAvatar() {
  const refresh = useSessionRefresh()
  const upload = useMutation({ mutationFn: (dataUrl: string) => http.post<User>('/profile/avatar', { dataUrl }).then((r) => r.data), onSuccess: refresh })
  const remove = useMutation({ mutationFn: () => http.delete<User>('/profile/avatar').then((r) => r.data), onSuccess: refresh })
  return { upload, remove }
}

export function useWallets() {
  const uid = useUserId()
  return useQuery({ queryKey: walletsKey(uid), queryFn: ({ signal }) => http.get<{ items: Wallet[] }>('/wallets', { signal }).then((r) => r.data.items), enabled: !!uid })
}
export function useSaveWallet() {
  const qc = useQueryClient()
  const uid = useUserId()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: WalletInput }) => (id ? http.put<Wallet>(`/wallets/${id}`, input) : http.post<Wallet>('/wallets', input)).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: walletsKey(uid) }),
  })
}
