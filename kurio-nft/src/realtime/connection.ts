import type { Socket } from 'socket.io-client'
import type { RealtimeEvent } from '@/api/types'
import { whenReady } from '@/api/gate'

export type ConnectionStatus = 'connecting' | 'online' | 'offline'
export interface Handlers {
  onNft: (ev: RealtimeEvent) => void
  onOrder: (ev: RealtimeEvent) => void
  onStatus: (s: ConnectionStatus, reconnected: boolean) => void
}

/** Opções de reconexão (backoff com jitter); testes podem acelerar com `setReconnectDelay`. */
let reconnectDelay = 800
export const setReconnectDelay = (ms: number) => { reconnectDelay = ms }

/**
 * Abre UMA conexão Socket.IO (transporte WebSocket) autenticada pelo token da sessão (ou anônima).
 * `close()` remove todos os listeners e desconecta: nada sobrevive ao ciclo de vida da sessão.
 *
 * O `socket.io-client` é carregado sob demanda: o engine.io captura `globalThis.WebSocket` ao ser avaliado,
 * então ele precisa carregar DEPOIS de o MSW instalar o interceptor (e sai do bundle inicial).
 */
export function openConnection(token: string | null, h: Handlers) {
  let closed = false
  let socket: Socket | null = null
  h.onStatus('connecting', false)
  void whenReady().then(() => import('socket.io-client')).then(({ io }) => {
    if (closed) return
    const s = io(window.location.origin, {
      path: '/socket.io', transports: ['websocket'], auth: token ? { token } : {},
      reconnection: true, reconnectionDelay: reconnectDelay, reconnectionDelayMax: reconnectDelay * 5, randomizationFactor: 0.3,
    })
    socket = s
    let everConnected = false
    s.on('connect', () => { h.onStatus('online', everConnected); everConnected = true })
    s.on('disconnect', () => h.onStatus('offline', false))
    s.on('connect_error', () => h.onStatus('offline', false))
    s.on('nft.updated', h.onNft)
    s.on('order.updated', h.onOrder)
  })
  return {
    close() {
      closed = true
      if (socket) { socket.removeAllListeners(); socket.io.removeAllListeners(); socket.disconnect() }
    },
  }
}
