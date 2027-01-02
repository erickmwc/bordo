# Eslováquia: guia básico, região Bratislava (01/01/2027)

- 45 lugares com fatos em `fatos/bratislava.json` e textos em `data/countries/SK/regions/bratislava.json`. Fora: Cemitério de Santo André, sem prova.
- Lido por busca na web, não pelos trechos do programa (a rede da conversa não abria os sites). O `coleta:conferir` no GitHub passou sem reprovados. Ele só vê se o trecho existe e se os números batem.
- Várias fontes são Wikipédia ou Wikivoyage; quase não há horário nem preço.
- Notas, esforço, duração e melhores meses do guia são o padrão da categoria: não foram pesquisados.
- Falta: visão geral do país, obras, pratos, fotos e montagem. Nada publicado.

## Visão geral, obras e pratos (01/01/2027)
- `data/countries/SK/overview.json`, `SK-obras.json` (8 obras), `SK-comida.json` (9 itens). Conferência em `obras/` passou (24 itens); o pedido usou o código provisório SK-OP.
- Sem prova: regras de entrada para brasileiros (a página do Itamaraty não abriu no GitHub), inglês, chip, segurança, transporte, clima mês a mês, preços e onde provar.
- Direção, autoria e ano das obras e notas de relevância não passam pelo programa. Voltagem 230 V: o programa não lê "230/400".
- Não conferidos por fonte: lado da direção (direita), dias sugeridos e melhores meses.

## Ampliação da escolha de Bratislava (01/01/2027)

- De 46 para 245 lugares. Os 46 primeiros não mudaram. `coleta:escolha` passou (0 sem decisão); `cercar` não tirou nenhum.
- 31 vieram do turismo oficial (visitbratislava.com, as 14 páginas da lista) e não estão em `descobertos.json`: sem ponto no mapa até o programa ou uma próxima etapa achar.
- Não foi conferido um por um se cada lugar novo está aberto (ex.: `mala-scena-slovenskeho-narodneho-divadla`, `bratislavsky-nakupne-stredisko`). Conferir na leitura.
- `botanicka-zahrada` (um dos 46) está com o ponto em dúvida. `botanicka-zahrada-2` aponta 48.1481, 17.072 (Karlova Ves): conferir se é o certo.
- Artigos usados só para lembrar nomes: nomadepicureans.com, gobratislava.com, tourismattractions.net.
- `ondrejsky-cintorin` segue em `candidatos.json`; a linha dele em `faltaram.json` é só o registro de que falta prova.
- Marianka e Stupava ficam fora da cidade e não estão na lista de cidades de nenhuma região.

## Textos dos lugares novos (01/01/2027)

- `fatos/bratislava.json`: 148 lugares (45 antigos sem mudança). 126 entraram no guia; 22 têm texto mas não têm ponto no mapa, e ficaram fora dele.
- 95 lugares seguem sem texto: quase todos só têm página na Wikipédia em eslovaco ou site próprio que não abriu nesta conversa. O programa no GitHub abre essas páginas; rodando `coleta:baixar` e `coleta:trechos` no computador dá para escrevê-los.
- Saíram de `candidatos.json`: `oldtimer-gallery` (fica em Ivanka pri Dunaji) e `casinhas-na-arvore` (é hospedagem).
- Posições após o programa: 7 reprovadas (5 por estarem fora da cerca da cidade, mesmo sendo bairros da capital; 2 com o mesmo ponto) e 71 em dúvida.
- Lido por busca na web, não pelos trechos do programa. Várias fontes são Wikipédia.
- Conferência dos textos novos: 1ª rodada com 69 reprovados (campos e editorial), corrigidos; 2ª rodada passou sem reprovados (148 lugares). No guia ficaram 126.
- Endereços com número em barra (ex.: 6667/12) foram gravados sem o número da casa: o conferidor não lê esse formato.

## Lugares que faltavam em Bratislava (01/01/2027)

- Dos 95 sem texto: 54 ganharam fatos; 49 entraram no guia (agora 175). Fora dele: 4 galerias e teatros sem ponto no mapa e o DinoPark (fechou em 2021).
- 41 seguem sem texto: a maioria não tem página baixada ou parágrafo útil nos trechos; em poucos o trecho era só referência ou frase sem conteúdo. Não foram lidas páginas inteiras.
- Lido pelos trechos do programa. Várias fontes são só a Wikipédia em eslovaco. Notas, esforço, duração e melhores meses são o padrão da categoria.
- `outrosNomes` em eslovaco acrescentados em lugares sem ponto, das páginas `/sk/` do visitbratislava.com. Nos outros, o `localName` já é o nome da página.
- `coleta:conferir` passou (202 lugares, 0 reprovados).

## Posições revisadas (01/01/2027)

- Reprovados: 7 → 0. Cinco eram de bairros da ponta de Bratislava (Čunovo, Devín, tríplice fronteira), postos em `liberados` na cerca. Aspremont e o monumento a Petőfi tinham o mesmo ponto: o palácio passou a usar o do OpenStreetMap.
- `devinske-jazero`: ponto trocado pelo do OpenStreetMap (a Wikipédia concorda); o antigo ficava a 3 km.
- Lugares em dúvida ou sem ponto: usado o ponto do link de mapa da página do lugar no visitbratislava.com (`posicaoFonte`). Vários ficaram só com essa fonte.
- Mudaram mais de 500 m, conferir no mapa: `museum-of-trade` (7,4 km), `bratislavsky-lesny-park` (1,9 km), `bade-erlebnispark-divoka-voda` (1,3 km), `zoologicka-zahrada-bratislava` (535 m).
- Posições: 188 de 243 confirmadas ou prováveis (77,3%). Guia com 200 lugares. `jardim-magico-rudavsky` ganhou ponto, mas não tem texto que sirva de resumo.

## Outras 5 regiões e fotos (02/01/2027)

- Guia: 379 lugares (Bratislava 196, Oeste 56, Centro 32, Norte 34, Tatras e Spiš 27, Leste 34). Fotos: 329, revisadas nas 38 folhas.
- Perto de 120 lugares escolhidos seguem sem texto (a página não abria na conversa). Rodando `coleta:baixar` e `coleta:trechos` no computador dá para escrevê-los.
- Regras novas do `AGENTS.md` aplicadas. Mercado Central repetido com a feira da rua Miletičova: tirado.
- Sem foto livre que mostre o lugar: 50.

## Publicação (02/01/2027, com o sim do dono)

- Faltam: clima mês a mês, regras de entrada para brasileiros e perto de 120 lugares sem texto.
- As 5 regiões fora de Bratislava entraram na visão geral na hora de publicar. Dias sugeridos, melhores meses e a frase de cada região não foram pesquisados.
- Muitos nomes fora de Bratislava estão em eslovaco.
