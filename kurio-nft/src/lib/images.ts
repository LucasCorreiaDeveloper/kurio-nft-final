/** srcset das imagens de NFT (160/320/480 px): o navegador baixa só o tamanho necessário para a tela. */
export function nftSrcSet(src: string): string | undefined {
  const m = /^(\/nfts\/(?:emerald-ape|sage-nomad|ivory-baron|golden-beat))\.webp$/.exec(src)
  return m ? `${m[1]}-thumb.webp 160w, ${m[1]}-320.webp 320w, ${src} 480w` : undefined
}
/** Tamanhos de exibição: cartões do catálogo (2 colunas no mobile, 3 no desktop). */
export const CARD_SIZES = '(min-width: 768px) 240px, 45vw'
