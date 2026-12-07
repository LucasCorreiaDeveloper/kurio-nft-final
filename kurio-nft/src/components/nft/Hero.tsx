import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

const slides = [
  { image: '/nfts/emerald-ape-hero.webp', srcSet: '/nfts/emerald-ape-hero-320.webp 320w, /nfts/emerald-ape-hero.webp 880w', alt: 'Macaco de óculos redondos e jaqueta verde' },
  { image: '/nfts/sage-nomad.webp', srcSet: '/nfts/sage-nomad-thumb.webp 160w, /nfts/sage-nomad-320.webp 320w, /nfts/sage-nomad.webp 480w', alt: 'Gorila de chapéu e moletom roxo' },
  { image: '/nfts/golden-beat.webp', srcSet: '/nfts/golden-beat-thumb.webp 160w, /nfts/golden-beat-320.webp 320w, /nfts/golden-beat.webp 480w', alt: 'Macaco laranja com fones de ouvido' },
]

export function Hero() {
  const [i, setI] = useState(0)
  const go = () => { const el = document.getElementById('catalogo'); el?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }) }
  return (
    <section aria-label="Destaque" className="relative grid grid-cols-[1fr_auto] items-center gap-4 max-md:rounded-3xl max-md:bg-gradient-to-br max-md:from-[#7a4c2d] max-md:to-[#2b1a12] max-md:p-4 md:min-h-[420px] md:grid-cols-[1fr_450px] md:gap-12 md:pl-14">
      <div className="md:pb-10">
        <p className="text-xs md:text-sm">Bem-vindo à Kurio</p>
        <h1 className="mt-3 text-xl font-bold leading-snug tracking-wide md:text-[43px] md:leading-[1.4]"><span className="md:hidden">SEJA DONO DA CULTURA DIGITAL</span><span className="max-md:hidden">SEJA DONO DO FUTURO<br />DA ARTE DIGITAL</span></h1>
        <p className="text-muted mt-3 max-w-[480px] text-xs leading-5 md:mt-5 md:text-sm md:leading-6"><span className="md:hidden">Descubra NFTs selecionados de criadores do mundo todo.</span><span className="max-md:hidden">Descubra NFTs selecionados de criadores emergentes e consagrados. Colecione arte digital rara, apoie artistas e tenha uma parte da cultura da internet.</span></p>
        <Button onClick={go} className="mt-4 md:mt-7 max-md:hidden">EXPLORAR</Button>
        <button type="button" onClick={go} className="text-accent mt-3 inline-flex items-center gap-1 text-xs font-bold md:hidden">EXPLORAR <ArrowRight size={14} aria-hidden /></button>
        <div role="group" aria-label="Escolher destaque" className="mt-3 flex md:mt-12 md:justify-end">
          {slides.map((s, n) => (
            <button key={s.image} type="button" onClick={() => setI(n)} aria-label={`Destaque ${n + 1} de ${slides.length}`} aria-current={n === i} className="grid size-6 place-items-center">
              <span aria-hidden className={cn('size-2.5 rounded-full border border-accent', n === i ? 'bg-accent' : 'bg-transparent')} />
            </button>
          ))}
        </div>
      </div>
      <img src={slides[i].image} srcSet={slides[i].srcSet} sizes="(min-width: 768px) 450px, 128px" alt={slides[i].alt} width={880} height={880} fetchPriority="high" decoding="async" className="aspect-square w-32 rounded-2xl object-cover md:w-[450px] md:rounded-3xl" />
    </section>
  )
}
