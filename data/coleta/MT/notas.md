# Malta: teste de guia básico (30/12/2026)

Guia em `data/countries/MT/` (45 lugares, 4 regiões). Não foi compilado para o app nem enviado à `main`.

## Fontes

- Usadas: Visit Malta (turismo oficial), Wikipédia, Wikivoyage. Posições: também Wikidata, Overture Maps e OpenStreetMap, pelos programas de coleta.
- **Frommer's e Fodor's não foram coletados:** os dois responderam 403 (acesso recusado) já no `robots.txt`. Nada foi contornado. Há autorização, segundo o Erick: falta o site liberar o acesso ou o texto chegar por outro caminho.
- **Heritage Malta não foi coletada:** o `robots.txt` proíbe os robôs da Anthropic.
- **Visit Gozo não foi coletado:** os termos de uso proíbem acesso automático.

## Conferência (30/12/2026)

Feita pela mesma conversa que coletou, então não é uma segunda opinião independente.

- Horário em 12 lugares e preço em 5. Três horários ficaram vazios porque as fontes divergem (`decisoes.json`).
- As páginas do Visit Malta não têm data e podem estar antigas; por isso todo lugar ficou como `com_fonte`, nenhum como `conferido`.
- Posições: 42 de 45 confirmadas. Em dúvida: Mnajdra, Salinas de Xwejni, Blue Lagoon.
- Restaurantes: nenhum com prova suficiente nas fontes permitidas (o Wikivoyage tem só um recente e com posição, e é fonte única).

## O que falta

- Restaurantes, 3 fotos (Blue Lagoon: só vieram fotos da Islândia; Salinas de Xwejni: nenhuma mostra as salinas; MUŻA: só do museu antigo), joias, obras culturais, calendário mensal, história e transporte.
- Notas, tempo de visita, melhores meses e esforço são estimativa de curadoria, sem fonte.

## Mudança em programa

`scripts/coleta/baixar.mjs` agora se identifica à Wikimedia com o contato do repositório, como ela exige (antes vinha erro 429).
`scripts/coleta/numeros.mjs` passou a ler horário escrito como "0900hrs", com teste.

## Correção de 30/12/2026

- Blue Lagoon: sem ônibus e com reserva obrigatória (MTA). St Peter's Pool: sem transporte público; a pé ou de barco (Wikivoyage e um blog). Marsaxlokk: de manhã, com a feira de domingo (Guide Me Malta). Dingli: fim da tarde, como a dica já dizia.
