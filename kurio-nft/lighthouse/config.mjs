// Configuração versionada da auditoria de performance e qualidade.
export const PORT = 4174
export const RUNS = 3 // medições por página e perfil; reportamos a MEDIANA de cada categoria
export const PAGES = [
  { name: 'inicio', path: '/' },
  { name: 'detalhe', path: '/nft/0042' },
]
export const PROFILES = ['mobile', 'desktop'] // mobile: Moto G Power + 4G lento simulado + CPU 4x; desktop: preset desktop do Lighthouse
export const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo']
export const TARGETS = { performance: 90, accessibility: 95, 'best-practices': 95, seo: 90 }
// Cenário padrão dos mocks (?mock=default não é necessário): latência 60–180 ms, dados determinísticos, build otimizado.
