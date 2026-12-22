# Prompt Padronizado de Coleta de Atrações por País (Teste: Bósnia e Herzegovina)

Este documento contém:
1. O **prompt pronto para copiar e colar** para levantar um dossiê completo de atrações, mirantes, museus, gastronomia e bate-voltas da **Bósnia e Herzegovina** (reutilizável para Sérvia, Hungria, Polônia, República Tcheca e futuros países);
2. O **formato JSON padronizado esperado** pelo **Bordo**, para que todos os países sigam exatamente o mesmo esquema e possam ser importados direto no app (alimentando a aba *Descobrir* e o *Autoplanejador por interesses*).

---

## 1. Prompt pronto para copiar e colar (Bósnia e Herzegovina)

```text
Atue como um curador de viagens especialista nos Bálcãs com foco em logística real de campo (distâncias, tempos de visita, mirantes panorâmicos, museus, história, gastronomia local e bate-voltas próximos).

Quero montar uma base estruturada e padronizada em JSON para importar no meu aplicativo de viagem ("Bordo") sobre a **Bósnia e Herzegovina (BA)**, pensando em uma viagem em **abril/maio** (primavera).

### O que você deve cobrir na Bósnia e Herzegovina:
1. **Cidades-base principais:** Sarajevo (foco principal) e Mostar.
2. **Atrações dentro das cidades:** monumentos históricos, museus, memoriais, mirantes/panorâmicas, mercados, bairros históricos, igrejas/mesquitas e experiências gastronômicas autênticas (café bósnio, ćevapi, burek).
3. **Roteiros próximos / Bate-voltas panorâmicos fora da cidade:** lugares imperdíveis a até ~130 km de Sarajevo ou Mostar (ex.: Blagaj Tekija, Počitelj, Cachoeiras de Kravica, Travnik, Jajce, Vila Lukomir, Monte Trebević, Parque Nacional Sutjeska, Konjic/Bunker de Tito).
4. **Quantidade desejada:** entre **30 e 45 lugares** bem selecionados (sem encher linguiça), equilibrando:
   - Clássicos imperdíveis (`world_famous`)
   - Destaques locais (`city_highlight`)
   - Joias escondidas e mirantes/panorâmicas (`hidden_gem`)

### Regras obrigatórias de qualidade:
- **Zero invenção:** inclua apenas lugares reais e abertos a visitantes. Se não tiver certeza absoluta de um preço ou horário, coloque `null` ou indique como faixa estimada em `notes`.
- **Coordenadas reais:** forneça `lat` e `lng` decimais precisos (pelo menos 4 casas decimais) do ponto exato da atração.
- **Tempo realista:** `durationMinutes` deve refletir o tempo médio real de visita (sem contar deslocamento).
- **Tags de interesse padronizadas:** use APENAS valores desta lista: `["museums", "panoramics", "monuments", "food", "nature_daytrips"]`.
- **Categorias padronizadas:** use APENAS valores desta lista: `"attraction" | "museum" | "monument" | "park" | "viewpoint" | "church" | "memorial" | "restaurant" | "cafe"`.
- **Melhor período do dia (`bestTimeOfDay`):** use `"morning" | "afternoon" | "sunset" | "evening" | "any"`.
- **Bate-voltas:** quando o lugar ficar fora da cidade-base (> 8 km), preencha `isDayTrip: true`, `baseCity` (ex.: `"Sarajevo"` ou `"Mostar"`), `distanceFromBaseKm` e `estimatedDriveMinutes`.
- **Idioma:** todos os textos (nomes, resumos e dicas práticas) em **português do Brasil**.
- **Saída:** devolva **SOMENTE um bloco JSON válido** seguindo rigorosamente o modelo abaixo (sem texto antes ou depois).

### Formato JSON obrigatório:
{
  "schemaVersion": "bordo-country-guide-v1",
  "countryCode": "BA",
  "countryName": "Bósnia e Herzegovina",
  "currency": "BAM",
  "generatedAt": "YYYY-MM-DD",
  "baseCities": [
    {
      "name": "Sarajevo",
      "lat": 43.8563,
      "lng": 18.4131,
      "recommendedDays": 3,
      "neighborhoodTips": "Resumo curto de onde se hospedar e como circular."
    }
  ],
  "places": [
    {
      "slug": "identificador-unico-sem-acentos",
      "name": "Nome em português (Nome local se ajudar no mapa)",
      "localName": "Nome oficial local",
      "city": "Cidade ou vila onde fica",
      "baseCity": "Sarajevo",
      "isDayTrip": false,
      "distanceFromBaseKm": 1.2,
      "estimatedDriveMinutes": 10,
      "category": "viewpoint",
      "interests": ["panoramics", "monuments"],
      "fameTier": "city_highlight",
      "isUnesco": false,
      "lat": 43.8619,
      "lng": 18.4372,
      "address": "Endereço curto ou referência",
      "durationMinutes": 60,
      "bestTimeOfDay": "sunset",
      "estimatedCost": "0",
      "currency": "BAM",
      "summary": "Resumo editorial de 2 a 3 frases explicando por que vale a pena visitar.",
      "practicalTips": "Dica prática: como chegar, se precisa dinheiro vivo, melhor ângulo, evitar filas.",
      "wikipediaTitle": "Titulo_do_artigo_na_Wikipedia_EN_ou_PT_para_buscar_foto_gratis",
      "needsAdvanceBooking": false
    }
  ]
}
```

