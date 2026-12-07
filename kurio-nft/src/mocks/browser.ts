import { setupWorker } from 'msw/browser'
import { handlers } from './handlers'
import { connectedClients, dropConnections, emitRaw, realtimeHandlers, setRealtimeOnline } from './realtime'
import { bus, db, initDb, patchNft, resetDb, save, setOrderStatus } from './db'
import { tokenStore } from '@/api/client'
import { SCENARIOS, getScenario, setScenario, setSettleMs, type ScenarioName } from './scenarios'

/** API de controle usada por Playwright, demonstração e desenvolvimento. */
export interface KurioMocksApi {
  scenarios: Record<string, string>
  getScenario(): ScenarioName
  setScenario(name: ScenarioName): void
  /** restaura integralmente o cenário conhecido (dados, sessões, pedidos) */
  reset(): Promise<void>
  /** invalida os tokens ativos: a próxima chamada autenticada retorna SESSION_EXPIRED */
  expireSession(): void
  /** altera preço/estoque; reflete no REST e no evento nft.updated */
  patchNft(id: string, patch: Parameters<typeof patchNft>[1]): void
  onEvent: typeof bus.on
  /** tempo (ms) até um pedido pendente ser confirmado/recusado; use valores altos para testar o estado pendente */
  setSettleMs(ms: number): void
  /** confirma/recusa um pedido pendente (gera o evento order.updated) */
  settleOrder(id: string, status: 'confirmed' | 'rejected', reason?: string): void
  /** controles do Socket.IO simulado */
  realtime: { setOnline: typeof setRealtimeOnline; drop: typeof dropConnections; emit: typeof emitRaw; clients: typeof connectedClients }
  /** atalho de desenvolvimento: autentica um usuário de teste sem passar pela tela de login */
  loginAs(email: string): Promise<void>
}
declare global { interface Window { __kurioMocks?: KurioMocksApi } }

export async function startMocks() {
  await initDb()
  const worker = setupWorker(...handlers, ...realtimeHandlers)
  await worker.start({ onUnhandledRequest: 'bypass', serviceWorker: { url: '/mockServiceWorker.js' }, quiet: true })
  window.__kurioMocks = {
    scenarios: Object.fromEntries(Object.values(SCENARIOS).map((s) => [s.name, s.description])),
    getScenario: () => getScenario().name,
    setScenario,
    reset: resetDb,
    expireSession: () => { db.expiredTokens.push(...Object.keys(db.sessions)); save() },
    patchNft,
    onEvent: bus.on,
    setSettleMs,
    settleOrder: (id, status, reason) => { const o = db.orders.find((x) => x.id === id); if (o) setOrderStatus(o, status, reason) },
    realtime: { setOnline: setRealtimeOnline, drop: dropConnections, emit: emitRaw, clients: connectedClients },
    loginAs: async (email) => {
      const passwords: Record<string, string> = { 'lucas@kurio.dev': 'Senha@123', 'ana@kurio.dev': 'Senha@456' }
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: passwords[email] ?? '' }) })
      if (!res.ok) throw new Error(`Login de teste falhou (${res.status})`)
      tokenStore.set(((await res.json()) as { token: string }).token)
    },
  }
}
