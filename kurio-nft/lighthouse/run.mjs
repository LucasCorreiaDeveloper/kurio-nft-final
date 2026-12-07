// Uso: node lighthouse/run.mjs [--page inicio|detalhe] [--profile mobile|desktop] [--outDir dist] [--tag nomock]
// Requer o build otimizado (npm run build). Chrome: o instalado na máquina ou CHROME_PATH / PW_CHROMIUM_PATH.
// --outDir/--tag: build alternativo (ex.: sem os mocks, só para atribuir custo); os relatórios ganham o prefixo da tag.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import lighthouse from 'lighthouse'
import desktopConfig from 'lighthouse/core/config/desktop-config.js'
import * as chromeLauncher from 'chrome-launcher'
import { CATEGORIES, PAGES, PORT, PROFILES, RUNS } from './config.mjs'

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined }
const pages = PAGES.filter((p) => !arg('page') || p.name === arg('page'))
const profiles = PROFILES.filter((p) => !arg('profile') || p === arg('profile'))
const outDirBuild = arg('outDir') // build servido (padrão: dist)
const tag = arg('tag') ? `${arg('tag')}-` : ''
const chromePath = process.env.CHROME_PATH || process.env.PW_CHROMIUM_PATH
const outDir = new URL('./reports/', import.meta.url).pathname
mkdirSync(outDir, { recursive: true })

const stop = (proc) => { try { process.kill(-proc.pid) } catch { proc.kill() } }

async function startServer() {
  // um servidor antigo na mesma porta serviria OUTRO build e invalidaria a medição (já aconteceu): falha em vez de reutilizar
  let emUso = false
  try { await fetch(`http://localhost:${PORT}/`); emUso = true } catch { /* porta livre */ }
  if (emUso) throw new Error(`a porta ${PORT} já está em uso: encerre o servidor de preview anterior`)
  // detached: o servidor lidera um grupo de processos, para encerrar também o `vite` filho do `npx`
  const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', ...(outDirBuild ? ['--outDir', outDirBuild] : [])], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/`)).ok) return proc } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  stop(proc); throw new Error('servidor de preview não subiu')
}

const server = await startServer()
try {
  for (const page of pages) for (const profile of profiles) for (let run = 1; run <= RUNS; run++) {
    // Chrome novo a cada medição: sem cache nem estado entre execuções
    const chrome = await chromeLauncher.launch({ chromePath, chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] })
    try {
      const flags = { port: chrome.port, output: ['json', 'html'], logLevel: 'error', onlyCategories: CATEGORIES }
      const result = await lighthouse(`http://localhost:${PORT}${page.path}`, flags, profile === 'desktop' ? desktopConfig : undefined)
      const base = `${outDir}${page.name}-${profile}-${tag}run${run}`
      writeFileSync(`${base}.json`, result.report[0])
      writeFileSync(`${base}.html`, result.report[1])
      const c = result.lhr.categories
      console.log(`${page.name} ${profile} ${tag}#${run}: perf ${Math.round(c.performance.score * 100)} a11y ${Math.round(c.accessibility.score * 100)} bp ${Math.round(c['best-practices'].score * 100)} seo ${Math.round(c.seo.score * 100)}`)
    } finally { await chrome.kill() }
  }
} finally { stop(server) }
