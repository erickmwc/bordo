# Conferência de posições: etapa 1b (29/12/2026)

O que mudou no programa que confere posições, o que isso rendeu e quanto risco trouxe. Os ensaios rodaram em pasta separada. Nenhum guia, nem o app, nem `data/coleta/CV` mudou, e Malta não foi começada.

## Resultado, antes e depois

| Lista                          | Lugares | Confirmadas   | Prováveis  | Em dúvida     | Reprovadas | Confirmadas + prováveis |
| ------------------------------ | ------- | ------------- | ---------- | ------------- | ---------- | ----------------------- |
| Cabo Verde, publicados         | 169     | 49 → **83**   | 0 → **6**  | 89 → **49**   | 31 → 31    | 28,9% → **52,6%**       |
| Cabo Verde, lista nova (bruta) | 748     | 80 → **285**  | 0 → **15** | 622 → **402** | 46 → 46    | a trava não vale aqui   |
| Eslovênia                      | 805     | 235 → **359** | 0 → **18** | 542 → **400** | 28 → 28    | 29,1% → **46,8%**       |
| Montenegro                     | 43      | 11 → **19**   | 0 → **1**  | 32 → **23**   | 0 → 0      | 25,5% → **46,5%**       |

Porcentagens sem arredondar para cima. Os números que motivaram o pedido conferem: 80 em 748, 49 em 169 e, dos 89 em dúvida, 26 com outra origem por perto, 36 só com a própria fonte e 27 sem apoio.

## Os três ajustes

**1. OpenStreetMap.** Lido das cópias que a Overture publica: `base` e `buildings`, mais `divisions` (vilas e bairros). São 7.187 registros com nome em Cabo Verde e 184.284 na área da Eslovênia. A Geofabrik está bloqueada pela rede deste ambiente.

- **Cobertura:** 80 dos 169 publicados têm um registro do OpenStreetMap de mesmo nome por perto. Dos 53 cuja posição foi copiada à mão do OpenStreetMap (ou seja, existem lá), só 13 aparecem (24%); na Eslovênia, 27 de 77 (35%). Faltam os pontos soltos, como restaurantes, estátuas e museus sem contorno próprio, e as ruas.
- A Geofabrik traria esses pontos, mas não ajudaria os lugares cuja posição já veio do OpenStreetMap: seria a mesma origem.
- Posição copiada de openstreetmap.org (ou de mapas feitos com ele) e registro do OpenStreetMap contam como uma origem só. O Commons conta junto com a Wikipédia e a Wikidata.
- O tipo que ele informa serve de prova contra: o pico "Babji zob" não confirma a gruta de nome parecido. Rios, paradas de ônibus, escolas e hotéis não confirmam lugar.

**2. Nomes.** Acento, idioma do tipo e abreviação não contam ("Farol de D. Maria Pia" e "Farol Dona Maria Pia" são o mesmo nome). Quando um dos lados escreve a mais só o tipo certo, a cidade, a ilha ou o país ("Igreja de Nossa Senhora do Rosário" e "Nossa Senhora do Rosario"), o registro apoia, mas não confirma: dá no máximo `provavel`. Comércio que só leva o nome é recusado, pela palavra ou pela categoria.

**3. Nível `provavel`.** Vale com pelo menos uma origem diferente da fonte da posição, dentro do limite, sem motivo de reprovação e sem outra origem de nome igual apontando para longe.

- **Sem fonte anotada:** a origem que tem exatamente o mesmo ponto é tratada como a fonte. Se nenhuma tem, um apoio sozinho pode ser a própria fonte e a posição fica `em_duvida`; com dois apoios de origens diferentes, vira `provavel`, porque pelo menos um deles não é a fonte.
- `posicaoConfirmada` continua verdadeira só para `confirmada`.

## Afrouxou demais?

O Git guarda as 94 posições que a conferência da Eslovênia corrigiu. Passei a regra nova nas antigas:

| Quanto estava errada | Posições | Aprovadas antes | Aprovadas agora                    |
| -------------------- | -------- | --------------- | ---------------------------------- |
| até 300 m            | 18       | 1               | 3                                  |
| 300 m a 1 km         | 30       | 2               | 3                                  |
| mais de 1 km         | 46       | 2               | 4                                  |
| **Total**            | **94**   | **5**           | **10** (9 confirmadas, 1 provável) |

