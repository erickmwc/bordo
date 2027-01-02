# Roadmap de Expansão e Escala — Projeto Bordo (2026 → Global)

Este documento organiza, em português simples, o plano estratégico para evoluir o **Bordo** de um companheiro da viagem Bálcãs & Europa Central 2027 para uma **plataforma pública, gratuita, 100% offline-first e escalável para dezenas/centenas de países** — mantendo custo de manutenção próximo de **R$ 0/mês** e **zero gasto com tokens de IA**.

---

## Onde estamos hoje (Concluído)

- [x] **Fases 0 a 4 concluídas:** Roteiro com fotos e mapa offline, Autoplanejador (0 tokens), Reservas, Documentos offline com brilho máximo, Checklists, Painel de Saúde, Gastos com câmbio honesto e acerto de contas, Modo "Hoje", Captura GPS + Passos automáticos + Fotos EXIF, e APK Android direto.
- [x] **Motor de Pontuação Personalizada 0–100 (0 tokens / 100% offline):** cruza 11 dimensões de interesse, sazonalidade nos 12 meses, perfil (solo/casal/família/sênior), esforço físico, carro e dia de chuva.
- [x] **Biblioteca Editorial v2 (`bordo-country-master-v2`) — TODOS os 5 países da rota 2027 com 100% de fotos e capas verificadas:**
  - **Hungria (`HU`):** 702 lugares · 5 regiões · 28 itens gastronômicos · 22 obras culturais (18/22 capas)
  - **República Tcheca (`CZ`):** 649 lugares · 5 regiões · 27 itens gastronômicos · 22 obras culturais (18/22 capas)
  - **Bósnia e Herzegovina (`BA`):** 600 lugares · 5 regiões · 28 itens gastronômicos · 25 obras culturais (20/25 capas)
  - **Polônia (`PL`):** 492 lugares · 6 regiões · 26 itens gastronômicos · 22 obras culturais (18/22 capas)
  - **Sérvia (`RS`):** 339 lugares (18 joias escondidas) · 5 regiões · 24 itens gastronômicos · 23 obras culturais (18/23 capas)
  - **Portugal (`PT`, fora da rota 2027):** 669 lugares · 7 regiões (com Madeira e Açores) · 28 itens gastronômicos · 24 obras culturais, ainda sem fotos, capas nem ordem para assistir
  - **Áustria (`AT`, fora da rota 2027):** 904 lugares (23 joias) · 9 regiões · 30 itens gastronômicos · 24 obras culturais com ordem (21 capas) · 18 marcos de história · 387 fotos
  - **Espanha (`ES`, em construção):** 1.761 lugares em 7 das 13 regiões · 62 itens gastronômicos · 36 obras culturais com ordem (33 capas) · 24 marcos de história · 696 fotos. Faltam as duas Andaluzias, Galícia, Astúrias e Cantábria, País Basco/Navarra/La Rioja, Canárias e as joias
  - **Alagoas (`BR-AL`, primeiro guia por estado do Brasil):** 161 lugares (9 joias) · 7 regiões · 28 itens gastronômicos · 21 obras culturais com ordem para assistir · 13 marcos de história · 16 lugares com aviso de maré · 89 fotos e 14 capas escolhidas em `photos.json`
  - **Montenegro (`ME`, fora da rota 2027, primeiro guia com coleta com prova):** 42 lugares (6 joias) · 4 regiões · 12 itens gastronômicos · 10 marcos de história · 10 obras culturais com ordem (8 capas) · 30 fotos olhadas uma a uma · selos: 11 `conferido` e 31 `com_fonte` (o app ainda não mostra o selo)
  - **Cabo Verde (`CV`, fora da rota 2027):** 169 lugares · 9 ilhas · 12 comidas e compras · 10 marcos de história · 8 obras (sem capa) · 101 fotos · sem joias · publicado em 29/12/2026
  - **Malta (`MT`, teste de coleta básica):** 45 lugares · 42 fotos · 4 regiões · 6 comidas · sem restaurantes, obras nem joias · publicado
  - **Eslovênia (`SI`, fora da rota 2027):** 783 lugares (5 joias) · 608 fotos · 7 regiões · 31 itens gastronômicos · 12 marcos de história · 19 obras (sem capa) · selos: 510 `conferido` e 273 `com_fonte` · publicado em 01/01/2027
  - *(Total atual v2: **6.319 lugares**, **3.942 com foto** · 60 regiões · **229 obras culturais, 168 com capa/pôster**)*

