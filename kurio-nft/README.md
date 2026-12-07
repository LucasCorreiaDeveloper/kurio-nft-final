# Kurio — Marketplace de NFTs

Frontend do desafio "Marketplace de NFTs" (React + TypeScript), com APIs, autenticação, carteiras, pagamentos e tempo real **simulados na camada de rede (MSW)**. Telas: Início, Detalhes do NFT, Carrinho, Pagamento, Confirmação de pedido, Login, Cadastro, Perfil e Carteiras, em desktop, tablet e mobile.

| Verificação | Resultado |
|---|---|
| Vitest (integração com MSW) | 80 de 80 |
| Teste de fumaça dos handlers REST | 29 de 29 |
| Playwright (Chromium, desktop + mobile) | 178 passam, 4 pulados de propósito (cada um só existe em um dos layouts) |
| Lighthouse (mediana de 3 medições) | Accessibility 100, Best Practices 100 e SEO 100 em todas as páginas e perfis. Performance: **desktop 98** (Início e Detalhe); **mobile abaixo da meta** (Início 70, Detalhe 64). Causas medidas em [`lighthouse/RESULTS.md`](lighthouse/RESULTS.md) |

## Como rodar
```bash
npm install
npm run dev                # mocks MSW ativos por padrão (VITE_ENABLE_MOCKS=false desativa)
npm run build && npm run preview   # build de demonstração (mocks ativos)
npm test                   # Vitest: 80 testes de integração
npm run smoke:mocks        # 29 verificações dos handlers REST em Node
npx playwright install chromium && npm run test:e2e   # E2E + regressão visual (veja "Etapa 7")
npm run lighthouse         # build + 3 medições por página/perfil + RESULTS.md (veja "Etapa 8")
```
Credenciais fictícias: `lucas@kurio.dev` / `Senha@123` e `ana@kurio.dev` / `Senha@456`. Cupons: `LANCAMENTO10`, `KURIO5`, `EXPIRADO20` (expirado).
Cenários dos mocks (rede lenta, falhas, preço alterado...): `?mock=<nome>` ou `window.__kurioMocks`; lista e controles em "Etapa 2" e "Etapa 6".

## Stack (e onde cada tecnologia participa)
| Responsabilidade | Tecnologia (versão) | Uso real |
|---|---|---|
| Interface / linguagem | React 19, TypeScript 6 | todas as telas; tipos compartilhados entre transporte, estado e UI (`src/api/types.ts`) |
| Roteamento | TanStack Router 1.x | rotas, parâmetros de busca do catálogo na URL, proteção das rotas privadas, rotas sob demanda |
| Estado remoto | TanStack Query 5.x | consultas, mutations, cache por usuário/parâmetros, otimismo, invalidação por eventos |
| HTTP | Axios 1.x | todo REST passa por `src/api/client.ts` (erros normalizados, timeout, token) |
| Tempo real | Socket.IO client 4.8 | `nft.updated` e `order.updated` (`src/realtime`) |
| Estilo / componentes | Tailwind 4, componentes no padrão shadcn/ui (Radix) | `src/components/ui` |
| Mocking | MSW 2.15 + @mswjs/socket.io-binding 0.2 | REST e Socket.IO na camada de rede (`src/mocks`) |
| Testes | Vitest 5, Playwright 1.64, axe-core | `tests/` (integração) e `e2e/` |
| Auditoria | Lighthouse 13.5 | `lighthouse/` |
Build: Vite 8, Node 22. As versões exatas estão no `package-lock.json`.

