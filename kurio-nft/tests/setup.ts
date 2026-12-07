import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { setupServer } from 'msw/node'
import { handlers } from '@/mocks/handlers'
import { realtimeHandlers, resetRealtime } from '@/mocks/realtime'
import { setReconnectDelay } from '@/realtime/connection'
import { initDb, resetDb } from '@/mocks/db'
import { setScenario } from '@/mocks/scenarios'
import { guestCart } from '@/features/cart/cart'
import { couponStore } from '@/features/cart/coupon'

// jsdom não implementa estas APIs usadas por Radix/Router.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.setPointerCapture ??= () => {}

export const server = setupServer(...handlers, ...realtimeHandlers)
setReconnectDelay(120)
beforeAll(async () => { await initDb(); server.listen({ onUnhandledRequest: 'error' }) })
beforeEach(async () => { resetRealtime(); localStorage.clear(); sessionStorage.clear(); guestCart.set([]); couponStore.set(null); await resetDb(); setScenario('default') })
afterEach(() => { cleanup(); server.resetHandlers() })
afterAll(() => server.close())
