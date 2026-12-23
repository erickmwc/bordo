# Arquitetura — Projeto Bordo

Este documento registra as decisões de engenharia, estrutura do código e os motivos por trás de cada escolha técnica do aplicativo **Bordo** (nome provisório centralizado em `packages/core/src/app.config.json`).

---

## 1. Princípio fundamental: Local-First & Custo Zero

1. **Fonte da verdade no aparelho:** A interface nunca busca dados diretamente no servidor para renderizar uma tela. Toda leitura vem do **IndexedDB** local (via `Dexie` + `useLiveQuery`). Isso garante abertura instantânea e uso 100% funcional no modo avião.
2. **Nenhuma dependência de IA ou API paga:** Mapas (MapLibre GL + Protomaps / OpenFreeMap), geocoding (Photon + Nominatim com cache permanente), cálculo de distância/tempo, otimização de roteiro e alertas de saúde rodam 100% localmente ou sobre infraestrutura aberta/auto-hospedada.
3. **Única base de código (Web + PWA + Android):** `apps/web` compila em PWA instalável (`vite-plugin-pwa` + Workbox) e é empacotado nativamente em Android via **Capacitor 8** (`apps/web/android/`).

---

## 2. Estrutura do Monorepo (`pnpm workspaces`)

| Pacote / Pasta | Responsabilidade |
|---|---|
| `packages/core` | Regras de negócio puras em TypeScript estrito (zero React/DOM): configuração central (`app.config.json`), esquemas Zod, dinheiro com `decimal.js`, índice fracionário, merge LWW campo-a-campo, Haversine/tempos/bbox, otimizador de rota (vizinho mais próximo + 2-opt), parser de links do Google Maps, motor do Painel de Saúde (8 regras), formatação `Intl` e gerador da viagem de demonstração (Bálcãs 2027). |
| `apps/web` | Interface React 19 + TypeScript strict + Vite + Tailwind CSS v4 + Radix/shadcn + `motion/react` + `@dnd-kit` + `i18next` (`pt-BR`) + MapLibre GL JS + Dexie + PocketBase SDK + PWA + Capacitor 8 Android. |
| `scripts/build-offline-maps.mjs` | Roda na publicação (GitHub Actions): recorta com `go-pmtiles` cada cidade-base dos guias e um mapa-múndi leve, e os publica em `/offline-maps/` com um `index.json` (área, tamanho e SHA-256). É a origem padrão dos mapas offline do site e do APK. |
| `services/tiles` | **Opcional**, para quem tem servidor próprio (cidades fora dos guias). Serviço HTTP pequeno em Node + Hono que usa o CLI oficial `go-pmtiles` para estimar (`--dry-run`) e extrair recortes `.pmtiles` por cidade (com cache em disco por hash de `bbox + maxzoom + baseVersion`), servir o mapa-múndi `z0–z6` e expandir links curtos (`maps.app.goo.gl`) com lista estrita de domínios permitidos contra SSRF. |
| `pocketbase/` | `docker-compose.yml` + migrações JS (`pb_migrations/1700000000_init_bordo.js`) definindo todas as coleções sincronizáveis e regras de isolamento por usuário autenticado. |
| `apps/email-worker` | Esqueleto TypeScript do Cloudflare Email Worker para ingestão futura de reservas (Pós-Viagem). |
| `scripts/` | Script reproduzível `fetch-map-assets.mjs` para baixar glyphs PBF (Latin, Latin-Ext e Cirílico) e sprites para `apps/web/public/map-assets/`. |

---

## 3. Modelo de Dados e Sincronização Campo-a-Campo

### Por que UUID v7 + `fieldUpdatedAt` + `payload`?
- **UUID v7 gerado no aparelho:** cada registro nasce offline com um ID único e cronologicamente ordenável, sem precisar de resposta do servidor. A migração do PocketBase configura o campo `id` com `pattern: "^[a-zA-Z0-9-]+$"` e até 36 caracteres para aceitar UUID v7 diretamente.
- **Conflito campo a campo (LWW por campo):** toda entidade carrega um mapa `fieldUpdatedAt: Record<string, string>`. Ao gravar uma edição em `apps/web/src/db/mutations.ts`, apenas os campos alterados geram um patch mínimo na tabela `outbox` com seus respectivos timestamps.
  - Se o celular editou `title` offline e o computador editou `notes` do mesmo item offline, ao reconectar o algoritmo `mergeRecordFieldByField` (`packages/core/src/sync/merge.ts`) preserva **ambas** as alterações.
  - Se ambos editaram o mesmo campo, vence o timestamp mais recente (desempate determinístico por `updatedBy`).