## Arquitetura
```
src/
  api/        contratos tipados, cliente Axios, hooks de consulta/mutation (nfts, quote, orders, account, favorites), portão de inicialização
  auth/       sessão (useAuth: usuário | pendente | visitante), login/cadastro, expiração, logout com limpeza de cache
  features/   carrinho (visitante em localStorage, autenticado na API) e cupom
  realtime/   conexão Socket.IO por sessão, regras de aplicação de eventos (versão, duplicados, terminais), reconciliação
  components/ ui (shadcn/Radix), layout, nft, cart, account
  pages/      Início, Detalhe, Carrinho, Pagamento, Pedido, Login/Cadastro, Perfil, Carteiras
  mocks/      banco simulado (persistente, com reset), cenários, handlers REST, servidor Socket.IO, fixtures determinísticas
  lib/        dinheiro (decimal.js), formatação, formulários, catálogo
```
Responsabilidades: componentes **não** contêm respostas fictícias nem caminhos alternativos de negócio; toda diferença entre desenvolvimento, demonstração e testes vem da camada de rede (MSW) e de configuração. A única exceção intencional são utilitários de teste expostos em `window.__kurioMocks`.
Valores em ETH trafegam como **strings decimais** e todo cálculo usa `decimal.js`; quantidades são inteiras. A cotação da API (`POST /quote`) é a referência de subtotal, desconto, taxa e total, inclusive para visitantes.

## Política de cache, retries e sincronização
- **Cache** (`src/main.tsx`): `staleTime` 30 s, `gcTime` 5 min, sem refetch ao focar a janela. Chaves incluem **todos os parâmetros** da consulta e, para dados privados, o **id do usuário** (`['favorites', uid]`, `['cart', uid]`, `['wallets', uid]`, `['orders', uid, …]`); a sessão inclui o token.
- **Respostas obsoletas**: o `signal` do TanStack cancela requisições substituídas e a chave isola respostas por parâmetros, então uma resposta antiga nunca sobrescreve a consulta atual (testado com o cenário de respostas fora de ordem). `keepPreviousData` evita piscar a grade ao paginar.
- **Retries**: 4xx não repete; rede e 5xx repetem até 2 vezes com backoff (500 ms, 1 s). Mutations nunca repetem sozinhas; a criação de pedido é segura por **idempotência** (chave por tentativa, reutilizada no reenvio após timeout, nova quando o conteúdo muda). Uma resposta HTML no lugar de JSON (requisição que não chegou à API) vira erro transitório com nova tentativa, sem quebrar a tela.
- **Timeout**: 8 s por requisição, via `AbortController` (igual no navegador, no MSW e nos testes); só começa a contar depois que a camada de dados está pronta.
- **Atualização otimista com rollback**: favoritos, quantidade e remoção no carrinho.
- **Invalidação**: mutations invalidam `cart` e `quote`; eventos do Socket.IO atualizam o cache por versão e invalidam `quote`; ao terminar um pedido invalidam-se `cart`, `quote`, `nfts` e `orders`.
- **Tempo real e reconciliação**: eventos são aplicados só se a versão for maior que a do cache; `eventId` repetido é ignorado; confirmado/recusado são terminais; evento de outro usuário é descartado. Ao reconectar, `nfts`, `quote`, `cart`, `orders` e `favorites` são invalidados e os recursos ativos refazem a consulta REST. Um pedido pendente também é consultado a cada 1,5 s como rede de segurança.
- **Sessão**: expirar, sair ou trocar de usuário cancela e remove os dados privados do cache e reabre o socket com o novo token. Enquanto há token mas a sessão ainda não foi confirmada, o usuário **não** é tratado como visitante.

