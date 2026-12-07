import { ApiError } from '@/api/client'

export type Errors = Record<string, string>
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Aceita só caminhos internos (evita redirecionamento aberto). */
export const safeRedirect = (r?: string) => (r && r.startsWith('/') && !r.startsWith('//') ? r : '/')

export const passwordProblem = (p: string) => (p.length < 8 ? 'Use ao menos 8 caracteres.' : !/\d/.test(p) || !/[a-zA-Z]/.test(p) ? 'Use letras e números.' : '')

/** Converte erros da API (422/409 com `fields`) em erros por campo; devolve a mensagem geral se não houver campos. */
export function apiErrors(e: unknown): { fields: Errors; general?: string } {
  if (e instanceof ApiError) {
    if (e.body.fields && Object.keys(e.body.fields).length) return { fields: e.body.fields }
    return { fields: {}, general: e.message }
  }
  return { fields: {}, general: 'Algo deu errado. Tente novamente.' }
}

/** Foca o primeiro campo inválido após a validação (feedback acessível por teclado). */
export const focusFirstInvalid = () => queueMicrotask(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
