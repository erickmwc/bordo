# Roadmap — Projeto Bordo (Fases 3, 4 e Pós-Viagem)

As **Fases 0, 1 e 2** já estão implementadas e validadas com testes automatizados.  
Este documento detalha as próximas fases em tarefas claras e executáveis para as sessões futuras.

> **Marco importante:** a **Fase 4** (APK Android + captura GPS/fotos) precisa estar pronta **antes de 17/abr/2027**, pois sem a captura durante a viagem não haverá dados para montar o álbum e o atlas depois.

---

## Fase 3 — Gastos, Câmbio Honesto e Aba Descobrir (5 Países)

> **Pré-requisito já pronto no código:** as tabelas Dexie (`payment_methods`, `currency_lots`, `expenses`), as coleções no PocketBase e toda a matemática exata em `decimal.js` (`packages/core/src/money/index.ts`) já estão implementados e testados com Vitest!

### Bloco 3A — Gastos e Câmbio Honesto (Seção 6)
- [ ] **3A.1 — Serviço de cotações de referência offline (Frankfurter API):**
  - Criar `apps/web/src/fx/frankfurter.ts` baixando `https://api.frankfurter.app/latest?base=EUR` uma vez por dia e salvando na tabela `sync_meta` / cache Dexie por data (`YYYY-MM-DD`).
  - Integrar com `resolveReferenceRate` de `@bordo/core` (que já resolve paridade fixa `BAM = 1.95583` por EUR).
  - Criar tela/modal de taxa manual para moedas fora do BCE (como `RSD` na Sérvia).
- [ ] **3A.2 — Cadastro de Meios de Pagamento (`payment_methods`):**
  - Tela/aba dentro de Gastos ou Configurações para cadastrar cartões de crédito, débito, cartões multimoeda (Wise/Nomad) e dinheiro vivo.
  - Exibir sugestões de rótulos por país via `COUNTRY_PAYMENT_HINTS` (BR: `"IOF + spread (%)"`, sempre digitado pelo usuário, nunca fixo no código) e tarifa fixa por transação.
- [ ] **3A.3 — Carteira de Câmbio (`currency_lots`):**
  - Tela "Carteira de câmbio" para registrar cada compra de moeda antes ou durante a viagem (ex.: `500 EUR` pagos com `3.150 BRL` → taxa efetiva `6,30`).
  - Exibir saldo disponível por moeda e por pessoa + custo médio ponderado (`calculateWeightedAverageLotRate`).
  - Ao lançar um gasto em dinheiro vivo, consumir automaticamente a carteira via `consumeCurrencyLotsWeightedAverage`.
- [ ] **3A.4 — Lançamento e Conciliação de Gastos (`expenses`):**
  - Substituir a tela placeholder `ComingSoonTripPage (expenses)` pela tela completa `ExpensesPage.tsx`.
  - Formulário rápido de gasto: valor + moeda original (sugerida pela cidade do dia), descrição, categoria, local opcional, meio de pagamento, quem pagou, divisão (`exact`, `percent`, `shares`) e foto/PDF de recibo (reutilizando `file_blobs` offline).
  - Estimativa imediata na hora do lançamento via `estimateExpenseConversion`.
  - Fluxo **"Confirmar com a fatura"**: o usuário informa o valor final cobrado (`amountCharged`) → chama `confirmExpenseWithStatement` e exibe o selo honesto (ex.: *"Você pagou 2,1% acima da cotação de referência"*).
- [ ] **3A.5 — Relatórios Financeiros e Acerto de Contas:**
  - Totais na moeda de casa de cada membro e na moeda base da viagem: por dia, por cidade, por categoria e por pessoa.
  - Comparativo *Orçado × Gasto* (usando os custos estimados nos `itinerary_items` e `reservations`).
  - Quadro **"Custo real do câmbio por cartão"** (`calculateExchangeCostByPaymentMethod`) mostrando qual meio de pagamento compensou mais.
  - Painel **"Acerto de contas"** (`settleBalances`) exibindo o menor número de transferências para zerar o grupo.
