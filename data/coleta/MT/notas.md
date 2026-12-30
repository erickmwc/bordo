# Malta: teste de guia básico (30/12/2026)

Guia em `data/countries/MT/` (45 lugares, 4 regiões). Não foi compilado para o app nem enviado à `main`.

## Fontes

- Usadas: Visit Malta (turismo oficial), Wikipédia, Wikivoyage. Posições: também Wikidata, Overture Maps e OpenStreetMap, pelos programas de coleta.
- **Frommer's e Fodor's não foram coletados:** os dois responderam 403 (acesso recusado) já no `robots.txt`. Nada foi contornado. Há autorização, segundo o Erick: falta o site liberar o acesso ou o texto chegar por outro caminho.
- **Heritage Malta não foi coletada:** o `robots.txt` proíbe os robôs da Anthropic.
- **Visit Gozo não foi coletado:** os termos de uso proíbem acesso automático.

## O que falta

- Horário, preço, endereço, reserva e acesso: vazios (só o Hipogeu tem "reserva obrigatória"). Vinham principalmente da Heritage Malta.
- Restaurantes, fotos, joias, obras culturais, calendário mensal, história e transporte.
- Notas, tempo de visita, melhores meses e esforço são estimativa de curadoria, sem fonte.
- Posição em dúvida (uma origem só): Mnajdra, Ta' Pinu, Mar Interior de Dwejra, Salinas de Xwejni, Blue Lagoon.

## Mudança em programa

`scripts/coleta/baixar.mjs` agora se identifica à Wikimedia com o contato do repositório, como ela exige (antes vinha erro 429).
