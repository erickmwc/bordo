# Prompt Padronizado de Coleta Completa por País — Padrão v2 (`bordo-country-master-v2` · Caminho A em Lotes Temáticos)

Este documento define o padrão definitivo e atemporal de coleta de países do **Projeto Bordo** para **qualquer época do ano** e **qualquer perfil de viajante**, alimentando o **sistema de pontuação personalizada (0 a 100 · 0 tokens · 100% offline)**.

---

## Por que usar Lotes Temáticos (Caminho A)?

Uma única resposta de IA consegue gerar com altíssima profundidade cerca de **25 lugares completos** por vez (com 11 notas, clima dos 12 meses, perfil, horários e dicas de campo). Para atingir **60 a 75+ lugares nas capitais/grandes polos** e **40 a 50+ lugares nas regiões do interior** (~250 a 380 lugares por país, nível guia definitivo):

- **Capitais e grandes polos:** rode **3 lotes temáticos** (`Lote 1`, `Lote 2`, `Lote 3`) -> ~70 a 75 lugares curados.
- **Regiões do interior:** rode **2 lotes temáticos** (`Lote A` e `Lote B`) -> ~45 a 50 lugares curados.

Todos os arquivos da mesma região ficam na pasta `data/countries/<CC>/regions/` (ex.: `sarajevo-lote1.json`, `sarajevo-lote2.json`, `sarajevo-lote3.json`). O script `pnpm country:build <CC>` **junta todos os lotes automaticamente, remove qualquer slug duplicado e busca 100% das fotos verificadas na Wikipédia e Wikimedia Commons**.

---

## Os 3 Lotes Temáticos (Capitais e Grandes Polos)

1. **Lote 1 — Clássicos, História, Arquitetura, Igrejas/Mesquitas e Bairros (25 lugares):**
   Fortalezas, praças históricas, pontes, ruas famosas, bairros históricos, palácios, igrejas/catedrais/mesquitas/sinagogas, monumentos UNESCO e marcos arquitetônicos.
2. **Lote 2 — Museus, Galerias, Memoriais, Mirantes, Parques e Bate-Voltas Próximos (25 lugares):**
   Todos os museus relevantes (história, arte, guerra, ciência, casas-museu), galerias, memoriais, mirantes/panorâmicas, parques urbanos, lagos, trilhas, montanhas, vilas próximas e estradas cênicas até ~90 km.
3. **Lote 3 — Gastronomia, Cafés, Mercados, Bares, Vida Noturna, Experiências (22–25 lugares):**
   Restaurantes tradicionais icônicos, cafés históricos, confeitarias, mercados municipais, bares/cervejarias/casas de música, passeios de barco/teleférico/termas, feiras de artesanato.

## Os 2 Lotes Temáticos (Regiões do Interior)

1. **Lote A — Cidades Históricas, Monumentos, Museus, Mosteiros/Castelos e Vilas (25 lugares)**
2. **Lote B — Natureza, Parques, Cachoeiras, Mirantes, Estradas Cênicas, Gastronomia Local, Vinícolas e Experiências (25 lugares)**

---

## Joias Escondidas (pesquisa separada, depois dos lotes)

As joias **não saem dos lotes gerais**: lá, a nota `hiddenGem` acabava marcando museus e atrações tradicionais, e o app não a usa mais. Cada país tem uma rodada só para isso, com poucos lugares e critérios rígidos.

- **Método novo em teste (coleta com prova, conferência e blog):** `docs/prompts/montenegro/00-ROTEIRO.md`.
- Prompts prontos: `docs/prompts/POLONIA_JOIAS.txt` e `docs/prompts/SERVIA_JOIAS_E_COMPLEMENTO.txt` e, para um estado do Brasil, `docs/prompts/ALAGOAS_COMPLETO.txt` (guia `BR-AL`, em `data/countries/BR-AL/`: `AL` sozinho é a Albânia) (use como modelo para outro país, trocando regiões, moeda e a lista JÁ TEMOS).
- Salve a resposta em `data/countries/<CC>/regions/hidden-gems.json` (`"part": "hidden_gems"`), com `gem.why` e `gem.sources` em cada lugar e `regionId` por lugar.
- Confira cada fonte e cada coordenada antes de publicar.