---

## Etapa 5 — Fechar os 5 Países da Rota 2027 + Especial "Filmes, Séries e Livros" (Concluída!)
**Objetivo:** Deixar todos os países da viagem de abril/2027 no padrão máximo v2 e inaugurar o diferencial cultural do Bordo.

- [x] **5.1 — Guia completo v2 da Hungria (`HU`):** 702 lugares em documento único `full_country` + 100% fotos verificadas + 18 obras culturais via `pnpm country:build HU`.
- [x] **5.2 — Guia completo v2 da República Tcheca (`CZ`):** 649 lugares em documento único `full_country` (Praga: 169) + 5 regiões + 100% fotos verificadas + 18 obras culturais via `pnpm country:build CZ`.
- [x] **5.3 — Expansão completa da Bósnia (`BA`):** ampliada de 124 para 600 lugares (Sarajevo: 152, Mostar: 86) + 5 regiões + 100% fotos verificadas + 20 obras culturais via `pnpm country:build BA`.
- [x] **5.4 — Especial "Para entrar no clima: Filmes, Séries, Livros e Música":**
  - [x] Seção `culturalMedia` e **5ª aba no Guia Completo do País** (`CountryGuideModal.tsx`) 100% offline e sem API paga;
  - [x] Enriquecimento automático de **capa/pôster** no script de build (Wikipédia + Open Library para livros + TMDB gratuito opcional via `TMDB_API_KEY`) com **92/138 obras com capa verificada** e botões externos diretos:
    - **Filmes, séries e documentários:** **"Onde assistir (JustWatch BR)"** + **"Trailer"**;
    - **Livros:** **"Ver no Goodreads"**;
    - **Música:** **"Spotify"** + **"YouTube Music"**.
  - [x] Preenchido `culturalMedia` completo em **todos os 5 países** (`HU`, `CZ`, `BA`, `PL` e `RS`).

- [x] **5.5 — Séries e ordem para assistir:** 2 a 4 séries por país e nota editorial 0–100 (história 40, ligação com os lugares 25, importância cultural 20, facilidade 15) em três grupos: Essencial, Vale a pena e Se sobrar tempo. Pronto nos 5 países da rota e em Alagoas (falta PT); faltam as capas das 20 séries novas.

---

## Etapa 6 — Arquitetura de Escala Global ("Pacotes por País sob Demanda")
**Objetivo:** Permitir crescer de 5 países (1.000 lugares) para **50, 100 ou 195 países (30.000+ lugares)** mantendo o app abrindo em < 1 segundo no celular e sem engordar o download inicial.

- [x] **6.1 — Índice Global Leve (`countries-index.json`, ~2,3 KB):**
  - Gerado automaticamente por script (`pnpm countries:index` / `pnpm country:build <CC>`) com código, nome, continente, nº de lugares/regiões/obras, tamanho em KB e **hash SHA-256** de integridade.
- [x] **6.2 — Download Sob Demanda por País (igual aos Mapas Offline):**
  - Pré-carregamento global dos JSONs removido do Service Worker (precache caiu de ~10,6 MB para ~4,9 MB);
  - Baixa automaticamente no Wi-Fi apenas os países presentes na viagem ativa (destinos + paradas individuais), perguntando sempre em dados móveis/roaming ou Safari/iOS;
  - Download atômico com conferência **SHA-256** + pedido de armazenamento persistente (`navigator.storage.persist()`) + selo único **"Pronto para usar sem internet"**;
  - Modal **"Guias offline"** para baixar, atualizar ou remover países com segurança (mostrando espaço liberado e preservando 100% das paradas e notas do roteiro).
- [x] **6.3 — Linha de Produção Contínua de Novos Países:**
  - Qualquer novo país (ex.: Itália, Japão, Portugal, Argentina, Croácia, Grécia) entra só colocando `data/countries/<CC>/` e rodando `pnpm country:build <CC>` (gera `<CC>.json` + atualiza `countries-index.json` automaticamente, zero alteração de código no app!). No Brasil, cada estado é um guia: `data/countries/BR-<UF>/` e `pnpm country:build BR-<UF>`; o app o escolhe pela posição da cidade.
  - **Regra obrigatória para todos os próximos prompts de países:** a seção `culturalMedia` deve incluir **séries** (`type: "series"`) além de filmes, documentários, livros e música (mínimo sugerido: 2–4 séries relevantes passadas ou filmadas no país, além dos filmes, livros e álbuns/artistas).
