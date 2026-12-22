# Roadmap de Expansão e Escala — Projeto Bordo (2026 → Global)

Este documento organiza, em português simples, o plano estratégico para evoluir o **Bordo** de um companheiro da viagem Bálcãs & Europa Central 2027 para uma **plataforma pública, gratuita, 100% offline-first e escalável para dezenas/centenas de países** — mantendo custo de manutenção próximo de **R$ 0/mês** e **zero gasto com tokens de IA**.

---

## Onde estamos hoje (Concluído)

- [x] **Fases 0 a 4 concluídas:** Roteiro com fotos e mapa offline, Autoplanejador (0 tokens), Reservas, Documentos offline com brilho máximo, Checklists, Painel de Saúde, Gastos com câmbio honesto e acerto de contas, Modo "Hoje", Captura GPS + Passos automáticos + Fotos EXIF, e APK Android direto.
- [x] **Motor de Pontuação Personalizada 0–100 (0 tokens / 100% offline):** cruza 11 dimensões de interesse, sazonalidade nos 12 meses, perfil (solo/casal/família/sênior), esforço físico, carro e dia de chuva.
- [x] **Biblioteca Editorial v2 (`bordo-country-master-v2`) com 100% de fotos verificadas:**
  - **Bósnia e Herzegovina (`BA`):** 124 lugares · 5 regiões · 23 itens gastronômicos
  - **Sérvia (`RS`):** 297 lugares · 5 regiões · 24 itens gastronômicos
  - **Polônia (`PL`):** 492 lugares · 6 regiões · 26 itens gastronômicos
  - *(Total atual v2: **913 lugares** com **913/913 fotos verificadas** + Hungria e Rep. Tcheca ainda no formato v1)*

---

## Etapa 5 — Fechar os 5 Países da Rota 2027 + Especial "Filmes, Séries e Livros"
**Objetivo:** Deixar todos os países da viagem de abril/2027 no padrão máximo v2 e inaugurar o diferencial cultural do Bordo.

- [ ] **5.1 — Guia completo v2 da Hungria (`HU`):** testar coleta unificada (experimento em 1 prompt) vs. lotes temáticos, auditar qualidade, enriquecer 100% das fotos via `pnpm country:build HU`.
- [ ] **5.2 — Guia completo v2 da República Tcheca (`CZ`):** Praga (3 lotes), Boêmia do Sul (Český Krumlov), Morávia (Brno/Olomouc), Oeste Termal (Karlovy Vary) e Norte/Bohemian Switzerland.
- [ ] **5.3 — Expansão opcional da Bósnia (`BA`):** ampliar Sarajevo (25 → ~70) e Herzegovina/Mostar (25 → ~50) usando o Caminho A (lotes temáticos).
- [ ] **5.4 — Especial "Para entrar no clima: Filmes, Séries, Livros e Música":**
  - Adicionar seção opcional `culturalMedia` em `overview.json` (título em pt-BR + original, tipo `filme | serie | documentario | livro | musica`, ano, diretor/autor, cidade/região retratada, motivo para ver/ler antes de viajar e aviso de tema sensível).
  - Criar **5ª aba no Guia Completo do País** (`CountryGuideModal.tsx`) 100% offline e sem API paga.
  - Preencher `culturalMedia` para BA, RS, PL, HU e CZ.

---

## Etapa 6 — Arquitetura de Escala Global ("Pacotes por País sob Demanda")
**Objetivo:** Permitir crescer de 5 países (1.000 lugares) para **50, 100 ou 195 países (30.000+ lugares)** mantendo o app abrindo em < 1 segundo no celular e sem engordar o download inicial.

- [ ] **6.1 — Índice Global Leve (`countries-index.json`, ~20 KB):**
  - Gerado automaticamente por script a partir dos países compilados (código, nome, continente, nº de lugares, nº de regiões, versão do pacote, tamanho em KB).
- [ ] **6.2 — Download Sob Demanda por País (igual aos Mapas Offline):**
  - Remover o pré-carregamento obrigatório de todos os países de uma vez;
  - Baixar automaticamente apenas os países presentes na viagem ativa do usuário (ou quando o usuário escolher um país na aba Descobrir / clicar em **"Baixar guia offline"**);
  - Salvar no Dexie do aparelho com botão para atualizar ou limpar cache de países antigos.
- [ ] **6.3 — Linha de Produção Contínua de Novos Países:**
  - Qualquer novo país (ex.: Itália, Japão, Portugal, Argentina, Croácia, Grécia) entra só colocando `data/countries/<CC>/` e rodando `pnpm country:build <CC>` (zero alteração de código no app!).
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

- [ ] **8.1 — Importação automática de reservas por e-mail (zero tokens):**
  - Endereço exclusivo por viagem (`viagem-xxxx@import.bordo.app`) via Cloudflare Email Routing + `apps/email-worker`;
  - Extração sem IA via JSON-LD `schema.org`, `.ics` e `.pkpass` + fila de confirmação rápida para formatos incomuns;
  - Limpeza automática dos e-mails brutos no servidor após sincronização no aparelho.
- [ ] **8.2 — Viagens compartilhadas em grupo (PocketBase):**
  - Convite por link/e-mail com papéis (`owner`, `editor`, `viewer`, `follower`) e sincronização apenas de dados leves + PDFs (fotos ficam locais ou no Drive do usuário).
- [ ] **8.3 — Experiências memoráveis de viagem:**
  - **Álbum / Livro da Viagem em PDF** (trilha GPS + passos + fotos EXIF + diário);
  - **Atlas Pessoal Acumulativo** (mapa-múndi com todos os países e km percorridos);
  - **Medidor de cansaço do dia**, **Cartão de deslocamento entre cidades**, **Cofre de emergência offline** e **Planejado × Vivido**;
  - **Novos idiomas** (`en`, `es`) sobre a base `i18next` já pronta.

---

## Diferenciais Priorizados (Comparativo de Mercado · Prioridade 1 = maior → 5 = menor)

Lista viva de diferenciais exclusivos selecionados a partir da análise competitiva contra Wanderlog e TripProf (sempre com **custo R$ 0** e **zero tokens de IA**):

- [ ] **[Prioridade 5 · Esforço Baixo] Viagem num link, sem conta (ótimo para grupos também):**
  - **O que é:** um botão gera um link ou QR code da viagem. Quem abre vê o roteiro inteiro (mesmo sem criar conta) e pode tocar em **"Copiar para mim"**. Gastos pessoais e documentos/passagens ficam automaticamente de fora por privacidade.
  - **Por que supera os rivais:** no TripProf, quem entra numa viagem grátis só lê; no Wanderlog, o plano fica preso no servidor deles e exige conta.
  - **Como funciona com custo R$ 0:** o roteiro vai compactado dentro do próprio endereço após o `#` (hash da URL), que nunca é enviado a nenhum servidor. Para viagens muito grandes (ou envio em grupo), gera automaticamente um arquivo leve (`.bordo.json` / `.zip` de roteiro) pronto para mandar direto no WhatsApp.

