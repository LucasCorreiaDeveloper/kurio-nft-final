import { ws } from 'msw'
import { toSocketIo } from '@mswjs/socket.io-binding'
import type { RealtimeEvent } from '@/api/types'
import { bus, db } from './db'

/**
 * Servidor Socket.IO simulado, na camada de rede (MSW + @mswjs/socket.io-binding).
 * Limitações documentadas: só o transporte WebSocket (sem long-polling), só o namespace "/",
 * sem salas/broadcast nativo (o envio é feito aqui, por conexão) e sem reconexão com recuperação de estado do servidor.
 */
/** O MSW remove o prefixo /socket.io/ da URL do cliente antes de comparar: o padrão casa só a origem. */
const link = ws.link(/^wss?:\/\/[^/]+\/$/)
const PING_MS = 20_000

type Name = 'nft.updated' | 'order.updated'
interface Client { userId: string | null; send: (name: Name, ev: RealtimeEvent) => void; close: () => void }
const clients = new Set<Client>()
let online = true
let subscribed = false

/** `order.updated` só vai ao dono do pedido; `nft.updated` é público. */
function deliver(name: Name, ev: RealtimeEvent, only?: string | null, force = false) {
  for (const c of clients) {
    if (only !== undefined && c.userId !== only) continue
    if (!force && name === 'order.updated' && ev.userId !== c.userId) continue
    c.send(name, ev)
  }
}

function subscribeOnce() {
  if (subscribed) return
  subscribed = true
  bus.on(({ name, event }) => deliver(name, event))
}

export const realtimeHandlers = [
  link.addEventListener('connection', (connection) => {
    // outras conexões WebSocket (ex.: HMR do Vite em desenvolvimento) seguem para o servidor real
    if (!new URL(connection.client.url).searchParams.has('EIO')) { connection.server.connect(); return }
    // indisponível: um servidor inacessível gera `error` + `close` (1006) no WebSocket. Um fechamento limpo antes do
    // handshake do Engine.IO só emite `close`, e o engine.io-client ficaria esperando o timeout de 20 s.
    if (!online) {
      setTimeout(() => {
        ;(connection.client as unknown as { socket: EventTarget }).socket.dispatchEvent(new Event('error'))
        connection.client.close(1006, 'Servidor de eventos indisponível')
      }, 20)
      return
    }
    subscribeOnce()
    const io = toSocketIo(connection)
    let userId: string | null = null
    // o binding não lê a autenticação do pacote CONNECT ("40{...}"): lemos aqui
    connection.client.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || !e.data.startsWith('40')) return
      try {
        const token = (JSON.parse(e.data.slice(2) || '{}') as { token?: string }).token
        userId = token && db.sessions[token] && !db.expiredTokens.includes(token) ? db.sessions[token].userId : null
      } catch { userId = null }
    })
    const client: Client = {
      get userId() { return userId },
      send: (name, ev) => io.client.emit(name, ev),
      close: () => connection.client.close(1012, 'Reinício do servidor'),
    } as Client
    clients.add(client)
    // Engine.IO v4: o servidor envia "2" (ping) a cada pingInterval; sem isso o cliente derruba a conexão
    const ping = setInterval(() => connection.client.send('2'), PING_MS)
    connection.client.addEventListener('close', () => { clearInterval(ping); clients.delete(client) })
  }),
]

/* ---------- controles para demonstração e testes ---------- */
export const connectedClients = () => clients.size
/** indisponibiliza o servidor de eventos: novas conexões são recusadas até `setRealtimeOnline(true)` */
export const setRealtimeOnline = (on: boolean) => { online = on }
/** derruba as conexões abertas (o cliente tenta reconectar sozinho) */
export const dropConnections = () => { [...clients].forEach((c) => c.close()); clients.clear() }
/** envia um evento arbitrário (duplicado, antigo, de outro usuário...) para exercitar a tolerância do cliente */
/** `force` ignora o filtro por dono (simula um servidor com defeito, para testar a guarda do cliente) */
export const emitRaw = (name: Name, ev: RealtimeEvent, onlyUserId?: string | null, force = false) => deliver(name, ev, onlyUserId, force)
export const resetRealtime = () => { online = true; dropConnections() }