As sete com mais de 300 m:

| Lugar               | Erro   | Já passava antes? | Por que passa                                                           |
| ------------------- | ------ | ----------------- | ----------------------------------------------------------------------- |
| Restaurante Mangart | 8,3 km | não               | duas bases marcam o Hotel Mangart, que está nos "outros nomes" do lugar |
| Lago Kreda          | 6,0 km | sim               | Overture e Wikipédia erram juntas                                       |
| Narcisos de Golica  | 2,8 km | sim               | as bases marcam o monte Golica, também nos "outros nomes"               |
| Vale Matkov kot     | 1,3 km | não               | duas bases marcam o vale, em outro ponto dele                           |
| Lago Črnava         | 451 m  | não               | o lago está dentro do limite de lugar grande (1 km); provável           |
| Parque de Sabotin   | 402 m  | sim               | as bases marcam o cume do monte                                         |
| Cachoeira Kozjak    | 346 m  | sim               | duas bases erram juntas                                                 |

A primeira versão aprovava 13. A lição para as próximas listas: **em `outrosNomes` só entra outro nome do mesmo lugar**, nunca o do vizinho famoso.

Isto mede só os erros já descobertos. Pode haver outros que ninguém achou.

A regra também ficou mais dura em alguns pontos: 2 lugares publicados de Cabo Verde e 11 da Eslovênia deixaram de ser `confirmada`, por comércio de mesmo nome, apelido distante ou nome igual longe.

### Vinte prováveis de Cabo Verde, uma a uma

Sorteadas entre as 21 que existem (6 dos publicados e 15 da lista nova); duas aparecem nas duas listas. Conferi nome, tipo e distância de cada registro, não a foto de satélite.

| Lugar                        | Lista      | Registro que apoia                                | Distância | Conferência                |
| ---------------------------- | ---------- | ------------------------------------------------- | --------- | -------------------------- |
| Igreja de N. S. do Rosário   | publicados | OpenStreetMap "Nossa Senhora do Rosário"          | 8 m       | certo                      |
| Igreja de N. S. do Rosário   | nova       | OpenStreetMap "Nossa Senhora do Rosário"          | 5 m       | certo                      |
| Igreja de N. S. da Conceição | publicados | OpenStreetMap "Nossa Senhora da Conceição"        | 8 m       | certo                      |
| Capela de N. S. de Fátima    | nova       | OpenStreetMap "Nossa Senhora de Fátima"           | 4 m       | certo                      |
| Pró-catedral N. S. da Luz    | nova       | Wikidata "Pro-Cathedral of Our Lady of the Light" | 13 m      | certo                      |
| Convento de São Francisco    | nova       | OpenStreetMap "Convento São Francisco"            | 70 m      | certo                      |
| Palácio Presidencial         | nova       | Wikivoyage "Presidential Palace"                  | 4 m       | certo                      |
| Fort D'El-Rei                | nova       | OpenStreetMap "Fortim d'El-Rei"                   | 40 m      | certo; lá está como bairro |
| Praia de São Francisco       | publicados | Overture "São Francisco, Praia, Cabo Verde"       | 8 m       | certo, marcada como praia  |
| Praia de Quebra Canela       | nova       | OpenStreetMap "Quebra Canela"                     | 74 m      | certo, praia               |
| Flamengos                    | nova       | OpenStreetMap "Flamengos Beach"                   | 101 m     | certo, praia               |
| Baía do Porto Grande         | nova       | OpenStreetMap "Porto Grande"                      | 579 m     | certo, baía larga          |
| Monte Santo António          | nova       | OpenStreetMap "Santo Antonio"                     | 37 m      | certo, pico                |
| Pombas                       | publicados | OpenStreetMap "Vila das Pombas"                   | 94 m      | certo                      |
| Vila das Pombas              | nova       | OpenStreetMap "Cidade das Pombas"                 | 349 m     | certo, vila comprida       |
| Nice Kriola                  | publicados | Overture "Restaurante Nice Kriola"                | 5 m       | certo                      |
| Churrasqueira Dragoeiro      | publicados | Overture "Restaurante Churrasqueira Dragoeiro"    | 23 m      | certo                      |
| Restaurante Panorama         | nova       | Overture "Restaurant Panorama"                    | 34 m      | certo                      |
| Té Manché                    | nova       | Overture "Restaurante Té Manché"                  | 11 m      | certo                      |
| Pipi's Bar                   | nova       | Overture "Pipi's Restaurante Bar"                 | 7 m       | certo                      |

