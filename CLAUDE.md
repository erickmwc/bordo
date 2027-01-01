# CLAUDE.md — Guia de Continuidade do Projeto Bordo

Este arquivo orienta automaticamente o **Claude Code** (e qualquer assistente) ao abrir o repositório `erickmwc/bordo`.

Coleta de países com outras IAs (Codex, Antigravity) e programas rodando no GitHub: `AGENTS.md`.

## Sobre o dono e comunicação
- O dono do projeto (`erickmwc`) **não é programador**: explique decisões técnicas, passos de teste e relatórios finais sempre em **português brasileiro simples e direto**.

## Princípios inegociáveis do Bordo
1. **100% Local-First:** toda a UI lê diretamente do IndexedDB via Dexie (`useLiveQuery`). O app precisa funcionar integralmente em **modo avião**.
2. **Zero IA / Zero tokens / Zero API paga no app:** motores de pontuação 0–100, autoplanejador, Dia Gêmeo de chuva, detecção de passos GPS e câmbio são algoritmos puros determinísticos em `packages/core`.
3. **i18n centralizado:** todos os textos visíveis na interface ficam em `apps/web/src/i18n/locales/pt-BR.json`.
4. **Identidade visual "Caderno de Bordo":** tema claro padrão (`#F6F1E7`) + tema escuro (`#0F2A33`), acentos `terracotta` e `seagreen` (nunca `forest`), badges apenas `"default" | "terracotta" | "seagreen" | "amber" | "danger"`.
5. **Deploy automático:** cada `git push` na branch `main` roda testes (tipos, lint, Vitest e Playwright) e, só se tudo passar, libera a versão para o mini servidor e publica a reserva em `https://erickmwc.github.io/bordo/` via GitHub Actions (`.github/workflows/deploy-pages.yml`).
6. **Dados do viajante:** toda alteração passa por `commitOperations` (`apps/web/src/db/mutations.ts`), que grava tudo ou nada e dá um único desfazer. Para excluir, use `deleteWithFeedback` (`components/feedback/feedback.ts`), com confirmação quando for difícil refazer. Valores digitados passam por `parseAmountInput` e datas de "hoje" por `getTodayLocalDate` (nunca `toISOString().slice(0, 10)`).

## Onde ler o estado atual antes de mexer no código
- `docs/ROADMAP_ESCALA.md` — **roadmap principal ativo** (Etapas 5–8 + Diferenciais Priorizados P3–P5).
- `docs/ROADMAP.md` — histórico das Fases 0 a 4 (todas concluídas).
- `docs/ARCHITECTURE.md` — arquitetura do monorepo (`packages/core`, `apps/web`, `services/tiles`, `pocketbase`, `apps/email-worker`).
- `.claude/skills/` — skills `coleta-pais` (lista, coleta, conferência e guia de uma região) e `artigo-viagem` (blog); os pedidos do Painel de coleta usam as duas.
- `docs/PROMPT_COLETA_PAIS.md` — padrão `bordo-country-master-v2` para adicionar novos países (incluindo filmes, **séries**, documentários, livros e música em `culturalMedia`).
- `docs/ANDROID.md` — geração e instalação do APK Android direto (Capacitor 8 em `apps/web/android/`).