## Desvios em relação ao Figma e ajustes de acessibilidade
**Assets e tipografia**
- O arquivo do Figma não pôde ser lido diretamente (acesso automatizado bloqueado); o layout foi reproduzido a partir dos PNG exportados dos frames.
- **Imagens dos NFTs** (4 personagens e o hero): recortadas dos PNG dos frames (não são os arquivos originais), em WebP 160/320/480 px e hero 320/880 px. Substitua por `public/nfts/*` originais se os tiver.
- **Fonte**: Roboto Mono (self-hosted com `@fontsource-variable/roboto-mono`), escolhida pela aparência; os estilos "Ag Display/43 Bold" etc. informados são nomes de estilo, não da família.
- O logotipo é texto ("KURIO"); ícones vêm do `lucide-react` e de SVGs próprios (redes sociais, X, LinkedIn).
**Layout**
- Contagens de filtros (coleções/redes) são calculadas dos dados simulados e diferem dos números ilustrativos do desenho.
- Pagamento: o campo "Tipo de carteira" do desktop e as opções de "Carteira e rede" são o **mesmo** controle (rádios), para não duplicar.
- Rádios e caixas de seleção usam o controle nativo com a cor de destaque (o Figma desenha contornos escuros personalizados).
- Perfil, Carteiras e Confirmação no mobile não tinham frame: seguem o padrão visual das demais telas (menu lateral vira faixa rolável; recibo em uma coluna).
- Itens do menu mobile "Favoritos" e leitor de QR, páginas editoriais, suporte, atividade, ofertas e downloads estão **fora do escopo**: aparecem como no layout, porém desabilitados (ou avisam indisponibilidade) e nunca simulam sucesso.
**Acessibilidade (alterações em relação ao desenho)**
- Link "Ir para o conteúdo"; contorno de foco de 2 px em todos os controles (campos dentro de contêiner com borda desenham o contorno no contêiner).
- Alvos de toque ≥ 24 px (pontos do hero e do carrossel têm área maior que o ponto visível).
- Rótulos acessíveis em controles só com ícone; links de compartilhar usam ícones com `aria-label`; botões "em breve" são `disabled` com nome acessível; abas do catálogo com painel (`tabpanel`); título `h2` oculto do catálogo para manter a hierarquia no mobile.
- Diálogos e gavetas (Radix): foco preso, Esc fecha, foco volta ao gatilho. Mutations e eventos em tempo real são anunciados em regiões `aria-live`.
- Em tablet (768 px) o rodapé usa 2 colunas e o cabeçalho logado mostra só o ícone do perfil, para evitar overflow horizontal.

## Escopo e limitações conhecidas
- Integrações reais (blockchain, extensões de carteira, gateways) estão fora do escopo; conexão de carteira, pagamento e explorador são simulados.
- Socket.IO simulado: apenas transporte WebSocket e namespace `/` (veja "Etapa 6").
- Baselines visuais incluídas foram geradas em Linux; em outro sistema rode `npm run test:e2e:update` (veja "Etapa 7").
- **Performance no perfil mobile fica abaixo de 90**, principalmente por causa da camada de mocks do build de demonstração (veja a atribuição e a análise em `lighthouse/RESULTS.md`).
- Os testes E2E e as medições do Lighthouse foram executados em um Chromium 153 obtido por `@sparticuz/chromium` (o download do Playwright era bloqueado no ambiente de desenvolvimento). Em outra máquina, os resultados de Performance podem variar.

---

# Detalhes por etapa

## Etapas
1. Fundação (Vite, Tailwind v4, rotas tipadas, Axios, ETH com `decimal.js`). **feito**
2. MSW: banco simulado, cenários, handlers REST, reset. **feito**
3. Início e Detalhes do NFT: filtros/busca/ordem/paginação na URL, favoritos otimistas, skeletons. **feito**
4. Conta: cadastro, login, sessão, perfil, carteiras. **feito**
5. Carrinho, pagamento e pedido idempotente. **feito**
6. Socket.IO via `@mswjs/socket.io-binding`. **feito**
7. Playwright (E2E + regressão visual). **feito**
8. Lighthouse, performance e documentação final. **feito**

## Mocks (`src/mocks`)
- `fixtures.ts`: 120 NFTs determinísticos (PRNG com semente fixa). Os 9 do Figma têm nome e preço idênticos. Contagens de filtros são calculadas dos dados, por isso diferem dos números ilustrativos do layout.
- `db.ts`: estado em memória persistido em `localStorage` (`kurio.mock.db.v1`) para sobreviver a refresh. `resetDb()` restaura o cenário conhecido. Senhas guardadas com SHA-256 + salt, nunca em claro.
- `scenarios.ts`: cenários configuráveis e reproduzíveis. Ativação por `?mock=<nome>` na URL, por `localStorage` ou em runtime por `window.__kurioMocks.setScenario(nome)`.
- `handlers.ts`: contratos REST. Cada rota passa por `gate()` (latência, offline, 5xx/4xx, flaky).

### Credenciais fictícias
| Usuário | E-mail | Senha |
|---|---|---|
| Lucas Colecionador | lucas@kurio.dev | Senha@123 |
| Ana Curadora | ana@kurio.dev | Senha@456 |