- [ ] **6.4 — Rede de Segurança Mundial:**
  - Manter busca aberta gratuita (OpenStreetMap/Photon + Wikipédia) no botão "+ Adicionar parada" para qualquer cidadezinha do planeta que ainda não tenha guia editorial v2.

---

## Etapa 7 — Site Público e Gratuito (Operação de Custo Quase Zero)
**Objetivo:** Abrir o Bordo para qualquer viajante usar gratuitamente, com previsibilidade total de custos.

### Modelo de Custos e Armazenamento

| Camada | Onde fica guardado | Custo mensal estimado | Observação |
|---|---|---|---|
| **Site + Guias dos Países** (`*.json`) | Cloudflare Pages / GitHub Pages | **R$ 0/mês** | Tráfego ilimitado gratuito no Cloudflare Pages |
| **Mapas Offline PMTiles** | Cloudflare R2 (10 GB grátis + egresso grátis) | **R$ 0/mês** | Sem taxa por download mesmo com milhares de usuários |
| **Dados das viagens (modo local-first)** | **No celular/PC de cada usuário** (IndexedDB/Dexie) | **R$ 0/mês** | O modo offline **não** usa espaço no seu servidor! |
| **Domínio próprio** (`bordo.app` / `.com.br`) | Registrador de domínio | **~R$ 40–90/ano** | Único custo fixo no modo 100% local |
| **Sincronização em nuvem / Grupo (opcional)** | 1 VPS leve rodando PocketBase (Go) | **~R$ 30–60/mês** | Só necessário se oferecer nuvem própria para vários usuários; limitar a texto/JSON + PDFs leves (ex.: 20 MB/conta) e manter fotos grandes apenas no aparelho ou Google Drive do usuário |
| **Leitura de E-mails de Reserva** | Cloudflare Email Routing + Email Worker | **R$ 0/mês** | 100% regras determinísticas (JSON-LD `schema.org` + `.ics` + `.pkpass` + regex) -> **0 tokens de IA**! E-mails brutos expiram do servidor após o aparelho baixar |

- [ ] **7.1 — Hospedagem pública em domínio próprio (Cloudflare Pages + R2):** migrar build público para domínio próprio mantendo deploy automático via GitHub Actions.
- [ ] **7.2 — Backup/Portabilidade para o usuário:** manter exportação/importação ZIP completa + avaliar backup opcional direto no **Google Drive pessoal do próprio usuário** (zero custo de armazenamento para você!).
- [ ] **7.3 — Contribuição comunitária controlada:** link simples "Sugerir correção ou novo lugar" (abre formulário/issue estruturada para revisão antes de entrar no catálogo oficial).

---

## Etapa 8 — Multi-usuário, Importação por E-mail e Memórias Pós-Viagem
**Objetivo:** Recursos avançados para viagens em grupo e lembranças eternas (planejado para depois do ensaio geral e da viagem 2027).

- [ ] **8.1 — Importação automática de reservas por e-mail e arquivos (zero tokens):**
  - **Versão local 100% offline (sem domínio nem servidor):** botão na aba **Reservas** para importar arquivo `.ics` (calendário), `.eml` (e-mail salvo) ou `.pkpass` (cartão de embarque) — o próprio navegador lê JSON-LD `schema.org` / iCalendar e cria a reserva na hora;
  - **Versão por encaminhamento de e-mail:** endereço exclusivo por viagem (`viagem-xxxx@import.bordo.app`) via Cloudflare Email Routing + `apps/email-worker`;
  - Extração sem IA via JSON-LD `schema.org`, `.ics` e `.pkpass` + fila de confirmação rápida para formatos incomuns;
  - Limpeza automática dos e-mails brutos no servidor após sincronização no aparelho.
- [ ] **8.2 — Viagens compartilhadas em grupo (PocketBase):**
  - Convite por link/e-mail com papéis (`owner`, `editor`, `viewer`, `follower`) e sincronização apenas de dados leves + PDFs (fotos ficam locais ou no Drive do usuário).
- [ ] **8.3 — Experiências memoráveis de viagem:**
  - **Álbum / Livro da Viagem em PDF:** virou o **Livro de Bordo eterno** (Prioridade 3, em etapas);
  - **Atlas Pessoal Acumulativo** (mapa-múndi com todos os países e km percorridos);
  - **Medidor de cansaço do dia**, **Cartão de deslocamento entre cidades**, **Cofre de emergência offline** e **Planejado × Vivido**;
  - **Novos idiomas** (`en`, `es`) sobre a base `i18next` já pronta.

