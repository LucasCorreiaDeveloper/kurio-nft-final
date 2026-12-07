import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { createAppRouter } from '@/router'
import { ApiError } from '@/api/client'
import { installSessionExpiry } from '@/auth/expiry'

export async function renderApp(url = '/') {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [url] }))
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => e instanceof ApiError && e.retryable && n < 2, retryDelay: 10, refetchOnWindowFocus: false }, mutations: { retry: false } },
  })
  installSessionExpiry(router, queryClient)
  await router.load()
  const utils = render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)
  return { router, queryClient, ...utils }
}

export async function loginAs(email = 'lucas@kurio.dev', password = 'Senha@123') {
  const { tokenStore } = await import('@/api/client')
  const res = await fetch('http://localhost/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
  tokenStore.set(((await res.json()) as { token: string }).token)
}