Cupons: `LANCAMENTO10` (10%), `KURIO5` (5%), `EXPIRADO20` (expirado); qualquer outro é inválido.

### Cenários
`default`, `empty`, `slow`, `variable` (respostas fora de ordem), `offline`, `http-5xx`, `http-4xx`, `flaky` (503 nas 2 primeiras chamadas), `favorites-fail`, `wallet-refused`, `payment-rejected`, `price-changed`, `sold-out`, `timeout-after-create` (pedido criado, resposta nunca chega; reenviar com a mesma `Idempotency-Key` recupera o mesmo pedido).
Sessão expirada: `window.__kurioMocks.expireSession()`. Conflito de cadastro: usar `lucas@kurio.dev`.

### Contratos REST (`/api`)
| Recurso | Rotas |
|---|---|
| Conta | `POST /auth/signup`, `POST /auth/login`, `GET /auth/session`, `POST /auth/logout` |
| NFTs | `GET /nfts?q&category&network&minPrice&maxPrice&sort&tab&page&pageSize`, `GET /nfts/:id` |
| Favoritos | `GET /favorites`, `PUT/DELETE /favorites/:nftId` |
| Carrinho | `GET /cart`, `POST /cart/items`, `PATCH/DELETE /cart/items/:nftId/:editionId`, `POST /cart/merge` |
| Cotação | `POST /quote {coupon?}` |
| Pedidos | `POST /orders` (cabeçalho `Idempotency-Key`), `GET /orders`, `GET /orders/:id` |
| Perfil | `GET/PATCH /profile`, `POST/DELETE /profile/avatar`, `PUT /profile/password` |
| Carteiras | `GET/POST /wallets`, `PUT /wallets/:id`, `POST /wallets/connect`, `POST /wallets/disconnect` |

Erros: `{ code, message, fields?, quote? }` com `VALIDATION` (422), `UNAUTHENTICATED`/`SESSION_EXPIRED` (401), `FORBIDDEN`, `NOT_FOUND` (404), `CONFLICT`/`AVAILABILITY_CONFLICT`/`PRICE_CHANGED`/`IDEMPOTENCY_CONFLICT` (409), `TRANSIENT` (5xx/503).

## Decisões
- `msw` fixado em 2.x: `@mswjs/socket.io-binding@0.2` exige peer `msw ^2.10.2`.
- Fonte: Roboto Mono self-hosted (`@fontsource-variable/roboto-mono`), a que mais se aproxima do layout. Confirmar no Figma.
- Imagens dos NFTs recortadas dos frames exportados (4 personagens + hero em alta resolução), em `public/nfts/` (WebP). Substituir pelos originais se tiver os arquivos.

## Etapa 3: decisões
- **Estado na URL** (`src/router.tsx`): `q`, `category`, `network`, `minPrice`, `maxPrice`, `sort`, `tab`, `page` validados com zod; valores inválidos voltam ao padrão. Qualquer mudança de filtro reinicia `page` (função `update` em `HomePage`). A paginação usa links reais.
- **Cache (TanStack Query)**: `staleTime` 30 s, `gcTime` 5 min; 4xx não repete, rede/5xx repetem até 2x com backoff (500 ms, 1 s). A chave da consulta contém todos os parâmetros, então respostas antigas nunca sobrescrevem a consulta atual; o `signal` do Axios cancela requisições substituídas; `keepPreviousData` evita piscar a grade ao trocar de página.
- **Dados privados** (`favorites`, `cart`, `session`) têm o id do usuário (ou token) na chave; sair/expirar a sessão cancela e remove essas consultas (`clearPrivateData`).
- **Atualização otimista**: favoritos (`src/api/favorites.ts`) com rollback e aviso acessível (regiões `aria-live` em `Toaster`).
- **Carrinho do visitante**: `localStorage` (`kurio.guestCart`); autenticado usa a API. A fusão ao entrar e a tela do carrinho vêm na Etapa 5.
- **Fora do escopo** (aparecem no layout, mas não simulam sucesso): Criadores, Aprenda, "Ler mais" do Diário, links de ajuda/atividade, newsletter, favoritos no menu móvel, QR. São elementos `aria-disabled` com a dica "Em breve", ou mostram aviso de indisponível.
- **shadcn/ui**: componentes no padrão shadcn (Radix + `cva` + `tailwind-merge`) em `src/components/ui` (Button, Dialog, Select, Tabs, Slider, Skeleton, Toaster), adaptados à identidade Kurio. `components.json` incluído. Os arquivos foram escritos à mão porque o CLI do shadcn precisa de rede.
- **Atalho de desenvolvimento**: `await window.__kurioMocks.loginAs('lucas@kurio.dev')` no console autentica sem passar pela tela de login.

