# Prompt Padronizado de Coleta Completa por País — Padrão v2 (`bordo-country-master-v2`)

Este documento define o padrão atemporal de coleta de países do **Projeto Bordo**, válido para **qualquer mês do ano** e **qualquer perfil de viajante**, alimentando o **sistema de pontuação personalizada (0 a 100 · 0 tokens · 100% offline)**.

---

## Como funcionam as imagens (sem você precisar buscar URLs manualmente)

IAs frequentemente inventam ou quebram URLs diretas de imagens (erro 404). Por isso o prompt pede dois campos leves e confiáveis:
1. `wikipediaTitle`: título exato do artigo na Wikipedia (EN ou PT), ex.: `"Lukomir"`, `"Kravica_(waterfall)"`.
2. `commonsSearchQuery`: termo curto de busca no Wikimedia Commons caso não exista artigo na Wikipedia (ex.: `"Zuta Tabija Sarajevo"`, `"Bascarsija coffee Sarajevo"`).

Quando você entregar o JSON coletado, um script automático do Bordo consulta a **API gratuita da Wikipedia e do Wikimedia Commons**, valida que cada imagem existe (`HTTP 200`) e preenche automaticamente `photoUrl`, `photoAuthor` e `photoLicense` — sem gastar nada e sem links quebrados.

---

## Como funciona o Sistema de Pontuação (0 a 100)

Para cada lugar, o Bordo cruza os dados coletados com o **perfil do viajante** e o **mês real da viagem**:
- **Interesses (até 50 pts):** média ponderada das notas `0–10` nas 11 dimensões (`historyAndCulture`, `museums`, `panoramicsAndPhoto`, `natureAndOutdoors`, `architectureAndTowns`, `foodAndCoffee`, `adventureAndSports`, `relaxAndSlow`, `nightlifeAndVibe`, `iconicMustSee`, `hiddenGem`) conforme os interesses marcados.
- **Época da viagem — mês 1 a 12 (até 25 pts):** `+25` se o mês está em `bestMonths`, `+12` se em `okMonths`, ou penalidade forte (`-40` + alerta visual) se estiver em `avoidMonths`.
- **Estilo e logística (até 15 pts):** combina `travelerFit` (`solo`, `couple`, `familyKids`, `seniors`), esforço físico (`1–5`), orçamento e se o viajante tem carro (`needsCar`).
- **Perfil Clássico vs. Joia Escondida (até 10 pts):** equilibra `iconicMustSee` vs. `hiddenGem` conforme a preferência do usuário.

---

## Prompt 1 — Visão Geral Completa do País (1 rodada)

