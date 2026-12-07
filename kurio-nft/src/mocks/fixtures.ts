import type { Network, Nft } from '@/api/types'
import { mulberry32 } from './rng'

export const CATEGORIES = ['Arte digital', 'Fotografia', 'Música', 'Arte 3D', 'Colecionáveis', 'Generativa', 'Jogos', 'Assinaturas', 'Utilidade'] as const

type Family = 'emerald' | 'sage' | 'ivory' | 'golden'
const IMG: Record<Family, string> = {
  emerald: '/nfts/emerald-ape.webp', sage: '/nfts/sage-nomad.webp', ivory: '/nfts/ivory-baron.webp', golden: '/nfts/golden-beat.webp',
}
const ATTRS: Record<Family, string[]> = {
  emerald: ['Óculos', 'Esmeralda', 'Raro'], sage: ['Chapéu', 'Moletom roxo', 'Comum'],
  ivory: ['Brinco', 'Gola alta', 'Raro'], golden: ['Fones', 'Jaqueta', 'Épico'],
}
const NOUN_FAMILY: Record<string, Family> = {
  Ape: 'emerald', Nomad: 'sage', Bloom: 'sage', Baron: 'ivory', Vessel: 'ivory', Oracle: 'ivory',
  Beat: 'golden', Signal: 'golden', Frequency: 'golden', Warden: 'golden',
}

/** Itens que aparecem nos frames do Figma, com os mesmos preços. */
const NAMED: [string, number, string, string?][] = [
  ['Emerald Ape', 42, '1.19'], ['Sage Nomad', 9, '1.69'], ['Neon Vessel', 552, '1.99', '2.29'],
  ['Cosmic Bloom', 118, '1.29'], ['Violet Nomad', 314, '1.39'], ['Ivory Baron', 88, '1.79'],
  ['Golden Beat', 207, '0.99'], ['Golden Frequency', 71, '0.59'], ['Golden Signal', 160, '0.39'],
]
const ADJ = ['Emerald', 'Amber', 'Cobalt', 'Crimson', 'Lunar', 'Solar', 'Velvet', 'Neon', 'Cosmic', 'Violet', 'Ivory', 'Golden', 'Sage', 'Onyx', 'Coral', 'Indigo']
const NOUNS = Object.keys(NOUN_FAMILY)
const NETWORKS: Network[] = ['Ethereum', 'Ethereum', 'Polygon', 'Solana']
/** Posições do catálogo sem estoque algum (cenário "esgotado"): sempre os mesmos itens. */
export const SOLD_OUT_INDEXES = new Set([11, 37])

export function buildNfts(count = 120): Nft[] {
  const rnd = mulberry32(2026)
  const used = new Set<string>()
  const specs: { name: string; num: number; price: string; old?: string }[] = NAMED.map(([n, num, p, o]) => ({ name: n, num, price: p, old: o }))
  specs.forEach((s) => used.add(String(s.num).padStart(4, '0')))
  while (specs.length < count) {
    const num = 1 + Math.floor(rnd() * 999)
    const tok = String(num).padStart(4, '0')
    if (used.has(tok)) continue
    used.add(tok)
    const name = `${ADJ[Math.floor(rnd() * ADJ.length)]} ${NOUNS[Math.floor(rnd() * NOUNS.length)]}`
    const price = (0.02 + rnd() * rnd() * 12.28).toFixed(2)
    specs.push({ name, num, price })
  }
  const base = Date.parse('2026-09-30T12:00:00Z')
  return specs.map((s, i) => {
    const noun = s.name.split(' ')[1]
    const family = NOUN_FAMILY[noun] ?? 'sage'
    const tokenId = String(s.num).padStart(4, '0')
    const network = i === 0 ? 'Ethereum' : NETWORKS[Math.floor(rnd() * NETWORKS.length)]
    const out = SOLD_OUT_INDEXES.has(i)
    const e = (id: string, label: string, max: number) => ({ id, label, available: out ? 0 : id === '1-1' && i % 7 === 0 ? 0 : Math.max(1, Math.floor(rnd() * max) + 1) })
    return {
      id: tokenId,
      name: `${s.name} #${String(s.num).padStart(3, '0')}`,
      tokenId,
      collection: noun === 'Ape' ? 'Kurio Apes' : `Kurio ${noun}s`,
      category: CATEGORIES[Math.floor(rnd() * CATEGORIES.length)],
      network,
      price: s.price,
      oldPrice: s.old,
      rare: i === 2 || ATTRS[family][2] === 'Raro' && rnd() > 0.6,
      rating: i === 0 ? 4.8 : Math.round((4 + rnd()) * 10) / 10,
      ratingCount: i === 0 ? 19 : 3 + Math.floor(rnd() * 60),
      description: `Um colecionável digital finalizado à mão da coleção Kurio Editions, verificado na ${network}, com arte desbloqueável e acesso para colecionadores.`,
      attributes: ATTRS[family],
      image: IMG[family],
      gallery: i === 0 ? ['/nfts/emerald-ape-hero.webp', IMG[family], IMG[family], IMG[family]] : [IMG[family], IMG[family], IMG[family], IMG[family]],
      editions: [e('1-1', '1/1', 1), e('1-10', '1/10', 10), e('1-50', '1/50', 50), { id: 'open', label: 'ABERTA', available: out ? 0 : 999 }],
      version: 1,
      updatedAt: new Date(base - i * 3_600_000).toISOString(),
    }
  })
}

/** Marcadores de aba (Novos lançamentos / Em alta) derivados de forma estável. */
export const isNewTab = (n: Nft, i: number) => i < 18 && n.id.length > 0
export const trendScore = (n: Nft) => parseInt(n.tokenId, 10) * 7 % 101