## Estado atual (atualizado em dez/2026)
- **Fases 0 a 4:** concluídas (roteiro, mapa offline, reservas, documentos brilho máximo, checklists, saúde, gastos/câmbio honesto/carteira, Modo Hoje, GPS + Passos + Fotos EXIF, APK Android).
- **Etapa 5:** concluída — todos os **5 países da rota 2027** (`HU`: 702, `CZ`: 649, `BA`: 600, `PL`: 492, `RS`: 339) + `PT` (fora da rota): 812 + `AT` (Áustria): 904 + `ES` (Espanha, 7 de 13 regiões): 1.761 + `BR-AL` (Alagoas): 161 + `ME` (Montenegro, fora da rota): 42 = **6.462 lugares, 4.076 com foto (faltam 517 da Áustria, 1.065 da Espanha, as dos 42 lugares novos da Sérvia, 669 de Portugal e 72 de Alagoas sem foto livre; as 89 de Alagoas foram escolhidas por título, descrição e GPS, sem ver a imagem)** + **242 obras culturais (168 com capa/pôster; faltam 2 de Montenegro, faltam 3 da Áustria, 3 da Espanha, as 37 de Portugal, 7 de Alagoas, a de *The Death of Yugoslavia* e as das 20 séries novas)** + links JustWatch BR, Trailer, Goodreads, Spotify e YouTube Music.
- **Etapa 6 (6.1, 6.2, 6.3):** concluída — índice leve `apps/web/public/recommendations/countries-index.json` (~2,3 KB) com hashes SHA-256, pacotes sob demanda por país (proteção anti-roaming no celular/Safari), modal `Guias offline`.
- **Montenegro:** guia montado a partir da coleta com prova (etapas 1 a 10 de `docs/prompts/montenegro/`; os artigos do blog estão em `data/blog/ME/`; o padrão é `docs/prompts/blog/MODELO_ARTIGOS.md`, com `o-que-fazer-em-montenegro.md` como referência; os outros 3 são do padrão antigo e precisam ser refeitos; o app ainda não tem tela de blog). Cada lugar em `data/countries/ME/regions/` tem `sources` e `verification` (11 `conferido`, 31 `com_fonte`); o selo não vai para o app. 30 fotos olhadas uma a uma; restaurantes e outros sem prova ficam sem foto. Perast e Lovćen não têm restaurante no guia, então o Autoplanejar monta esses dias sem almoço.
- **Cabo Verde:** guia das 9 ilhas (`CV`, 169 lugares) montado da coleta com prova em `data/coleta/CV/` (pesquisa do Claude Duet conferida; 67 nomes seguem `pendente`, sem prova). 104 lugares com foto, olhadas uma a uma nas folhas; sem capas das 8 obras e sem joias (a olaria de Fonte Lima está sem posição). Publicado em 29/12/2026 com o sim do dono.
- **Malta (teste):** guia básico (`MT`, 45 lugares, 42 com foto) da coleta com prova em `data/coleta/MT/` (Wikipédia, Wikivoyage e Visit Malta; Frommer's e Fodor's responderam 403). Todos `com_fonte`, 3 posições em dúvida, sem restaurantes, obras, joias nem história. Publicado em 30/12/2026 com o sim do dono.
- **Argentina:** guia básico (`AR`, 331 lugares, 9 regiões, 290 lugares com foto, revisadas nas folhas) da coleta com prova em `data/coleta/AR/`. Restaurantes só em Buenos Aires, Mendoza e Cuyo e Norte; pratos e obras vieram de outra IA e não passaram pela conferência; 133 posições sem confirmação (ver `data/coleta/AR/notas.md`). Publicado em 31/12/2026 com o sim do dono.
- **Portugal, Lisboa, Sintra e Cascais:** 143 lugares, 13 obras e 9 pratos da coleta com prova em `data/coleta/PT/` somados ao guia (812 lugares; 134 dos novos com foto, revisadas nas folhas). Notas, sazonalidade e logística dos novos são o padrão da categoria; 38 posições sem confirmação; sem horário nem preço. Publicado em 01/01/2027 com o sim do dono.
- **Macedônia do Norte (teste):** guia básico (`MK`, 79 lugares, 70 com foto, olhadas uma a uma) da coleta com prova em `data/coleta/MK/`. Sem capas das 8 obras. Os 9 sem foto (restaurantes, Casa Toše Proeski, Perivleptos, Kurbinovo e Ilinden) não têm foto livre que sirva; fotos do Google Maps não são usadas. Publicado em 01/01/2027 com o sim do dono.
- **Edição e segurança dos dados:** editar/excluir viagens, cidades, reservas e documentos; cópia de segurança com restauração (Configurações).
- **Brasil, um guia por estado:** código `BR-<UF>` (`BR-AL`; `AL` sozinho é a Albânia). Os lugares guardam `countryCode: "BR"` + `guideCode`, e o app escolhe o guia pela posição da cidade (`guideCodesForPoint` e `bounds` no índice). Para filtrar ou comparar guias, use `guideCodeOf`, nunca `countryCode`. As estações seguem o hemisfério (`monthToSeason`).
- **Espanha em construção:** faltam os lugares de Andaluzia Ocidental, Andaluzia Oriental, Galícia, Astúrias e Cantábria, País Basco/Navarra/La Rioja e Canárias, e as joias do país. O `country:build` deixa fora do pacote as regiões do `overview.json` sem lugares; basta salvar `data/countries/ES/regions/<id>.json` e recompilar. As fotos de `AT` e `ES` vêm só do artigo exato (`wikipediaTitle` + `wikipediaLang`), com a posição conferida, em `photos.json`; compile com `--offline` para não cair na busca livre.
- **Registro das fotos e capas:** `data/countries/<CC>/photos.json` (`places` e `media`) vale mais que a busca automática do `country:build`; `null` = procurado e nenhuma serve. O que a busca acha também é gravado ali, com `auto: true` (só `--force` refaz): faça commit desse arquivo junto com o guia, porque o compilado não guarda mais nada que não esteja em `data/`. Sem `wikipediaTitle` nos lugares, a busca automática erra muito: prefira este arquivo.
- **Fotos de guia novo: use o programa sem IA** (`docs/FOTOS_SEM_IA.md`, pedido do dono em 31/12/2026). Ele procura e escolhe no GitHub; a revisão olhando as folhas continua obrigatória.
- **Fotos pelo mini servidor (reserva):** (`pnpm coleta:fotos <CC> --pedir`, `--receber`, `--gravar`; pedido em `data/pedidos-fotos.json`, lido direto da `main`). Da nuvem, a Wikimedia recusa quase tudo. Olhe sempre as folhas antes de gravar. Pedidos à Wikimedia: um por vez, com o endereço do repositório como contato. Detalhes em `docs/PLANO_SERVIDOR.md`.
- **Mini servidor (`servidor/`, instalado; situação em `docs/PLANO_SERVIDOR.md`):** hospeda o **site oficial** (`https://bordo.painel.central.nom.br`), fotos, guias e mapas, e copia tudo, inclusive o código, para o OneDrive. O site vem compilado do GitHub (o mesmo pacote dos testes de navegador, com `VITE_FOTOS_URL=/fotos`); o GitHub Pages é a reserva. Endereço de foto na tela passa sempre por `photoSrc`. Ele se atualiza pela ramificação `publicado`, que só o GitHub Actions avança: nunca envie nada direto para ela. Chaves nunca entram no repositório. Mudou algo ali? Rode `pnpm test:servidor` e os dois scripts de `servidor/testes/`.
- **Maré:** `tide` no lugar (selo, limite e aviso na anotação da parada, via `guideNotes`) e `practicalInfo.tideGuide`. O Autoplanejar ainda não calcula a hora da maré. `historyTimeline` vira a aba História do guia.
- **Mapas offline prontos:** `scripts/build-offline-maps.mjs` recorta as cidades-base dos guias na publicação (renovados todo mês) e o app baixa os arquivos de `/offline-maps/`, sem servidor próprio.
- **Local certo e tempo do dia:** reservas com link do Google Maps e do Airbnb/Booking e posição exata (`reservationLocation.ts`; o centro da cidade é só um quebra-galho); links do Maps sempre por `buildGoogleMapsPlaceUrl`. O tempo do dia (visitas + deslocamentos + folgas) vem de `estimateDayLoad` tanto no Autoplanejar quanto no Roteiro.
- **Obras com ordem para assistir:** `relevance` (nota 0–100, grupo e ordem) e `availability` (onde achar no Brasil, sem preço, com a data da consulta) em `culturalMedia`; prontas nos 5 países da rota, na Áustria, na Espanha, em Alagoas e em Montenegro; **falta `PT`** (prompt em `docs/prompts/SERIES_E_RELEVANCIA.txt`).
- **Sugestão automática:** `logistics.autoSuggest: false` marca visita combinada, evento e casa com programação; `canAutoSuggest` (`themes.ts`) deixa esses lugares e os de temporada curta fora do Autoplanejar e do Plano B. Continuam no Descobrir.
- **Gosto e limites de quem viaja:** `packages/core/src/optimize/themes.ts` (temas, evitar, esforço, joias escondidas), guardados por viagem em `sync_meta` (`traveler_prefs:`) e usados no Descobrir, no Autoplanejar e no Plano B.
- **Joias escondidas:** só lugares com `gem.why`, vindos de `regions/hidden-gems*.json` (curadoria separada; prompts em `docs/prompts/`). Nunca derivar joia de `scores.hiddenGem`.
- **Autoplanejar:** completa o tempo livre até o ritmo escolhido (`fillCandidates` em `planner.ts`), com ideias guardadas e lugares do guia; um só desfazer. Cada dia fica num bairro só (`DEFAULT_MAX_WALK_KM`), com almoço quando o guia tem restaurante por perto; tempo livre é melhor que atravessar a cidade. `Refazer do zero` solta as paradas sem horário.
- **Previsão do tempo:** `apps/web/src/weather/` consulta o Open-Meteo (grátis, sem chave, 16 dias), guarda a última resposta no aparelho e mostra a média do mês do guia para datas distantes.
- **Livro de Bordo (concluído, 4 etapas):** `packages/core/src/book/` decide o que entra (só o vivido) e desenha o HTML; `apps/web/src/features/book/` reduz as fotos e monta o arquivo. O livro não tem script nem busca nada de fora (CSP `default-src 'none'`), todo texto digitado passa por `escapeHtml`, e reservas, documentos e gastos nunca são lidos. Escolhas em `sync_meta` (`trip_book:`). O mapa da rota (`book/map.ts`) é um SVG com contornos do `world-atlas`, animado só com CSS: o estado normal é a rota inteira, e a animação vem por cima. No papel (`@media print` em `styles.ts`), as fotos saem em linhas que nunca se dividem entre folhas (`photoRows.ts`), cada uma a 300 dpi do tamanho impresso; o PDF é feito pela tela de impressão do navegador ou, no APK, pela ponte `BookPrinterPlugin.java`. O mapa de ruas de cada capítulo é uma imagem feita com o MapLibre fora da tela (`streetMap.ts`), do mapa baixado ou da internet, com números e trilha desenhados por cima (`cityMap.ts`); a trilha do GPS fica desligada até a pessoa pedir.
- **Diferenciais concluídos:** **Dia Gêmeo de Chuva** (P3) no Roteiro e Modo Hoje, 100% offline, com faixa fixa persistente `Plano B de chuva ativo · Voltar ao original`.