- [ ] **3A.6 — Dados de exemplo de gastos na viagem Bálcãs 2027:**
  - Estender `packages/core/src/demo/balkans2027.ts` com meios de pagamento de exemplo (cartão de crédito BRL, cartão multimoeda EUR, dinheiro vivo de um lote de câmbio) e gastos de exemplo em `EUR`, `HUF`, `PLN`, `CZK` e `RSD`.
- [ ] **3A.7 — Testes E2E da Fase 3A:**
  - Fluxo Playwright: cadastrar lote de câmbio → lançar gasto em `HUF` no cartão e em `EUR` no dinheiro vivo → confirmar fatura e conferir % acima da referência → validar acerto de contas offline.

### Bloco 3B — Recomendações de Lugares / Aba Descobrir (Seção 7)
- [ ] **3B.1 — Script gerador offline (`scripts/build-recommendations.mjs`):**
  - Rodar uma única vez no computador ou homelab para os **5 países desta versão**: Bósnia e Herzegovina (`BA`), Sérvia (`RS`), Hungria (`HU`), Polônia (`PL`) e República Tcheca (`CZ`).
  - Consultar Wikidata via SPARQL por atrações, museus, monumentos, parques, mirantes, igrejas e memoriais, com coordenadas, número de sitelinks na Wikipedia e flag Patrimônio Mundial da UNESCO.
  - Buscar resumo da Wikipedia em `pt` (com fallback para `en`) e metadados da foto principal no Wikimedia Commons (URL de miniatura, autor e licença).
  - Calcular **índice de fama** determinístico (sem IA): baseado em `sitelinks` + bônus UNESCO, classificando em *"Famoso no mundo"*, *"Destaque da cidade"* e *"Joia escondida"*.
  - Gerar 5 arquivos compactos `apps/web/public/recommendations/{BA,RS,HU,PL,CZ}.json` cacheados pelo Workbox para acesso 100% offline.
- [ ] **3B.2 — Tela Viagem › Descobrir (`DiscoverPage.tsx`):**
  - Substituir a tela placeholder `ComingSoonTripPage (discover)` pela aba Descobrir completa (lista + mapa).
  - Filtros por cidade/país da viagem, categoria e nível de fama.
  - Ações em cada cartão: **"Adicionar ao roteiro"** (escolhendo o dia), **"Enviar ao banco de ideias"** e **"Ver no Google Maps"** (link externo sem API nem custo, para consultar avaliações).
  - Rodapé e modal exibindo claramente as atribuições obrigatórias: *Wikidata (CC0)*, *Wikipedia (CC BY-SA)* e autor + licença de cada foto do Wikimedia Commons.
- [ ] **3B.3 — Testes E2E da Fase 3B:**
  - Abrir aba Descobrir em modo avião → filtrar por museus em Budapeste → adicionar ao roteiro → verificar que o lugar aparece no dia e no mapa.

---

## Fase 4 — APK Android e Captura da Viagem (Pronta antes de 17/abr/2027)

> **Pré-requisito já pronto no código:** projeto Capacitor 8 em `apps/web/android/` e tipos `TrackPoint`, `TripStep`, `TripPhoto` em `packages/core/src/schemas/entities.ts`.

### Bloco 4A — Build do APK Android Direto (sem Play Store)
- [ ] **4A.1 — Assinatura e build reproduzível:**
  - Configurar `signingConfigs` em `apps/web/android/app/build.gradle` lendo keystore via variáveis de ambiente (`BORDO_KEYSTORE_PATH`, `BORDO_KEYSTORE_PASS`, etc. — nunca no repositório).
  - Criar script `pnpm android:apk` que executa `pnpm build`, `cap sync android` e `./gradlew assembleRelease`, produzindo o `.apk` instalável direto no aparelho.
- [ ] **4A.2 — Integrações nativas Android:**
  - Ativar plugin nativo de controle de brilho de tela no visualizador de cartão de embarque (`DocumentsPage.tsx`), elevando para 100% ao abrir e restaurando ao fechar.
  - Validar abertura do intent `geo:` no Android com Organic Maps e Google Maps.

