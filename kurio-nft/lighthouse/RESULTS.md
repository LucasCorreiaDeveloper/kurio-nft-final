# Auditoria Lighthouse

Mediana de **3 medições** por página e perfil, em build otimizado (`npm run build` + `vite preview`) com os mocks MSW ativos no cenário padrão, carregando imagens, fontes e todas as funcionalidades. Um Chrome novo (sem cache) por medição.

## Metas
| Categoria | Meta |
|---|---|
| Performance | ≥ 90 |
| Accessibility | ≥ 95 |
| Best Practices | ≥ 95 |
| SEO | ≥ 90 |

## Início (`/`)

| Perfil | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| mobile (n=3) | 70 ⚠️ | 100 | 100 | 100 | 4.16 s | 0.000 | 436 ms |
| desktop (n=3) | 98 | 100 | 100 | 100 | 0.96 s | 0.001 | 3 ms |

## Detalhe do NFT (`/nft/0042`)

| Perfil | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| mobile (n=3) | 64 ⚠️ | 100 | 100 | 100 | 4.25 s | 0.000 | 574 ms |
| desktop (n=3) | 98 | 100 | 100 | 100 | 0.97 s | 0.000 | 13 ms |

## Atribuição do custo da camada de mocks (Início, mobile)

Build de controle com `VITE_ENABLE_MOCKS=false` (sem MSW; sem API a tela mostra o estado de erro, então serve **apenas** para atribuir custo, não como entrega).

| Build | Performance | FCP | LCP | TBT |
|---|---|---|---|---|
| Demonstração (com mocks) | 70 | 3.14 s | 4.16 s | 436 ms |
| Controle (sem mocks) | 88 | 2.81 s | 2.99 s | 111 ms |

Maiores custos de execução de script (mobile, CPU 4× mais lento): `browser.js` 866 ms; `Unattributable` 136 ms; `react.js` 557 ms; `http://localhost:4174/` 46 ms.

Relatórios completos: `lighthouse/reports/<página>-<perfil>-run<n>.html|json` (o prefixo `nomock` é o build de controle).

## Ferramentas e ambiente
- Lighthouse 13.5.0
- Navegador: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/153.0.8010.0 Safari/537.36
- Node v22.23.5; linux 6.18.44-fc-v880; 1 CPU(s) (Intel(R) Xeon(R) Processor @ 2.10GHz); 3.9 GB RAM
- Índice de benchmark do Lighthouse (CPU/memória do ambiente): 2259
- Estrangulamento: simulate (mobile: 4G lento simulado + CPU 4×; desktop: preset desktop)
- Data: 2026-11-27T10:31:20.500Z
- Configuração versionada: `lighthouse/config.mjs`; execução: `npm run lighthouse`.

Observação: pontuações de performance dependem da máquina que executa a medição; compare sempre o índice de benchmark acima. Há categorias abaixo da meta; veja a análise a seguir.

## Análise: resultados abaixo da meta

**Só Performance no perfil mobile fica abaixo de 90**; no desktop as duas páginas atingem a meta e Accessibility, Best Practices e SEO atingem a meta em todos os casos.

Causas identificadas (com evidência nos relatórios):
1. **Camada de mocks do build de demonstração (MSW)**: é o maior custo isolado. O build de controle sem MSW sobe de 70 para 88 no Início/mobile (tabela de atribuição). O MSW (≈ 464 KB, ≈ 169 KB comprimidos) executa centenas de milissegundos de script com a CPU 4× mais lenta do perfil mobile. Em produção, com uma API real, esse custo não existe; a spec exige a auditoria no build de demonstração, com os mocks e sem simplificações, por isso ele foi mantido.
2. **LCP dependente de dados**: no mobile o elemento LCP é a primeira imagem do catálogo (no Detalhe, a imagem principal), que só existe depois de JS → mocks → resposta da API → render, então não é descobrível no HTML inicial. O preload do hero (candidato a LCP no desktop) ajuda o desktop, mas não pode antecipar imagens que dependem da resposta.
3. **JavaScript do app**: centenas de milissegundos de execução (React, TanStack, Radix) sob CPU 4×; mesmo sem MSW o Início mobile fica perto, mas abaixo, da meta.

Já aplicado: bundle principal de ≈ 770 KB para ≈ 53 KB (rotas sob demanda e chunks de bibliotecas), render imediato com skeletons enquanto os mocks sobem, imagens responsivas (`srcset` 160/320/480 px, hero 320/880 px), preload do hero na home, remoção do zod do caminho crítico, seções só de desktop não renderizadas no mobile, alturas mínimas nos skeletons (o CLS do Detalhe/desktop caiu de 0,20 para 0).

Experimento descartado: iniciar o download dos mocks em paralelo com o JS crítico (script separado no HTML) **piorou** o mobile (≈ 60 contra ≈ 70), porque os 169 KB disputam a banda do 4G lento simulado com o JS crítico; foi revertido.

Próximos passos que não foram aplicados (ganho esperado, risco ou custo maiores): carregar Radix Select/Slider sob demanda; substituir a dependência `graphql` do MSW por um stub (frágil); app shell estático no HTML para antecipar o FCP; renderização no servidor; backend real no lugar dos mocks.

Variação entre execuções: ≈ ±5 pontos de Performance no mobile neste ambiente, por isso reportamos a mediana de 3 medições.
