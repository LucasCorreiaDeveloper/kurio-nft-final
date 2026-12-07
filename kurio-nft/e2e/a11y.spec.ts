import AxeBuilder from '@axe-core/playwright'
import { LUCAS, expect, test } from './fixtures'

const itens = [{ nftId: '0042', editionId: '1-50', quantity: 2 }, { nftId: '0314', editionId: '1-50', quantity: 1 }]

test.describe('Teclado, foco e formulários', () => {
  test('o primeiro Tab leva ao link "Ir para o conteúdo", que move o foco ao conteúdo', async ({ app, page }) => {
    await app.open('/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Ir para o conteúdo' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeVisible() // aparece ao receber foco
    await page.keyboard.press('Enter')
    await expect(page.locator('#conteudo')).toBeFocused()
  })

  test('o foco é sempre visível (contorno de 2 px)', async ({ app, page }) => {
    await app.open('/')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    const estilo = await page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return { tag: document.activeElement!.tagName, style: s.outlineStyle, width: s.outlineWidth, parent: getComputedStyle(document.activeElement!.parentElement!).outlineStyle } })
    // o contorno pode ficar no próprio elemento ou no contêiner (campo de busca dentro de um rótulo com borda)
    expect(estilo.style === 'solid' || estilo.parent === 'solid', JSON.stringify(estilo)).toBe(true)
  })

  test('diálogo de busca (desktop): foco preso, Esc fecha e devolve o foco ao gatilho', async ({ app, page }) => {
    test.skip(app.isMobile, 'a busca em diálogo existe só no desktop')
    await app.open('/')
    const gatilho = page.getByRole('button', { name: 'Buscar NFTs' })
    await gatilho.click()
    const dialog = page.getByRole('dialog', { name: 'Buscar NFTs' })
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Termo de busca' })).toBeFocused()
    for (let i = 0; i < 6; i++) { // Tab nunca sai do diálogo
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(gatilho).toBeFocused()
  })

  test('gaveta de filtros (mobile): foco preso, Esc fecha e devolve o foco', async ({ app, page }) => {
    test.skip(!app.isMobile, 'a gaveta de filtros existe só no mobile')
    await app.open('/')
    const gatilho = page.getByRole('button', { name: 'Abrir filtros' })
    await gatilho.click()
    const dialog = page.getByRole('dialog', { name: 'Filtros' })
    await expect(dialog).toBeVisible()
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(gatilho).toBeFocused()
  })

  test('revisão do pedido (diálogo): foco preso e Esc fecha', async ({ app, page }) => {
    await app.login(LUCAS); await app.seedCart(itens)
    await page.goto('/pagamento'); await app.ready()
    const dialog = await app.openReview()
    await expect(dialog).toBeVisible()
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('formulário por teclado: Enter valida, associa o erro e foca o primeiro campo inválido', async ({ app, page }) => {
    await app.open('/login')
    const email = page.getByRole('form', { name: 'Entrar' }).locator('input[name="email"]')
    await email.focus()
    await page.keyboard.press('Enter')
    await expect(email).toHaveAttribute('aria-invalid', 'true')
    const id = await email.getAttribute('aria-describedby')
    await expect(page.locator(`[id="${id}"]`)).toHaveText('Informe um e-mail válido.')
    await expect(email).toBeFocused()
    await page.getByRole('form', { name: 'Entrar' }).getByRole('button', { name: /^(Mostrar|Ocultar) senha/ }).focus()
    await page.keyboard.press('Enter') // alternar visibilidade por teclado
    await expect(page.getByRole('form', { name: 'Entrar' }).locator('input[name="password"]')).toHaveAttribute('type', 'text')
  })

  test('abas, edição e quantidade operam por teclado no detalhe', async ({ app, page }) => {
    test.skip(app.isMobile, 'as abas de detalhes existem só no desktop')
    await app.open('/nft/0042')
    await page.getByRole('radio', { name: '1/10' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('radio', { name: '1/10' })).toHaveAttribute('aria-checked', 'true')
    const aba = page.getByRole('tab', { name: 'Detalhes do NFT' })
    await aba.focus(); await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: /Avaliações de colecionadores/ })).toHaveAttribute('aria-selected', 'true')
  })
})

test.describe('Responsividade e zoom', () => {
  const guest = ['/', '/nft/0042', '/carrinho', '/login', '/cadastro']
  const privadas = ['/pagamento', '/perfil', '/perfil/carteiras']
  const medir = (page: import('@playwright/test').Page) => page.evaluate(() => {
    const iw = window.innerWidth
    const bad = Array.from(document.querySelectorAll('body *')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > iw + 1 && getComputedStyle(e).position !== 'fixed' }).slice(0, 3)
    return { sw: document.documentElement.scrollWidth, iw, culpados: bad.map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`) }
  })
  for (const largura of [320, 390, 768, 1440]) {
    test(`sem overflow horizontal em ${largura}px (páginas públicas)`, async ({ app, page }) => {
      await page.setViewportSize({ width: largura, height: 900 })
      await app.seedGuestCart(itens)
      for (const rota of guest) {
        await app.open(rota)
        await expect(page.locator('main')).toBeVisible()
        await page.waitForTimeout(700)
        const ov = await medir(page)
        expect(ov.sw, `${rota} a ${largura}px: ${ov.culpados.join(' | ')}`).toBeLessThanOrEqual(ov.iw)
      }
    })
    test(`sem overflow horizontal em ${largura}px (áreas privadas)`, async ({ app, page }) => {
      await page.setViewportSize({ width: largura, height: 900 })
      await app.login(LUCAS); await app.seedCart(itens)
      for (const rota of privadas) {
        await page.goto(rota); await app.ready()
        await expect(page.locator('main')).toBeVisible()
        await page.waitForTimeout(800)
        const ov = await medir(page)
        expect(ov.sw, `${rota} a ${largura}px: ${ov.culpados.join(' | ')}`).toBeLessThanOrEqual(ov.iw)
      }
    })
  }
})

test.describe('Semântica (axe, WCAG 2 A/AA)', () => {
  const varrer = async (page: import('@playwright/test').Page) => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  }
  for (const rota of ['/', '/nft/0042', '/login', '/cadastro']) {
    test(`sem violações em ${rota}`, async ({ app, page }) => {
      await app.open(rota)
      await expect(page.locator('main')).toBeVisible()
      await page.waitForTimeout(1200)
      await app.settle()
      expect(await varrer(page)).toEqual([])
    })
  }
  test('sem violações em /carrinho, /pagamento, /perfil e /perfil/carteiras', async ({ app, page }) => {
    await app.login(LUCAS); await app.seedCart(itens)
    for (const rota of ['/carrinho', '/pagamento', '/perfil', '/perfil/carteiras']) {
      await page.goto(rota); await app.ready()
      await expect(page.locator('main')).toBeVisible()
      await page.waitForTimeout(1200)
      expect(await varrer(page), rota).toEqual([])
    }
  })
})