---

## Diferenciais Priorizados (Comparativo de Mercado · Prioridade 1 = maior → 5 = menor)

Lista viva de diferenciais exclusivos selecionados a partir da análise competitiva contra Wanderlog e TripProf (sempre com **custo ~R$ 0** e **zero tokens de IA**):

### Prioridade 3
- [x] **Filtros por gosto e limites** (temas quero/não quero, viajar com mãe/pai/avós, joias escondidas), **Autoplanejar que completa o dia** e **previsão do tempo** com aviso de chuva.
- [x] **[Prioridade 3 · Esforço Médio] Dia Gêmeo de chuva:**
  - **O que é:** botão **"Choveu? Plano B"** no **Roteiro** e no **Modo Hoje** (100% offline), com seletor **Agora / Tarde / Dia todo**. Valida dias de fechamento (ex.: museus fechados às segundas), protege reservas/ingressos pagos com aviso **"🔒 Mantido · Leve capa"**, nunca lota outro dia (guarda em "Para depois" se não couber), explica cada sugestão coberta em português claro (*"Coberto · a 6 min a pé · aberto até 18h"*), permite recusar/travar em 1 toque e deixa uma faixa fixa persistente **"☔ Plano B de chuva ativo · Voltar ao original"** que sobrevive a fechar o app e preserva edições posteriores.
  - **Por que supera os rivais:** nem Wanderlog nem TripProf ajustam o roteiro automaticamente por clima nem protegem contra museu fechado.
  - **Como funciona com custo R$ 0:** motor puro determinístico local (`packages/core/src/optimize/rainyDay.ts`) usando os dados de chuva e horários salvos em cada parada + pacotes offline.
- [x] **[Prioridade 3 · Esforço Médio a Alto] Livro de Bordo eterno (HTML único + PDF):**
  - **O que é:** ao fim da viagem, o app gera um arquivo único e bonito (`.html` autocontido com mapa animado, fotos reduzidas, passos e textos do diário) que abre em qualquer navegador daqui a 20 anos — além da versão em PDF pronta para imprimir.
  - **Por que supera os rivais:** o Polarsteps vende livro impresso e o TripProf prende as memórias no servidor deles; aqui a lembrança é um arquivo eterno que pertence ao viajante.
  - **Como funciona com custo R$ 0:** tudo é montado localmente no aparelho, que reduz as fotos uma a uma; nada sobe para servidor.
  - [x] **Etapa 1 — Livro básico:** tela `Livro de Bordo` (pela Visão geral), escolha de dias, notas, fotos e capa, prévia e arquivo `.html` único com capa, números, capítulos por cidade, passos, textos e fotos.
  - [x] **Etapa 2 — Mapa animado:** rota entre as cidades sobre o contorno dos países, desenhada dentro do arquivo, sempre offline.
  - [x] **Etapa 3 — PDF:** páginas A4 numeradas, fotos nítidas para papel e nunca cortadas, pela impressão do navegador e, no APK, pela do Android (`BookPrinterPlugin.java`).
  - [x] **Etapa 4 — Acabamento:** mapa de ruas por cidade com os lugares numerados (do mapa baixado ou da internet), trilha do GPS opcional, desligada por padrão, e destaque no Hoje e na Visão geral quando a viagem acaba.

### Prioridade 4
- [ ] **[Prioridade 4 · Esforço Baixo] Prova do Modo Avião:**
  - **O que é:** antes de embarcar, 1 toque testa tudo no aparelho e responde **"Pronto para voar"** ou aponta exatamente o que falta (ex.: *"Falta baixar o mapa offline de Cracóvia"*, *"Falta PDF do voo"*). Confere mapas, PDFs, guias dos países da rota e cotações salvas.
  - **Por que supera os rivais:** no Wanderlog, o próprio conselho oficial é testar manualmente em modo avião por conta própria.
  - **Como funciona com custo R$ 0:** extensão direta do Painel de Saúde verificando os caches locais do Dexie/Service Worker.