- **Ordem sem conflito:** itens do roteiro, destinos e checklists usam **índice fracionário** (`fractional-indexing`), permitindo arrastar e inserir itens entre quaisquer dois vizinhos alterando apenas 1 registro.
- **Evolução aditiva de esquema:** no PocketBase, os envelopes guardam metadados indexáveis (`tripId`, `date`, `type`, `ownerId`, `updatedAt`) mais o objeto completo em `payload` (JSON). Novos campos opcionais adicionados em versões futuras não quebram clientes antigos.
- **Modo local sem login & primeiro login:** o app funciona imediatamente com um identificador local (`device-<uuid>`). Quando o usuário cria conta ou entra no PocketBase, `SyncEngine.enqueueExistingLocalRecordsForUpload` promove todos os registros locais (exceto documentos `localOnly: true`) para a `outbox` e os sincroniza.
- **Documentos sensíveis (`localOnly: true`):** blobs ficam apenas em `file_blobs` no IndexedDB do aparelho e o registro nunca entra na `outbox`.

---

## 4. Arquitetura de Mapas (Online & 100% Offline)

1. **`MapProvider` intercambiável (`apps/web/src/map/styles.ts`):**
   - **Online com `VITE_PROTOMAPS_KEY`:** `@protomaps/basemaps` com paleta customizada "Caderno de Bordo" (claro e escuro).
   - **Online sem chave (reserva gratuita):** OpenFreeMap (`https://tiles.openfreemap.org/planet`) com um estilo MapLibre próprio sobre o esquema OpenMapTiles pintado com as mesmas cores de papel (`#F6F1E7`), água azul-petróleo (`#A6CCD1`), parques verde-mar (`#D3E4DC`) e ruas creme (`#FFFDF8`), além da versão noturna (`#0F2A33`).
   - **Offline:** ao detectar ausência de conexão (`navigator.onLine === false`), o `TripMap` monta automaticamente o arquivo `.pmtiles` salvo no OPFS (web) ou Capacitor Filesystem (Android) via `PMTiles` + `FileSource`, troca para `@protomaps/basemaps` local e exibe o banner `"Offline: mapa de <Cidade> disponível"`.
2. **Fontes e ícones sem CDN:** glyphs PBF (incluindo acentos da Europa Central e alfabeto cirílico para a Sérvia) e sprites residem em `apps/web/public/map-assets/` e são cacheados pelo Service Worker (Workbox).
3. **Busca de lugares com respeito a políticas:** `apps/web/src/geocoding/search.ts` consulta primeiro o cache permanente local (`places`), aplica debounce de 400 ms na interface e throttle global de no máximo 1 requisição/segundo ao chamar Photon (com fallback para Nominatim). Consultas já feitas nunca voltam à rede.

---

## 5. Dinheiro sem Erro de Ponto Flutuante

Todos os valores monetários são armazenados como strings decimais e calculados com `decimal.js` (`packages/core/src/money/index.ts`, precisão interna de 28 dígitos, arredondamento apenas na formatação via `Intl.NumberFormat`). Moedas com paridade fixa ao euro (como `BAM = 1.95583` na Bósnia) já são resolvidas automaticamente.

---

## 6. Identidade Visual ("Caderno de Bordo")

- **Tokens CSS + Tailwind v4:** definidos em `apps/web/src/styles/tokens.css`, com tema claro (papel) como padrão e tema escuro noturno completo.
- **Tipografia auto-hospedada:** `Fraunces Variable` (títulos) e `Inter Variable` (interface) empacotadas via `@fontsource-variable/*` diretamente no bundle (zero chamadas ao Google Fonts).
- **Acessibilidade e responsividade:** alvos de toque mínimos de 44 px, contraste AA, foco visível em terracota, suporte a `prefers-reduced-motion`, atalhos de teclado no desktop (`←/→`, `N`, `/`, `Ctrl+Z`) e layout dedicado para celular (mapa em tela cheia + Fita fixa no topo + BottomSheet em 3 alturas + barra inferior).