## Etapa 4: decisões
- **Login/cadastro** (`src/pages/AuthPage.tsx`): diálogo (Radix, foco preso, Esc fecha) a partir de 768 px; tela cheia no mobile, como nos frames. O parâmetro `redirect` devolve o usuário ao fluxo anterior e só aceita caminhos internos (bloqueia `//site-externo`). Quem já está autenticado é redirecionado ao sair de `/login`.
- **Login social e "Esqueceu a senha"** estão fora do escopo: o clique mostra aviso de indisponível, nunca simula sucesso.
- **Fusão do carrinho** (`src/auth/auth.ts`): ao entrar ou cadastrar, os itens do visitante vão para `POST /cart/merge` (quantidade limitada ao estoque) e o carrinho local é limpo; se a fusão falhar, os itens continuam salvos no dispositivo.
- **Sessão expirada** (`src/auth/expiry.ts`): em `SESSION_EXPIRED` limpa token e dados privados, avisa e vai a `/login?redirect=<destino atual>`. Respostas 401 em voo depois da primeira não sobrescrevem o destino.
- **Isolamento por usuário**: chaves privadas incluem o id (`['favorites', uid]`, `['cart', uid]`, `['wallets', uid]`); login, logout e expiração chamam `clearPrivateData` (cancela e remove).
- **Formulários**: `Field`/`TextField`/`SelectField` ligam rótulo, `aria-invalid` e `aria-describedby` à mensagem de erro; no envio com erro o foco vai ao primeiro campo inválido; botões desabilitam durante o envio (sem duplicar). Erros `fields` das respostas 422/409 aparecem no campo correspondente. Os `<select>` dos formulários são nativos (melhor acessibilidade/teste em mobile) com o mesmo estilo dos inputs.
- **Perfil**: um botão "Salvar" grava os dados e, se algum campo de senha foi preenchido, também altera a senha (erros por campo). Avatar: PNG/JPG/WebP até 400 KB, validado no cliente e na API. Senhas só existem como hash SHA-256 + salt nos mocks.
- **Carteiras**: principal e secundária com todos os campos do layout; "Igual à carteira principal" apenas desativa o cadastro da secundária (sem efeito na API). A API recusa endereço repetido (409).
- **Perfil e carteiras no mobile**: sem frame próprio; o menu lateral vira uma faixa rolável e os campos empilham em uma coluna.