---

## Regras Universais (válidas para qualquer país)

1. **Zero invenção:** apenas lugares reais, com coordenadas decimais precisas (`lat`, `lng` com pelo menos 4 casas).
2. **Sem repetir entre lotes:** ao rodar o Lote 2 ou 3 da mesma região, cole a lista de `slug`s (ou nomes) já gerados nos lotes anteriores na seção `NÃO REPETIR` do prompt.
3. **Notas 0 a 10 honestas (`scores`):** NÃO dê 9–10 para tudo. Um museu excelente tem `museums: 10`, mas `natureAndOutdoors: 0` e `nightlifeAndVibe: 0`.
4. **Sazonalidade 12/12 (`seasonality`):** a união de `bestMonths` + `okMonths` + `avoidMonths` DEVE cobrir todos os meses `1..12` sem repetição.
5. **Categorias válidas (`category`):** `"attraction" | "museum" | "monument" | "park" | "viewpoint" | "church" | "memorial" | "restaurant" | "cafe" | "experience" | "scenic_drive" | "village"`.
6. **Esforço físico (`physicalEffort`):** escala inteira de `1` (plano/acessível) a `10` (trilha pesada de montanha).
7. **Fotos grátis (NÃO invente URL!):** preencha `wikipediaTitle` (título exato na Wikipedia EN ou local, ou `null`) e **SEMPRE** preencha `commonsSearchQuery` (termo curto em inglês/local para Wikimedia Commons).
8. **Cidade-base consistente (`baseCity`):** use o nome limpo da cidade-base (ex.: `"Sarajevo"`, `"Belgrado"`, `"Cracóvia"`), mesmo quando `city` for um bairro ou vila próxima (ex.: `"Ilidža (Butmir)"`). O Bordo agrupa automaticamente pela `baseCity`.
9. **Preço local:** na Parte 1 (`localFoodAndCulture`), use `avgPriceLocal` com moeda (ex.: `"600-1.100 RSD"`, `"25-45 PLN"`). Na Parte 2 (`logistics`), informe `estimatedCost` + `currency` (`"BAM"`, `"RSD"`, `"PLN"`, `"HUF"`, `"CZK"`).
10. **Obras culturais (`culturalMedia` — incluir séries também!):** todo país novo deve incluir 16 a 22 obras curadas em `overview.culturalMedia` cobrindo **filmes (`film`), séries (`series` — pelo menos 2 a 4 séries passadas ou filmadas no país!), documentários (`documentary`), livros (`book`) e música (`music`)**, com `title`, `originalTitle`, `type`, `year`, `creator`, `relatedPlaces`, `whyWatchOrRead` e `contentWarning`. Séries levam `episodes` e `episodeMinutes`. A nota (`relevance`) e onde achar no Brasil (`availability`) seguem `docs/prompts/SERIES_E_RELEVANCIA.txt`. O script `pnpm country:build <CC>` busca automaticamente capas/pôsteres (Wikipédia + Open Library + TMDB opcional) e gera os botões JustWatch BR, Trailer, Goodreads, Spotify e YouTube Music.

---

**Lugares que não devem ser sugeridos sozinhos** (visita só com combinação, festa de um dia, casa com programação): `logistics.autoSuggest: false`.

## Como compilar qualquer país no Bordo

```bash
# 1. Coloque overview.json em data/countries/<CC>/overview.json
# 2. Coloque quantos lotes quiser em data/countries/<CC>/regions/*.json
# 3. Rode o enriquecedor automático de fotos + compilador offline:
pnpm country:build RS   # ou BA, PL, HU, CZ
```

**País grande entregue em partes** (como a Espanha): salve cada região em `regions/<id-da-região>.json` e rode o `country:build` a cada entrega. As regiões do `overview.json` ainda sem lugares ficam fora do pacote do app e entram sozinhas quando os lugares chegarem.

**`wikipediaLang`:** quando o lugar traz `wikipediaTitle`, informe também o idioma do artigo (`"en"`, `"de"`, `"es"`…). O título só é procurado naquele idioma.