```text
Atue como um especialista sênior em geografia, logística de viagem e cultura da **Bósnia e Herzegovina (BA)**.

Estou criando um banco de dados completo e atemporal sobre o país inteiro (para qualquer época do ano e qualquer perfil de viajante) que alimentará meu aplicativo de viagens ("Bordo").

Quero que você produza a **PARTE 1 — Dossiê Geral do País** em **português do Brasil**, cobrindo:
1. Dados práticos (moeda, paridade, dinheiro vivo vs. cartão, idiomas, tomadas, chip/roaming fora da UE, segurança, dicas de estrada e transporte público entre cidades).
2. Clima e sazonalidade **mês a mês (meses 1 a 12)** com temperatura média, chuvas/neve, lotação turística e o que é melhor fazer em cada mês.
3. Principais festivais, feriados e eventos anuais que afetam a viagem (como Festival de Cinema de Sarajevo, temporada de esqui, saltos da Ponte de Mostar, Ramadã/Bajram).
4. Mapa das **5 macro-regiões turísticas** do país, com suas cidades-base, quantos dias recomendar por estilo e melhores conexões entre elas.
5. Guia de gastronomia e experiências típicas do país (pratos, bebidas, cafés, compras típicas e custos médios em BAM e EUR).

### Regras obrigatórias:
- Zero invenção. Se algum dado variar muito, informe faixa realista.
- Devolva **SOMENTE um JSON válido** no formato exato abaixo (sem texto antes nem depois).

### Formato JSON obrigatório (Parte 1):
{
  "schemaVersion": "bordo-country-master-v2",
  "part": "overview",
  "countryCode": "BA",
  "countryName": "Bósnia e Herzegovina",
  "currency": {
    "code": "BAM",
    "symbol": "KM",
    "fixedPegToEur": 1.95583,
    "cashVsCardNotes": "Explicação prática de onde aceitam cartão e onde precisa dinheiro vivo."
  },
  "practicalInfo": {
    "languages": ["Bósnio", "Croata", "Sérvio"],
    "englishLevel": "Resumo do nível de inglês nas cidades vs. interior",
    "plugTypes": ["C", "F"],
    "voltage": "230V / 50Hz",
    "euRoamingIncluded": false,
    "esimOrSimTip": "Dica prática de internet móvel",
    "drivingSide": "right",
    "borderAndVisaNotes": "Regras para brasileiros (Schengen/fora de Schengen, passaporte)",
    "safetyNotes": "Segurança urbana, estradas de montanha e atenção a trilhas fora de rotas marcadas",
    "intercityTransport": "Como funciona trem (Sarajevo-Mostar), ônibus e aluguel de carro"
  },
  "monthlyCalendar": [
    {
      "month": 1,
      "season": "winter",
      "avgTempC": { "min": -4, "max": 3 },
      "crowdLevel": "low",
      "priceLevel": "low",
      "overallScore": 6,
      "highlights": ["Esqui em Jahorina e Bjelašnica", "Museus e cafés históricos em Sarajevo"],
      "warnings": ["Estradas de montanha com neve", "Vila Lukomir inacessível de carro"],
      "events": []
    }
  ],
  "regions": [
    {
      "id": "sarajevo-olympic-mountains",
      "name": "Sarajevo e Montanhas Olímpicas",
      "baseCities": ["Sarajevo"],
      "center": { "lat": 43.8563, "lng": 18.4131 },
      "recommendedDays": { "quick": 2, "ideal": 3, "deep": 5 },
      "bestMonths": [4, 5, 6, 9, 10, 12, 1, 2],
      "vibeSummary": "Resumo do perfil da região",
      "transportFromCapital": "Base principal"
    }
  ],
  "localFoodAndCulture": [
    {
      "name": "Ćevapi",
      "type": "dish",
      "description": "Descrição curta",
      "avgPriceBam": "10-14",
      "whereToTry": "Bairros/cidades típicas"
    }
  ]
}
```

---

## Prompt 2 — Coleta Detalhada de Lugares por Região (rodar 1 vez por região)

Regiões sugeridas para a **Bósnia e Herzegovina**:
1. `Sarajevo e Montanhas Olímpicas`
2. `Herzegovina (Mostar, Blagaj, Počitelj, Kravica, Trebinje, Stolac, Konjic)`
3. `Bósnia Central (Travnik, Jajce, Visoko, Prokoško Jezero)`
4. `Noroeste (Banja Luka, Bihać, Parque Nacional Una)`
5. `Leste e Alpes Dináricos (Sutjeska, Perućica, Višegrad, Tuzla, Srebrenica)`