## Etapa 5: decisões
- **Cotação (`POST /quote`)** é a fonte de verdade de subtotal, desconto, taxa e total. O visitante envia `items`; o autenticado usa o carrinho do servidor. ETH sempre em string decimal (`decimal.js`).
- **Carrinho** (`src/pages/CartPage.tsx`, `src/features/cart`): visitante em `localStorage`, autenticado na API. Alterar quantidade e remover são otimistas, com rollback e aviso. A quantidade respeita o estoque da edição. Enquanto o token existe mas a sessão ainda não foi confirmada (`useAuth().pending`), o usuário nunca vê nem altera o carrinho de visitante.
- **Cupom** (`src/features/cart/coupon.ts`): validado na API antes de aplicar; inválido ou expirado mostra erro e não fica aplicado; um cupom que deixa de valer é removido com aviso. Códigos de teste: `LANCAMENTO10`, `KURIO5`, `EXPIRADO20`.
- **Pagamento** (`src/pages/CheckoutPage.tsx`): dados do colecionador validados; carteira escolhida entre as cadastradas ("Usar outra carteira?"); conexão simulada (conectar, recusa com o cenário `wallet-refused`, desconectar). O endereço e o ENS/secundária vêm da carteira escolhida (somente leitura). O seletor "Tipo de carteira" do desktop é o mesmo grupo de opções de "Carteira e rede", sem controle duplicado.
- **Revisão antes do envio** (`ReviewDialog`): ao abrir, revalida preço, estoque, cupom e taxa. Se algo mudou, mostra o que mudou e o botão vira "Confirmar com os novos valores" (nova confirmação explícita). Sem estoque, oferece "Ajustar carrinho" em vez de reconfirmar.
- **Idempotência**: a chave é por tentativa (`attemptKey`): o mesmo conteúdo reutiliza a chave (reenvio após timeout recupera o mesmo pedido); conteúdo diferente gera chave nova; a chave é descartada ao criar o pedido. Trava síncrona contra clique repetido. O servidor também recusa um segundo pedido enquanto há um pendente.
- **Timeout**: implementado com `AbortController` em `src/api/client.ts` (8 s; `setHttpTimeout` para testes). Em timeout, o diálogo avisa que o pedido pode ter sido criado e oferece "Verificar pedido".
- **Pedido** (`src/pages/OrderPage.tsx`): `pending` consulta a API a cada 1,5 s; `confirmed` mostra o recibo; `rejected` mostra a recusa e mantém os itens. A confirmação só aparece para pedido confirmado. O recibo lê apenas o snapshot do pedido. Após confirmar, o servidor remove do carrinho só os itens e quantidades comprados. Links de exploração (Etherscan/Polygonscan/Solscan) usam referências simuladas.
- **Sessão expirada no checkout**: o rascunho do pagamento fica em `sessionStorage` (só é restaurado para o mesmo usuário) e o login devolve a `/pagamento`. Sair explicitamente descarta o rascunho.
- **Mocks**: `setSettleMs` (ou `window.__kurioMocks.setSettleMs`) controla o tempo até o pedido pendente ser confirmado/recusado (padrão 2,5 s). `resetDb` cancela os timers pendentes.

## Etapa 6: tempo real (Socket.IO)
**Transporte e limitações no ambiente de mocks** (`src/mocks/realtime.ts`): o servidor Socket.IO é simulado na camada de rede com MSW (`ws.link` + `@mswjs/socket.io-binding`) e o app usa o `socket.io-client` de verdade. Limitações:
- Só o transporte **WebSocket** (sem long-polling) e só o namespace `/`.
- O binding responde ao handshake sozinho, mas **não lê a autenticação** do pacote CONNECT (`40{...}`) nem envia os pings do Engine.IO; ambos foram implementados no mock (`userId` vem do `token`; ping a cada 20 s).
- Não há salas nem `broadcast` nativo: a entrega é feita por conexão (`order.updated` só ao dono do pedido; `nft.updated` a todos).
- Não há recuperação de estado do servidor na reconexão: por isso o cliente reconcilia pela API REST.
- O MSW remove o prefixo `/socket.io/` da URL do cliente antes de comparar, então o handler casa só a origem; conexões que não são Socket.IO (ex.: HMR do Vite) passam para o servidor real.
- O `engine.io-client` captura `globalThis.WebSocket` ao ser avaliado, então o `socket.io-client` é carregado sob demanda (`import()`) **depois** de os mocks iniciarem. Isso também o tira do bundle inicial.
- Nos testes (Node/jsdom), `vitest.config.ts` reproduz o mapeamento `browser` do engine.io-client (troca `*.node.js` pela versão de navegador); o app em si não precisa disso.

**Eventos** (`RealtimeEvent`: `eventId` estável, `resource {type,id}`, `version`, `userId?`, `data`):
| Evento | `data` | Efeito no cliente |
|---|---|---|
| `nft.updated` | `{ price, editions[] }` | atualiza o detalhe e os cartões do catálogo no cache, recalcula a cotação pela API (carrinho/pagamento) e avisa se o NFT está no carrinho ou aberto |
| `order.updated` | `{ status, txHash?, rejectionReason? }` | atualiza o pedido no cache (recibo ou recusa) e libera carrinho/estoque ao terminar |

