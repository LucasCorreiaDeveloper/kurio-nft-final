const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
/** "29 Jul, 2026" como no recibo do layout. */
export const formatDate = (iso: string) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}, ${d.getFullYear()}` }
/** "0xA91F…E82C" */
export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 6)}…${h.slice(-4)}` : h)
export const shortAddress = shortHash
export const explorerUrl = (network: string, tx: string) =>
  network === 'Polygon' ? `https://polygonscan.com/tx/${tx}` : network === 'Solana' ? `https://solscan.io/tx/${tx}` : `https://etherscan.io/tx/${tx}`
export const explorerName = (network: string) => (network === 'Polygon' ? 'Polygonscan' : network === 'Solana' ? 'Solscan' : 'Etherscan')
