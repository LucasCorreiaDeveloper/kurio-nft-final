import { test as base, expect, type Locator, type Page } from '@playwright/test'

type Win = { __kurioMocks: any }
export const LUCAS = { email: 'lucas@kurio.dev', password: 'Senha@123', name: 'Lucas Colecionador' }
export const ANA = { email: 'ana@kurio.dev', password: 'Senha@456', name: 'Ana Curadora' }

export class App {
  constructor(public page: Page) {}

  get isMobile() { return (this.page.viewportSize()?.width ?? 1440) < 768 }

  /** abre uma rota e espera a camada de mocks (MSW) estar pronta; `scenario` ativa um cenário via URL */
  async open(path = '/', scenario?: string) {
    await this.page.goto(scenario ? `${path}${path.includes('?') ? '&' : '?'}mock=${scenario}` : path)
    await this.ready()
  }
  async ready() { await this.page.waitForFunction(() => !!(window as unknown as Win).__kurioMocks, undefined, { timeout: 20_000 }) }

  /* ---------- controles dos mocks ---------- */
  setScenario(name: string) { return this.page.evaluate((n) => (window as unknown as Win).__kurioMocks.setScenario(n), name) }
  patchNft(id: string, patch: unknown) { return this.page.evaluate(([i, p]) => (window as unknown as Win).__kurioMocks.patchNft(i, p), [id, patch] as const) }
  expireSession() { return this.page.evaluate(() => (window as unknown as Win).__kurioMocks.expireSession()) }
  setSettleMs(ms: number) { return this.page.evaluate((n) => (window as unknown as Win).__kurioMocks.setSettleMs(n), ms) }
  settleOrder(id: string, status: 'confirmed' | 'rejected', reason?: string) { return this.page.evaluate(([i, s, r]) => (window as unknown as Win).__kurioMocks.settleOrder(i, s, r), [id, status, reason] as const) }
  rt = {
    setOnline: (on: boolean) => this.page.evaluate((v) => (window as unknown as Win).__kurioMocks.realtime.setOnline(v), on),
    drop: () => this.page.evaluate(() => (window as unknown as Win).__kurioMocks.realtime.drop()),
    clients: () => this.page.evaluate(() => (window as unknown as Win).__kurioMocks.realtime.clients() as number),
    emit: (name: string, ev: unknown, userId?: string | null, force = false) => this.page.evaluate(([n, e, u, f]) => (window as unknown as Win).__kurioMocks.realtime.emit(n, e, u, f), [name, ev, userId, force] as const),
  }
  /** espera a conexão Socket.IO simulada abrir (uma por aba) */
  async socketOnline() { await expect.poll(() => this.rt.clients()).toBe(1) }

  /** consulta a API simulada como o usuário logado (o service worker do MSW atende) */
  api<T = any>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    return this.page.evaluate(async ([m, p, b]) => {
      const token = localStorage.getItem('kurio.token')
      const r = await fetch(`/api${p}`, { method: m, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: b ? JSON.stringify(b) : undefined })
      const t = await r.text()
      return { status: r.status, json: t ? JSON.parse(t) : null }
    }, [method, path, body] as const)
  }

  /* ---------- sessão ---------- */
  /** atalho: autentica sem passar pela tela de login (use `login` quando o login é o objeto do teste) */
  async loginAs(user = LUCAS) { await this.page.evaluate((e) => (window as unknown as Win).__kurioMocks.loginAs(e), user.email) }
  /** login pela interface (diálogo no desktop, tela cheia no mobile) */
  async login(user = LUCAS, redirect?: string) {
    await this.open(redirect ? `/login?redirect=${encodeURIComponent(redirect)}` : '/login')
    const form = this.page.getByRole('form', { name: 'Entrar' })
    await form.locator('input[name="email"]').fill(user.email)
    await form.locator('input[name="password"]').fill(user.password)
    await form.getByRole('button', { name: 'Entrar' }).click()
    // só devolve o controle quando a sessão existe (evita que a próxima navegação interrompa o login)
    await this.page.waitForFunction(() => !!localStorage.getItem('kurio.token'))
  }
  /** adiciona itens ao carrinho do usuário logado pela API */
  async seedCart(items: { nftId: string; editionId: string; quantity: number }[]) { for (const it of items) await this.api('POST', '/cart/items', it) }
  /** carrinho de visitante (antes de entrar) */
  seedGuestCart(items: { nftId: string; editionId: string; quantity: number }[]) {
    return this.page.addInitScript((i) => { if (!localStorage.getItem('kurio.guestCart')) localStorage.setItem('kurio.guestCart', JSON.stringify(i)) }, items)
  }

  /* ---------- catálogo ---------- */
  cards(): Locator { return this.page.getByRole('article') }
  resultCount(): Promise<number> {
    return this.page.getByRole('status', { name: 'Resultados da busca' }).textContent().then((t) => Number(/(\d+)/.exec(t ?? '')?.[1] ?? NaN))
  }
  async openFilters() { if (this.isMobile) await this.page.getByRole('button', { name: 'Abrir filtros' }).click() }
  async closeFilters() { if (this.isMobile) await this.page.getByRole('dialog').getByRole('button', { name: /^Ver / }).click() }
  /** aplica (ou remove) um filtro de coleção/rede pelo nome do botão */
  async toggleFilter(name: string) {
    await this.openFilters()
    await this.page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    await this.closeFilters()
  }
  async search(term: string) {
    if (this.isMobile) await this.page.getByRole('searchbox', { name: 'Buscar NFTs' }).fill(term)
    else { await this.page.getByRole('button', { name: 'Buscar NFTs' }).click(); await this.page.getByRole('textbox', { name: 'Termo de busca' }).fill(term); await this.page.keyboard.press('Enter') }
  }
  param(name: string) { return new URL(this.page.url()).searchParams.get(name) }

  /* ---------- compra ---------- */
  async connectWallet() {
    await this.page.getByRole('button', { name: /^Conectar (MetaMask|WalletConnect|Coinbase)/ }).click()
    await expect(this.page.locator('strong', { hasText: 'conectada' })).toBeVisible()
  }
  /** do formulário de pagamento até o diálogo de revisão pronto para confirmar */
  async openReview() {
    const pay = this.page.getByRole('form', { name: 'Pagamento' })
    await expect(pay.getByRole('button', { name: 'Confirmar compra' })).toBeEnabled()
    await this.connectWallet()
    await pay.getByRole('button', { name: 'Confirmar compra' }).click()
    const dialog = this.page.getByRole('dialog', { name: 'Revise seu pedido' })
    await expect(dialog.getByRole('button', { name: /^Confirmar|Verificar/ })).toBeEnabled()
    return dialog
  }
  /**
   * espera o app estabilizar visualmente: fontes carregadas e imagens RENDERIZADAS completas.
   * Imagens `loading="lazy"` viram eager (capturas completas ficam estáveis); as que estão em `display: none` são ignoradas.
   */
  async settle() {
    await this.page.evaluate(() => document.fonts.ready)
    await this.page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { (i as HTMLImageElement).loading = 'eager' }))
    await this.page.waitForFunction(
      () => Array.from(document.images).filter((i) => i.getBoundingClientRect().width > 0).every((i) => i.complete && i.naturalWidth > 0),
      undefined, { timeout: 15_000 },
    )
  }
}

export const test = base.extend<{ app: App }>({ app: async ({ page }, use) => { await use(new App(page)) } })
export { expect }