**Regras do cliente** (`src/realtime/apply.ts`): ignora `eventId` repetido; só aplica `version` maior que a do cache (duplicado/antigo nunca regride); `confirmed`/`rejected` são terminais; `order.updated` com `userId` diferente do usuário atual é descartado mesmo que o servidor erre; eventos que chegam depois de a sessão mudar são ignorados.
**Ciclo de vida** (`src/realtime/Realtime.tsx`): uma conexão por token; login/logout/troca de usuário fecha a anterior (`removeAllListeners` + `disconnect`) e abre outra; desmontar libera tudo. Reconexão automática com backoff e jitter. **Reconciliação**: ao reconectar, `nfts`, `quote`, `cart`, `orders` e `favorites` são invalidados e os recursos ativos refazem a consulta REST. Enquanto a conexão está fora por mais de ~1 s, um aviso (`role="status"`) informa que os valores podem estar desatualizados.
**Pagamento com cotação desatualizada**: um `nft.updated` com a revisão aberta troca a cotação mostrada, lista o que mudou e exige nova confirmação; além disso o servidor recusa (`PRICE_CHANGED`) qualquer pedido com cotação velha.

**Controles dos mocks** (`window.__kurioMocks.realtime`): `setOnline(false|true)` (recusa novas conexões), `drop()` (derruba as abertas), `emit(name, evento, userId?, force?)` (envia evento arbitrário: duplicado, antigo, de outro usuário), `clients()` (conexões abertas). Mudanças em `patchNft` e a confirmação/recusa de pedidos geram o evento correspondente, de modo que REST e Socket.IO sempre refletem o mesmo estado.

**Pendência conhecida para a Etapa 8**: o bundle principal tem ~770 KB; falta dividir por rota para o Lighthouse.

## Etapa 7: testes E2E e regressão visual (Playwright)
**Rodar** (em uma máquina normal):
```bash
npx playwright install chromium     # uma vez
npm run test:e2e                    # sobe o build de demonstração (mocks ativos) em :4173 e roda desktop + mobile
npm run test:e2e:report             # abre o relatório HTML (playwright-report/), com traces das falhas
npm run test:e2e:update             # gera/atualiza as baselines da regressão visual
```
- **Projetos**: `desktop` (Chromium, 1440×900) e `mobile` (Chromium, 390×844). Testes específicos de um layout se pulam no outro (ex.: ordenação e abas só no desktop; gaveta de filtros só no mobile). A largura de 768 px é exercitada nos testes de overflow/responsividade (320, 390, 768 e 1440).
- **Isolamento**: cada teste usa um contexto novo (storage vazio), então o banco simulado do MSW sempre parte do cenário conhecido; os cenários são ativados por `?mock=<nome>` ou por `window.__kurioMocks` (veja os controles acima). Relógio: `page.clock` no teste de timeout do pedido; latência por cenário (`slow`, `variable`...); disparo de eventos Socket.IO por `__kurioMocks.realtime.emit` e `settleOrder`.
- **Relatório e traces**: reporter HTML + `trace: 'retain-on-failure'` e captura de tela nas falhas.
- **Tempo real e REST**: os testes passam pelo cliente `socket.io-client` real (o servidor é simulado por MSW) e pelos handlers MSW; as asserções observam a interface e o estado resultante na API simulada.