## Cabo Verde: o que ainda precisa de conferência

São 80 dos 169 publicados: 49 em dúvida e 31 reprovadas. Reprovada não quer dizer lugar errado: 21 delas só dividem o mesmo ponto com outro lugar da lista (quase sempre uma festa marcada no centro) e 10 têm a posição arredondada.

**Essenciais (23 de 37), nesta ordem:**

1. **Outra base aponta para longe:** Praia de Santa Mónica (7,7 km), Salinas de Pedra de Lume (6,2 km), Trilha da Cova ao Paúl (4,3 km), Parque Natural da Serra Malagueta (1,2 km), Praia e baía do Tarrafal (a outra é a de São Nicolau, a 157 km: provável engano da base).
2. **Posição arredondada:** Deserto de Viana, Estrada da Corda, Trilha Cruzinha – Ponta do Sol.
3. **Ninguém além da fonte apoia:** Rua Banana, Antigo Campo de Concentração do Tarrafal, Vale do Paúl, Núcleo Museológico Cesária Évora, Torre de Belém e Museu do Mar, Carbeirinho, Salinas do Porto Inglês.
4. **Mesmo ponto de outro lugar:** centros de Mindelo, Ribeira Brava, São Filipe, Nova Sintra e Porto Inglês, CNAD, Praia de Santa Maria, Chã das Caldeiras.

**Depois, os recomendados com sinal de erro:** Berçário de tartarugas (2,5 km), Praia da Varandinha (1,1 km), Mirante de Cachaço, Baía dos Tubarões, Nossa Senhora do Monte e alambique de grogue no Paúl (arredondados).

## A trava de 70%

`pnpm coleta:posicoes <CC>` termina com a porcentagem de confirmadas mais prováveis, só dos escolhidos em `candidatos.json` (sem `foraDoGuia` nem `pendente`). O limite segue 70%. **Nenhum dos três países passa hoje.**

**Malta, estimativa:** só com os programas, não deve passar; o esperado é perto de 45% a 60%, o que deram os três países. Malta é pequena e bem mapeada, o que ajuda, mas não medi nada dela. Pelos três países juntos, as vilas passam de 70% e as igrejas ficam em 69,8%; restaurantes, experiências e museus derrubam a conta (na Eslovênia, 23 de 105 restaurantes).

### O que muda no texto da etapa 2

- A trava é medida em `candidatos.json`, depois da escolha, e nunca em `descobertos.json`.
- Todo lugar escolhido leva `posicaoFonte`.
- Festa ganha o ponto do próprio local, não o do centro da cidade. Tirar as 9 festas de Cabo Verde da conta já levaria de 52,6% para 58,1%.
- `outrosNomes` só com nomes do mesmo lugar.
- Ordem: rodar os programas, corrigir as `reprovada`, buscar segunda fonte para as `em_duvida` (essenciais primeiro) e medir de novo. Só então a trava decide. Se ainda ficar abaixo de 70%, parar e avisar.

## Licença do OpenStreetMap (ODbL)

- **Crédito:** "© colaboradores do OpenStreetMap", com link para openstreetmap.org/copyright. O app já credita no mapa; vale pôr também onde se citam as fontes dos guias, porque 53 posições publicadas de Cabo Verde foram copiadas de lá.
- **Cuidado:** quem publica uma base feita com parte importante dos dados dele precisa oferecê-la na mesma licença. Por isso o programa usa o OpenStreetMap para conferir, grava o ponto da outra origem sempre que ela for exata, anota o endereço em `posicaoFonte` quando o ponto é dele e escreve o crédito no arquivo. O recorte baixado fica no `cache/`, fora do Git.
- Não é parecer jurídico.