```text
Atue como um curador especialista em turismo, geografia e logística real da **Bósnia e Herzegovina (BA)**.

Agora vamos fazer a **PARTE 2 — Catálogo Detalhado de Lugares** para a região:
👉 **REGIÃO ALVO:** [SUBSTITUA AQUI PELO NOME DA REGIÃO]

Liste entre **18 e 25 lugares reais** dessa região, cobrindo TODOS os perfis e épocas do ano:
- Atrações icônicas e monumentos;
- Museus e memoriais históricos;
- Mirantes, panorâmicas, estradas cênicas e pontos fotográficos;
- Natureza, cachoeiras, montanhas, lagos, trilhas e estações de esqui (quando houver);
- Vilas históricas e bate-voltas próximos fora da cidade principal;
- Gastronomia autêntica, mercados tradicionais, cafés históricos e vida noturna relevante.

### Regras obrigatórias de padronização e pontuação:
1. **Zero invenção:** apenas lugares reais, com coordenadas decimais precisas (`lat`, `lng` com pelo menos 4 casas).
2. **Notas de 0 a 10 (`scores`):** seja criterioso e honesto (NÃO dê 9 ou 10 para tudo!). Um museu excelente deve ter `museums: 10`, mas `natureAndOutdoors: 0` e `nightlifeAndVibe: 0`. Um mirante deve ter `panoramicsAndPhoto: 10`, mas `museums: 0`.
3. **Sazonalidade real (`seasonality`):** preencha os meses de `1` a `12` em `bestMonths`, `okMonths` e `avoidMonths` (a união dos 3 deve cobrir todos os 12 meses, sem repetir mês).
4. **Categorias válidas (`category`):** `"attraction" | "museum" | "monument" | "park" | "viewpoint" | "church" | "memorial" | "restaurant" | "cafe" | "experience" | "scenic_drive" | "village"`.
5. **Escopo geográfico:** informe sempre `city`, `baseCity`, `isOutsideBaseCity` (`true` se > 8 km da `baseCity`), `distanceFromBaseKm` e `estimatedTravelMinutesFromBase`.
6. **Referência para foto grátis (NÃO invente URL de imagem!):** preencha `wikipediaTitle` (título exato na Wikipedia EN ou PT, ou `null`) e `commonsSearchQuery` (termo curto em inglês/local para buscar foto real no Wikimedia Commons, ex.: `"Blagaj Tekija Bosnia"`).
7. **Idioma:** português do Brasil.
8. **Saída:** devolva **SOMENTE um JSON válido** no formato exato abaixo (sem comentários nem texto fora do JSON).

### Formato JSON obrigatório (Parte 2):
{
  "schemaVersion": "bordo-country-master-v2",
  "part": "region_places",
  "countryCode": "BA",
  "regionId": "slug-da-regiao",
  "regionName": "Nome da Região",
  "places": [
    {
      "slug": "identificador-unico-sem-acentos",
      "name": "Nome em português (Nome local se ajudar no mapa)",
      "localName": "Nome local oficial",
      "city": "Cidade/vila onde fica",
      "baseCity": "Cidade-base de hospedagem mais próxima",
      "isOutsideBaseCity": false,
      "distanceFromBaseKm": 1.2,
      "estimatedTravelMinutesFromBase": 10,
      "category": "viewpoint",
      "isUnesco": false,
      "lat": 43.8619,
      "lng": 18.4372,
      "address": "Endereço curto ou ponto de referência",
      "wikipediaTitle": "Titulo_exato_Wikipedia_ou_null",
      "commonsSearchQuery": "Termo curto para buscar foto no Wikimedia Commons",
      "scores": {
        "historyAndCulture": 7,
        "museums": 0,
        "panoramicsAndPhoto": 10,
        "natureAndOutdoors": 4,
        "architectureAndTowns": 7,
        "foodAndCoffee": 5,
        "adventureAndSports": 2,
        "relaxAndSlow": 8,
        "nightlifeAndVibe": 3,
        "iconicMustSee": 8,
        "hiddenGem": 4
      },
      "seasonality": {
        "bestMonths": [4, 5, 6, 7, 8, 9, 10],
        "okMonths": [3, 11],
        "avoidMonths": [12, 1, 2],
        "indoor": false,
        "weatherSensitivity": "high",
        "goodOnRainyDay": false,
        "seasonalNotes": {
          "spring": "Nota curta para primavera",
          "summer": "Nota curta para verão",
          "autumn": "Nota curta para outono",
          "winter": "Nota curta para inverno"
        }
      },
      "travelerFit": {
        "solo": 9,
        "couple": 10,
        "familyKids": 7,
        "seniors": 5,
        "budgetTier": "free",
        "physicalEffort": 3,
        "needsCar": false,
        "publicTransportAccess": "walking",
        "wheelchairFriendly": false
      },
      "logistics": {
        "durationMinutes": 60,
        "tripBlock": "quick",
        "bestTimeOfDay": ["sunset"],
        "crowdingLevel": "medium",
        "estimatedCost": "0",
        "currency": "BAM",
        "advanceBooking": "none",
        "openingPattern": "Aberto 24h / livre acesso",
        "pairWellWithSlugs": ["sarajevo-bascarsija", "sarajevo-teleferico-trebevic"]
      },
      "summary": "Descrição editorial clara (2 a 3 frases) do que torna este lugar especial.",
      "practicalTips": "Dicas práticas reais de campo (acesso, melhor ângulo, dinheiro vivo, filas, horários)."
    }
  ]
}
```