## Comandos essenciais
```bash
pnpm install                                              # instalar dependências
pnpm dev                                                  # rodar app web local
pnpm lint                                                 # ESLint (deve passar com 0 erros)
pnpm typecheck                                            # TypeScript nos 4 pacotes
pnpm test                                                 # Vitest (core, tiles e web)
VITE_BASE_PATH=/bordo/ pnpm --filter @bordo/web build     # validar build do GitHub Pages
pnpm build                                                # build completo do monorepo
pnpm --filter @bordo/web exec playwright test             # testes E2E (desktop 1440px + mobile 390px)
pnpm country:build <CC>                                   # compilar/enriquecer país (ex.: HU, CZ, BA, PL, RS, BR-AL) + atualiza countries-index.json; `--offline` não busca fotos
pnpm maps:build --out offline-maps                         # recortar os mapas offline das cidades (precisa do go-pmtiles)
pnpm countries:index                                      # regenerar apenas countries-index.json
pnpm coleta:descobrir <CC> [--comparar] [--minimo 20]     # guia novo: lista inicial do zero (Overture, Wikidata, Wikipédia, Wikivoyage) em descobertos.json
pnpm coleta:cercas <CC>                                   # guia novo, ANTES da pesquisa: limites do país, das regiões e das cidades (`data/cercas/`); também refaz a lista de conferência
pnpm coleta:escolha <CC> [--regiao <id>]                  # guia novo: achado conhecido que não foi escolhido nem tem motivo em `faltaram.json`
pnpm coleta:posicoes <CC>                                 # guia novo: posição confirmada, provável, em dúvida ou reprovada, e a trava de 70%
pnpm coleta:identidade <CC> [--regiao <id>]               # guia novo: posição, artigo e site de cada candidato, em bases abertas; soma as provas de `descobertos.json`
pnpm coleta:baixar <CC> [--regiao <id>] [--lote piloto]   # guia novo: texto das páginas dos candidatos (cache/, fora do git)
pnpm coleta:trechos <CC> [--regiao <id>]                  # guia novo: parágrafos úteis das páginas baixadas, até 1.500 letras por lugar (cache/, fora do git)
pnpm coleta:conferir <CC> [--arquivo <caminho>]           # guia novo: reprova dado e item de `editorial` sem prova na página baixada
pnpm coleta:fotos <CC> --pedir | --receber | --gravar     # guia novo: fotos candidatas pelo mini servidor
pnpm coleta:wikidata <CC>                                 # guia pronto: código da Wikidata de cada lugar (`data/countries/<CC>/wikidata.json`); depois, `country:build --offline`
```

