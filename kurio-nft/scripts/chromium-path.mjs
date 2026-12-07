// Uso opcional, só para ambientes sem acesso ao download do Playwright (ex.: sandbox sem rede para cdn.playwright.dev):
//   npm i --no-save @sparticuz/chromium
//   PW_CHROMIUM_PATH=$(node scripts/chromium-path.mjs) npx playwright test
// Em uma máquina normal use `npx playwright install chromium` e ignore este arquivo.
import chromium from '@sparticuz/chromium'
process.stdout.write(await chromium.executablePath())