- [ ] **[Prioridade 4 · Esforço Médio] "O que cabe agora?" (Modo Janela de Tempo):**
  - **O que é:** você informa *"tenho 1h40 até o trem"* e o app lista exatamente o que dá para visitar perto da sua posição atual **e voltar a tempo**, destacando a hora-limite de saída.
  - **Por que supera os rivais:** outros apps só mostram lugares próximos, sem garantir retorno com margem de segurança.
  - **Como funciona com custo R$ 0:** combina nota 0–100 + distância GPS + `durationMinutes` do catálogo + margem de folga generosa (compensando trajeto real vs. linha reta).

### Prioridade 5
- [ ] **[Prioridade 5 · Esforço Baixo] Viagem num link, sem conta (ótimo para grupos também):**
  - **O que é:** um botão gera um link ou QR code da viagem. Quem abre vê o roteiro inteiro (mesmo sem criar conta) e pode tocar em **"Copiar para mim"**. Gastos pessoais e documentos/passagens ficam automaticamente de fora por privacidade.
  - **Por que supera os rivais:** no TripProf, quem entra numa viagem grátis só lê; no Wanderlog, o plano fica preso no servidor deles e exige conta.
  - **Como funciona com custo R$ 0:** o roteiro vai compactado dentro do próprio endereço após o `#` (hash da URL), que nunca é enviado a nenhum servidor. Para viagens muito grandes (ou envio em grupo), gera automaticamente um arquivo leve pronto para mandar no WhatsApp.
- [ ] **[Prioridade 5 · Esforço Baixo] Mostre ao Taxista (Cartão Local em Tela Cheia):**
  - **O que é:** tela cheia de alto contraste com o nome e endereço do hotel/parada no **alfabeto local** (ex.: cirílico na Sérvia, japonês, árabe), mais ~40 frases prontas essenciais (ex.: *"sou alérgico a amendoim"*, *"preciso de uma farmácia"*).
  - **Por que supera os rivais:** nenhum dos concorrentes oferece cartão local legível para mostrar direto ao motorista/atendente.
  - **Como funciona com custo R$ 0:** nomes locais já vêm do OpenStreetMap/catálogo; frases fixas por idioma são traduzidas e revisadas por falante nativo (especialmente alergias e saúde) uma única vez e salvas offline.
- [ ] **[Prioridade 5 · Esforço Baixo a Médio] Página de Colecionáveis / Adesivos de Viagem (Passaporte de Selos):**
  - **O que é:** uma página especial em estilo "caderno de passaporte / mala de adesivos" onde o viajante desbloqueia **selos e adesivos ilustrados** conforme visita cada país (e marcos especiais), com data do primeiro registro e contagem da coleção (ex.: *"5/5 países dos Bálcãs & Europa Central"*).
  - **Por que encanta e diferencia:** traz o prazer tátil de colecionar carimbos de passaporte e adesivos de mala para dentro do Caderno de Bordo — sem gamificação irritante nem anúncios.
  - **Como funciona com custo R$ 0:** adesivos vetoriais leves (SVG) embutidos no app + desbloqueio 100% local no Dexie com base nos países presentes em viagens concluídas, paradas marcadas como feitas ou Passos GPS registrados no país.

### Em Avaliação / Integração Futura
- [ ] **[Observação · Integração futura · Esforço Médio] Modo Surpresa:**
  - **O que é:** quem planeja esconde o destino e envia uma viagem lacrada ao parceiro/amigo, com envelopes que abrem por data ou GPS (*"leve casaco"*, *"vá ao portão 12"*, *"é Budapeste!"*).
  - **Nota do dono:** já existe um outro projeto/app próprio feito separadamente com esse conceito — avaliar trazer/integrar para dentro do Bordo no futuro (usando a mesma mecânica de link sem servidor da ideia "Viagem num link").
- [ ] **[Prioridade a definir · Esforço Médio] Índice Bordo do Câmbio (Página Pública Mensal):**
  - **O que é:** ranking público mensal mostrando quanto cada cartão/conta multimoeda realmente cobrou acima da cotação de referência, medido a partir de conciliações reais de faturas enviadas voluntariamente e de forma anônima pelos viajantes (apenas 3 campos: nome do cartão, mês e % acima da referência).
  - **Por que gera divulgação orgânica:** nenhum rival tem conciliação de fatura real; jornalistas, YouTubers e blogs de milhas adoram citar esse tipo de índice transparente.
  - **Como funciona com custo R$ 0:** coleta anônima via Cloudflare Workers (plano grátis: 100 mil req/dia) + publicação apenas com volume mínimo de amostras por cartão e metodologia aberta.