## Dados de países
- **Cercas (`data/cercas/<CC>.json`):** limite de coordenadas do país, de cada região e de cada cidade, dos contornos oficiais (Overture/OpenStreetMap), feito antes da pesquisa. O que cair fora é negado em `coleta:identidade` e `coleta:posicoes`, e no `country:build` recebe `outsideFence`, que esconde o link do Google Maps. As cercas nunca saem das posições dos lugares. Escritos à mão e nunca apagados: `ajustes` (caixa de cidade sem limite nos mapas), `liberados` (lugar conferido, longe da cidade de propósito) e `nomeNoMapa` (região no link). Listas em `data/cercas/conferencia/`. Depois de mudar um deles, rode `pnpm coleta:cercas <CC> --so-conferir` e `pnpm country:build <CC> --offline`.
- **Link do Google Maps:** nome, endereço, cidade, região (`mapsArea`, só onde a cidade tem homônima no país) e país. Não use o nome da região do guia: "Mdina, Rabat e o norte" faz a busca abrir uma lista. O link comum do Google não aceita limite de área, então o país reduz o erro, mas não garante.
- Conferência de posições (`pnpm coleta:posicoes <CC>`): `confirmada`, `provavel`, `em_duvida` ou `reprovada`, com trava de 70% entre os escolhidos. Regras e medições em `docs/POSICOES_ETAPA_1B.md`.
- Fontes brutas: `data/countries/<CC>/full.json` (ou `overview.json` + `regions/*.json`).
- Coleta com prova (guias novos, a começar por `ME`): `data/coleta/<CC>/`, com os programas em `scripts/coleta/` e o passo a passo em `docs/prompts/montenegro/`. Em `candidatos.json`, `outrosNomes` (lista, no lugar) e `area` (south, west, north, east, no guia) são opcionais.
- **Código da Wikidata:** campo `wikidata` ("Q90") do guia, vindo de `data/countries/<CC>/wikidata.json`. Só entra quando posição, nome e tipo combinam; o resto fica em `duvidas`, e `fixos`, escrito à mão, vale mais (`null` = não existe). Não confunda com `wikidataId`, que apesar do nome guarda o slug: as viagens salvas reconhecem os lugares por ele, então nunca o troque.
- Pacotes compilados para o app: `apps/web/public/recommendations/<CC>.json` + `countries-index.json`.
- Antes de publicar qualquer mudança de UI, sempre testar `pnpm lint`, `pnpm typecheck`, `pnpm test`, ambos os builds (`VITE_BASE_PATH=/bordo/` e normal) e os testes Playwright em `1440px` e `390px` (temas claro e escuro).
