import { fnv } from './rng'

export type ScenarioName =
  | 'default' | 'empty' | 'slow' | 'variable' | 'offline' | 'http-5xx' | 'http-4xx' | 'flaky'
  | 'favorites-fail' | 'wallet-refused' | 'payment-rejected' | 'price-changed' | 'sold-out' | 'timeout-after-create'

export interface Scenario {
  name: ScenarioName
  description: string
  latency: { min: number; max: number }
  /** respostas fora de ordem: cada requisição /nfts fica mais rápida que a anterior */
  outOfOrder?: boolean
  offline?: boolean
  /** status HTTP forçado em /api/nfts* e /api/cart* */
  httpStatus?: 400 | 500
  /** as 2 primeiras chamadas de cada rota falham com 503; depois recupera */
  flaky?: boolean
  emptyCatalog?: boolean
  failFavorites?: boolean
  walletRefused?: boolean
  checkout?: 'ok' | 'rejected' | 'price-changed' | 'sold-out' | 'timeout'
}

const base = { latency: { min: 60, max: 180 } }
export const SCENARIOS: Record<ScenarioName, Scenario> = {
  default: { name: 'default', description: 'Sucesso, latência baixa e determinística', ...base },
  empty: { name: 'empty', description: 'Catálogo sem resultados', ...base, emptyCatalog: true },
  slow: { name: 'slow', description: 'Rede lenta (2,5 s por requisição)', latency: { min: 2500, max: 2500 } },
  variable: { name: 'variable', description: 'Latência variável com respostas fora de ordem', latency: { min: 100, max: 100 }, outOfOrder: true },
  offline: { name: 'offline', description: 'Sem conexão (falha de rede)', ...base, offline: true },
  'http-5xx': { name: 'http-5xx', description: 'Erro 500 em catálogo e carrinho', ...base, httpStatus: 500 },
  'http-4xx': { name: 'http-4xx', description: 'Erro 400 em catálogo e carrinho', ...base, httpStatus: 400 },
  flaky: { name: 'flaky', description: '503 transitório nas 2 primeiras chamadas de cada rota', ...base, flaky: true },
  'favorites-fail': { name: 'favorites-fail', description: 'Mutations de favoritos falham com 500 (rollback)', ...base, failFavorites: true },
  'wallet-refused': { name: 'wallet-refused', description: 'Carteira recusa a conexão', ...base, walletRefused: true },
  'payment-rejected': { name: 'payment-rejected', description: 'Pagamento recusado após o pedido pendente', ...base, checkout: 'rejected' },
  'price-changed': { name: 'price-changed', description: 'Preço muda durante a compra (exige nova confirmação)', ...base, checkout: 'price-changed' },
  'sold-out': { name: 'sold-out', description: 'Edição esgota durante a compra', ...base, checkout: 'sold-out' },
  'timeout-after-create': { name: 'timeout-after-create', description: 'Pedido é criado, mas a resposta nunca chega (timeout)', ...base, checkout: 'timeout' },
}

const KEY = 'kurio.mock.scenario'
let current: ScenarioName = 'default'
try {
  const fromUrl = new URLSearchParams(location.search).get('mock')
  const stored = localStorage.getItem(KEY)
  const pick = (fromUrl ?? stored) as ScenarioName | null
  if (pick && pick in SCENARIOS) current = pick
  if (fromUrl && fromUrl in SCENARIOS) localStorage.setItem(KEY, fromUrl)
} catch { /* ambiente sem storage */ }

/** Tempo até o pedido pendente virar confirmado/recusado. Controlável para testes sensíveis a tempo. */
const DEFAULT_SETTLE_MS = 2500
let settleMs = DEFAULT_SETTLE_MS
export const getSettleMs = () => settleMs
export const setSettleMs = (ms: number) => { settleMs = ms }

export const getScenario = (): Scenario => SCENARIOS[current]
export function setScenario(name: ScenarioName) {
  if (!(name in SCENARIOS)) throw new Error(`Cenário desconhecido: ${name}`)
  current = name
  flakyCounts.clear(); requestSeq = 0; oneShots.clear(); settleMs = DEFAULT_SETTLE_MS
  try { localStorage.setItem(KEY, name) } catch { /* noop */ }
}

const flakyCounts = new Map<string, number>()
let requestSeq = 0
/** efeitos que valem uma vez por cenário (preço muda 1x, timeout 1x, ...) */
const oneShots = new Set<string>()
export const once = (key: string) => (oneShots.has(key) ? false : (oneShots.add(key), true))

/** Atraso determinístico: depende da URL (ou da ordem, no cenário fora de ordem). */
export function latencyFor(url: string, isCatalog: boolean): number {
  const s = getScenario()
  if (s.outOfOrder && isCatalog) { requestSeq += 1; return Math.max(60, 1600 - requestSeq * 450) }
  const { min, max } = s.latency
  if (min === max) return min
  return min + (parseInt(fnv(url), 16) % (max - min + 1))
}

export function shouldFlake(method: string, path: string): boolean {
  if (!getScenario().flaky) return false
  const k = `${method} ${path}`
  const n = (flakyCounts.get(k) ?? 0) + 1
  flakyCounts.set(k, n)
  return n <= 2
}