### Bloco 4B — Modo "Hoje" (Companheiro Durante a Viagem)
- [ ] **4B.1 — Tela / Modo "Hoje":**
  - Detectar automaticamente o dia atual dentro das datas da viagem (ou permitir simular uma data de teste).
  - Mostrar em destaque: **próxima parada**, distância a partir da posição GPS atual, botão **"Ir"** grande, hospedagem da noite, cartões de embarque / reservas do dia e botão rápido **"Registrar gasto agora"**.

### Bloco 4C — Captura de Trilha GPS, Passos e Fotos EXIF
- [ ] **4C.1 — Tabelas locais + sync para captura:**
  - Adicionar tabelas `track_points`, `steps` e `photos` no Dexie (`apps/web/src/db/database.ts`) e nova migração aditiva no PocketBase.
- [ ] **4C.2 — Rastreio GPS em segundo plano opcional:**
  - Integrar `@capgo/background-geolocation` no projeto Capacitor Android com modo econômico de bateria (filtro por distância mínima, ex.: 50 m) e **notificação persistente visível** enquanto ativo, com botão ligar/pausar fácil na tela.
- [ ] **4C.3 — Detecção automática de "Passos" (`packages/core/src/capture/steps.ts`):**
  - Implementar algoritmo puro e testado em Vitest: agrupar sequências de `track_points` onde o viajante ficou parado **mais de 30 minutos num raio de 150 metros**, associando automaticamente ao lugar mais próximo em `places` ou `itinerary_items`.
- [ ] **4C.4 — Encaixe de fotos com EXIF:**
  - Importar fotos selecionadas da galeria no aparelho, ler timestamp e coordenadas GPS dos metadados EXIF localmente (ex.: biblioteca `exifr`), encaixar automaticamente nos `steps` correspondentes e permitir escrever uma legenda de diário.
- [ ] **4C.5 — Teste de campo (ensaio geral antes de abril/2027):**
  - Instalar o APK no aparelho Android, caminhar em modo avião com rastreio ligado, tirar fotos, validar detecção de passo + consumo de bateria + sincronização ao reconectar no Wi-Fi.

---

## Depois da Viagem (Backlog de Evolução)

Funcionalidades registradas para depois do retorno da viagem (sem urgência antes de abril/2027):

1. **Importação automática de reservas (e-mail, PDF e Compartilhar do Android):**
   - Implementar `apps/email-worker` (Cloudflare Email Worker) + ação *Compartilhar* no Android.
   - Pipeline em 3 camadas: (1) extração determinística de **JSON-LD `schema.org`** (FlightReservation, LodgingReservation, TrainReservation); (2) templates regex para companhias/sites comuns; (3) **IA opcional apenas como plano B** quando os dois primeiros falharem.
2. **Convites e papéis para o grupo de viagem:**
   - Fluxo completo de convite por e-mail/link para `trip_members` respeitando permissões `owner`, `editor`, `viewer` e `follower` nas regras do PocketBase.
3. **Álbum da viagem e livro em PDF:**
   - Transformar trilha GPS + passos + notas de diário + fotos numa linha do tempo editorial com mapa de cada trecho e exportação para **livro em PDF** pronto para impressão.
4. **Atlas pessoal de lugares visitados:**
   - Mapa-múndi cumulativo com todos os países, cidades e quilômetros percorridos em todas as viagens concluídas.
5. **Expansão do Descobrir:**
   - Rodar `scripts/build-recommendations` para novos países e integrar trechos de guias abertos (ex.: Wikivoyage).
6. **Novos idiomas:**
   - Adicionar arquivos `en.json` e `es.json` sobre a base `i18next` já preparada.
7. **Inovações de experiência registradas na especificação:**
   - **Medidor de cansaço do dia:** indicador visual baseado em total de km a pé, número de paradas e deslocamentos entre cidades.
   - **Cartão de deslocamento entre cidades:** resumo visual dos dias de transição (check-out → transporte → check-in → fuso).
   - **Cofre de emergência:** acesso em 1 toque (mesmo offline) para telefones locais de emergência, consulado, número da apólice de seguro e bloqueio de cartões.
   - **Planejado × Vivido:** comparação lado a lado entre o roteiro planejado antes da viagem e a trilha/passos efetivamente vividos.