---

## 2. Exemplo do resultado esperado (padrão ouro para validar a resposta)

Quando você rodar o prompt acima, a resposta esperada deve ficar exatamente nesse padrão (abaixo há 3 exemplos reais da Bósnia — 1 mirante urbano, 1 museu/memorial e 1 bate-volta panorâmico):

```json
{
  "schemaVersion": "bordo-country-guide-v1",
  "countryCode": "BA",
  "countryName": "Bósnia e Herzegovina",
  "currency": "BAM",
  "generatedAt": "2026-12-22",
  "baseCities": [
    {
      "name": "Sarajevo",
      "lat": 43.8563,
      "lng": 18.4131,
      "recommendedDays": 3,
      "neighborhoodTips": "Hospedar perto de Baščaršija ou Ferhadija permite fazer quase todo o centro histórico a pé."
    },
    {
      "name": "Mostar",
      "lat": 43.3438,
      "lng": 17.8078,
      "recommendedDays": 1,
      "neighborhoodTips": "Ficar perto da Cidade Velha facilita ver a Ponte Velha cedo pela manhã e à noite, sem multidões de excursão."
    }
  ],
  "places": [
    {
      "slug": "sarajevo-bastiao-amarelo-zuta-tabija",
      "name": "Bastião Amarelo (Žuta Tabija)",
      "localName": "Žuta Tabija",
      "city": "Sarajevo",
      "baseCity": "Sarajevo",
      "isDayTrip": false,
      "distanceFromBaseKm": 1.4,
      "estimatedDriveMinutes": 8,
      "category": "viewpoint",
      "interests": ["panoramics", "monuments"],
      "fameTier": "city_highlight",
      "isUnesco": false,
      "lat": 43.8619,
      "lng": 18.4372,
      "address": "Jekovac, Sarajevo 71000",
      "durationMinutes": 60,
      "bestTimeOfDay": "sunset",
      "estimatedCost": "0",
      "currency": "BAM",
      "summary": "Antigo forte otomano do século XVIII no alto da colina de Vratnik, oferecendo a vista panorâmica mais clássica sobre os telhados e minaretes de Sarajevo.",
      "practicalTips": "Subida de ~15 minutos a pé desde Baščaršija (ladeira íngreme; táxi barato na ida se preferir). Chegue 30 min antes do pôr do sol para pegar mesa no café ao ar livre.",
      "wikipediaTitle": "Yellow_Bastion",
      "needsAdvanceBooking": false
    },
    {
      "slug": "sarajevo-tunel-da-esperanca",
      "name": "Túnel da Esperança (Tunel Spasa)",
      "localName": "Tunel Spasa",
      "city": "Sarajevo",
      "baseCity": "Sarajevo",
      "isDayTrip": false,
      "distanceFromBaseKm": 9.5,
      "estimatedDriveMinutes": 20,
      "category": "memorial",
      "interests": ["museums"],
      "fameTier": "world_famous",
      "isUnesco": false,
      "lat": 43.8197,
      "lng": 18.3375,
      "address": "Tuneli 1, Ilidža 71210",
      "durationMinutes": 90,
      "bestTimeOfDay": "morning",
      "estimatedCost": "15",
      "currency": "BAM",
      "summary": "Museu histórico construído na casa que abrigou a entrada do túnel subterrâneo de 800 metros usado para abastecer Sarajevo durante o cerco de 1992–1995.",
      "practicalTips": "Fica próximo ao aeroporto. Dá para ir de bonde até Ilidža + táxi curto, ou direto de táxi do centro. Leve dinheiro vivo em BAM para o ingresso.",
      "wikipediaTitle": "Sarajevo_Tunnel",
      "needsAdvanceBooking": false
    },
    {
      "slug": "blagaj-tekija-mosteiro-dervixe",
      "name": "Mosteiro Dervixe de Blagaj (Blagaj Tekija)",
      "localName": "Blagaj Tekija",
      "city": "Blagaj",
      "baseCity": "Mostar",
      "isDayTrip": true,
      "distanceFromBaseKm": 12.5,
      "estimatedDriveMinutes": 20,
      "category": "viewpoint",
      "interests": ["panoramics", "monuments", "nature_daytrips"],
      "fameTier": "world_famous",
      "isUnesco": false,
      "lat": 43.2571,
      "lng": 17.9035,
      "address": "Blagaj bb, 88201 Blagaj",
      "durationMinutes": 90,
      "bestTimeOfDay": "morning",
      "estimatedCost": "10",
      "currency": "BAM",
      "summary": "Mosteiro sufi do século XVI encravado na base de um paredão de rocha de 200 metros, exatamente onde nasce o rio Buna em águas azul-turquesa saindo de uma caverna.",
      "practicalTips": "Combine no mesmo bate-volta com Počitelj e Cachoeiras de Kravica. Vá de manhã cedo para fotos limpas sem ônibus de excursão; ombros e joelhos cobertos para entrar na casa.",
      "wikipediaTitle": "Blagaj",
      "needsAdvanceBooking": false
    }
  ]
}
```

---

## 3. Como reutilizar para os próximos países

Depois que você validar o resultado da **Bósnia e Herzegovina**, basta trocar no prompt:
- `Bósnia e Herzegovina (BA)` → `Sérvia (RS)` (moeda `RSD`, bases: Belgrado, Novi Sad)
- `Bósnia e Herzegovina (BA)` → `Hungria (HU)` (moeda `HUF`, base: Budapeste + bate-voltas Szentendre, Esztergom, Visegrád, Lago Balaton)
- `Bósnia e Herzegovina (BA)` → `Polônia (PL)` (moeda `PLN`, base: Cracóvia + bate-voltas Wieliczka, Auschwitz-Birkenau, Zakopane/Montanhas Tatra)
- `Bósnia e Herzegovina (BA)` → `República Tcheca (CZ)` (moeda `CZK`, base: Praga + bate-voltas Kutná Hora, Český Krumlov, Karlovy Vary, Castelo Karlštejn)

Quando você me trouxer o JSON gerado da Bósnia, eu consigo plugar ele direto no catálogo offline do Bordo (buscando automaticamente as fotos reais da Wikimedia Commons usando o campo `wikipediaTitle` — tudo 100% gratuito e offline)!
