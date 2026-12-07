import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { tokenStore } from '@/api/client'
import { useToken, useUserId } from '@/auth/session'
import { toast } from '@/components/ui/toaster'
import { applyNftEvent, applyOrderEvent, createDedupe, reconcile, type NftEventData, type OrderEventData } from './apply'
import { openConnection, type ConnectionStatus } from './connection'

/** Estado observável da conexão (usado pelo aviso na tela e pelos testes). */
let status: ConnectionStatus = 'connecting'
const subs = new Set<() => void>()
export const realtimeStatus = { get: () => status, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f) } } }
const setStatus = (s: ConnectionStatus) => { status = s; subs.forEach((f) => f()) }

/**
 * Mantém a conexão enquanto a aplicação está aberta. A conexão é refeita quando o token muda (login, logout,
 * troca de usuário): listeners e eventos da sessão anterior são descartados e nunca atualizam dados do usuário novo.
 */
export function Realtime() {
  const qc = useQueryClient()
  const token = useToken()
  const uid = useUserId()
  const uidRef = useRef(uid)
  uidRef.current = uid
  const wasOffline = useRef(false)

  useEffect(() => {
    const dedupe = createDedupe()
    const alive = () => tokenStore.get() === token // eventos tardios de sessão encerrada são ignorados
    const conn = openConnection(token, {
      onNft: (ev) => { if (alive() && dedupe.isNew(ev.eventId)) applyNftEvent(qc, uidRef.current, ev as never as Parameters<typeof applyNftEvent>[2]) },
      onOrder: (ev) => { if (alive() && dedupe.isNew(ev.eventId)) applyOrderEvent(qc, uidRef.current, ev as never as Parameters<typeof applyOrderEvent>[2]) },
      onStatus: (s, reconnected) => {
        setStatus(s)
        if (s === 'offline') wasOffline.current = true
        if (s === 'online' && reconnected) { reconcile(qc); if (wasOffline.current) toast('Conexão em tempo real restabelecida. Valores atualizados.', 'success'); wasOffline.current = false }
      },
    })
    return () => { conn.close(); dedupe.clear(); setStatus('connecting') }
  }, [token, qc])
  return <RealtimeBanner />
}

/** Aviso (acessível) quando a conexão cai por mais de um instante: os valores podem estar desatualizados. */
function RealtimeBanner() {
  const s = useSyncExternalStore(realtimeStatus.subscribe, realtimeStatus.get)
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (s !== 'offline') { setShow(false); return }
    const t = setTimeout(() => setShow(true), 1200)
    return () => clearTimeout(t)
  }, [s])
  return (
    <div aria-live="polite" className="contents">
      {show && <p role="status" className="bg-surface-2 border-accent text-accent border-b px-4 py-2 text-center text-xs">Conexão em tempo real interrompida. Tentando reconectar… Os valores podem estar desatualizados.</p>}
    </div>
  )
}

export type { NftEventData, OrderEventData }