**Cobertura** (spec da seção 9 → arquivo):
| Requisito | Arquivo |
|---|---|
| Busca, filtros combinados, ordenação, paginação, restauração pelo histórico | `e2e/catalog.spec.ts` |
| Acesso direto ao detalhe, recurso inexistente, rotas previstas | `e2e/detail.spec.ts` |
| Cadastro, login, expiração de sessão, logout, troca de usuário | `e2e/auth.spec.ts` |
| Favoritos, falha de mutation e recuperação | `e2e/favorites.spec.ts` |
| Carrinho, quantidades, remoção, cupom, persistência após refresh/login | `e2e/cart.spec.ts` |
| Compra completa, falha de pagamento, clique repetido, timeout com recuperação do mesmo pedido | `e2e/purchase.spec.ts` |
| Perfil, avatar, senha e carteiras, com erros de validação | `e2e/account.spec.ts` |
| Preço/disponibilidade via Socket.IO durante o checkout; eventos duplicados/antigos; desconexão e retomada de pedido pendente | `e2e/realtime.spec.ts` |
| Teclado, foco de diálogos, validação de formulários, overflow (320/390/768/1440), axe WCAG 2 A/AA | `e2e/a11y.spec.ts` |
| Skeletons em carga lenta (e CLS < 0,1), feedback de falha e recuperação, respostas fora de ordem | `e2e/resilience.spec.ts` |
| Regressão visual de início, detalhe, carrinho, pagamento e login | `e2e/visual.spec.ts` |

**Baselines visuais**: ficam em `e2e/__screenshots__/<projeto>-<sistema>/` (versionadas). As incluídas foram geradas em **Linux** (`*-linux`). A renderização de fontes difere entre sistemas operacionais e versões do Chromium, então em macOS/Windows (ou com outra versão do Chromium) rode `npm run test:e2e:update` uma vez e versione as suas. Tolerância: `maxDiffPixelRatio: 0.01`; animações desativadas e imagens/fontes aguardadas antes da captura (`App.settle`).

**Ambientes sem acesso ao download do Playwright** (opcional): `npm i --no-save @sparticuz/chromium` e `PW_CHROMIUM_PATH=$(node scripts/chromium-path.mjs) npx playwright test`. Foi assim que a suíte foi executada durante o desenvolvimento.

**Achados da suíte que viraram correções no app**: ações privadas (favoritar, comprar) eram tratadas como de visitante enquanto a sessão ainda carregava; o servidor de eventos "fora do ar" precisava gerar erro de WebSocket; rodapé e cabeçalho estouravam a largura em 768 px; abas do catálogo sem painel (aria-controls inválido); `<dl>` com filho `<p>`; links de compartilhar com rótulo divergente do texto; ícones "em breve" com `aria-label` em `<span>`; campos sem contorno de foco; gaveta de filtros sem devolver o foco ao gatilho.

## Etapa 8: performance, Lighthouse e documentação
**Rodar**: `npm run lighthouse` (build + 3 medições por página e perfil, relatórios HTML/JSON em `lighthouse/reports/`, resumo em `lighthouse/RESULTS.md`). Configuração versionada em `lighthouse/config.mjs`; páginas: Início e Detalhe; perfis: mobile e desktop; mediana de cada categoria; LCP, CLS e TBT registrados. O runner usa um Chrome novo (sem cache) por medição e **recusa reutilizar uma porta ocupada** (um servidor antigo servindo outro build já invalidou uma medição durante o desenvolvimento; isso foi corrigido).
**O que foi feito**: bundle principal de ≈ 770 KB para ≈ 53 KB (telas fora do Início sob demanda; React, TanStack, Radix e dados em chunks próprios); a interface renderiza na hora com skeletons enquanto os mocks sobem (`src/api/gate.ts`); imagens responsivas (`srcset`); preload do hero na home; `zod` substituído por validação manual da URL; seções só de desktop não são renderizadas no mobile; `robots.txt`.
**Achados do Lighthouse que viraram correção**: CLS de 0,20 no Detalhe/desktop (o rodapé "pulava" quando o conteúdo chegava; skeletons agora reservam a altura); ordem de títulos no mobile; alvos de toque de 10–12 px (pontos do hero e do carrossel); `robots.txt` inexistente (o servidor devolvia o HTML da SPA).
**Achado do runner que virou correção no app**: uma resposta HTML no lugar de JSON quebrava a tela; agora é um erro transitório tratável (com teste).
**Resultado e justificativa**: veja `lighthouse/RESULTS.md`. Resumo: Performance mobile fica em 64–70 porque o build de demonstração carrega e executa o MSW (≈ 0,9 s de script com CPU 4× mais lenta) e porque o LCP depende da resposta da API; um build de controle sem mocks marca 88–89. Um experimento (baixar os mocks em paralelo) piorou o resultado e foi revertido.
