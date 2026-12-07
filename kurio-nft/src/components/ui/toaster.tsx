import { useSyncExternalStore } from 'react'
import { X } from 'lucide-react'

type Kind = 'success' | 'error' | 'info'
interface Toast { id: number; message: string; kind: Kind }
let toasts: Toast[] = []
let seq = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function dismissToast(id: number) { toasts = toasts.filter((t) => t.id !== id); emit() }
export function toast(message: string, kind: Kind = 'info') {
  const id = ++seq
  toasts = [...toasts.slice(-3), { id, message, kind }]
  emit()
  setTimeout(() => dismissToast(id), kind === 'error' ? 7000 : 4500)
}

/** Regiões ao vivo persistentes: anunciam mutations e alterações em tempo real aos leitores de tela. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts)
  const render = (kinds: Kind[]) =>
    list.filter((t) => kinds.includes(t.kind)).map((t) => (
      <div key={t.id} className={`bg-surface-2 pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 text-sm shadow-lg ${t.kind === 'error' ? 'border-danger text-danger' : 'border-accent text-ink'}`}>
        <span className="flex-1">{t.message}</span>
        <button type="button" onClick={() => dismissToast(t.id)} aria-label="Fechar aviso" className="text-muted hover:text-accent"><X size={14} aria-hidden /></button>
      </div>
    ))
  return (
    <div className="pointer-events-none fixed bottom-24 right-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 md:bottom-6">
      <div aria-live="polite" className="flex flex-col gap-2">{render(['success', 'info'])}</div>
      <div aria-live="assertive" className="flex flex-col gap-2">{render(['error'])}</div>
    </div>
  )
}
