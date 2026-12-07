import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import './index.css'
import { router } from './router'
import { ApiError } from './api/client'
import { setReadyGate } from './api/gate'
import { installSessionExpiry } from './auth/expiry'

/** Política de cache/retry (documentada no README): 4xx não repete; rede/5xx repetem até 2x com backoff. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: (n, err) => err instanceof ApiError && err.retryable && n < 2,
      retryDelay: (n) => Math.min(500 * 2 ** n, 4000),
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
})

installSessionExpiry(router, queryClient)

function bootstrap() {
  // Os mocks só começam a baixar depois que o app crítico executou: baixá-los em paralelo disputava banda com o JS crítico
  // e piorou o desempenho no mobile simulado (veja lighthouse/RESULTS.md). A interface renderiza na hora (skeletons)
  // e as requisições esperam o portão.
  if (import.meta.env.VITE_ENABLE_MOCKS !== 'false') setReadyGate(import('./mocks/browser').then((m) => m.startMocks()))
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  )
}
bootstrap()
