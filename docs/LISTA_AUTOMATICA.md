# Lista automática (sem IA paga)

Segunda camada de um guia: depois dos lugares curados, uma lista grande montada por programa.

1. `data/coleta/pedido-lista.json` = `{ "pais": "AR" }` num ramo de trabalho e push. O GitHub roda
   `lista-automatica.yml`: monta a lista (`lista-automatica.mjs`, precisa de `descobertos.json`) e
   traduz para português (`traduzir.py`, modelo livre M2M100, cerca de 30 min para a Argentina).
2. `node scripts/coleta/juntar-automatica.mjs AR` grava `data/countries/AR/automatic.json` sem o que a
   curadoria já tem.
3. `pnpm country:build AR --offline` (ou `node scripts/enrich-country-master.mjs AR --offline`).

Regras: entra quem tem artigo na Wikipédia, posição e sinal de interesse (2+ bases ou 3+ idiomas);
lago, morro, bairro, praça e córrego só com guia, patrimônio ou 3+ idiomas. Citado no Wikivoyage
aparece primeiro. Sem nota, horário, preço nem roteiro automático. O texto é trecho da Wikipédia
(CC BY-SA 4.0), com o endereço do artigo, mostrado no app.

Limites medidos na Argentina (31/12/2026): sobra ruído (bairros, prédios, um terminal de ônibus);
lugar que fechou pode passar, e alguns que existem saem por o artigo falar no passado; a posição é a
do banco, sem conferência; a tradução do espanhol é boa, a do inglês erra mais (inclusive números).
