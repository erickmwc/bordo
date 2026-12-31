# Portugal: só o que falta em Lisboa, Sintra e Cascais (31/12/2026)

- 143 lugares novos em `guia-novos.json`, 13 obras e 9 pratos em `obras-e-pratos.json`. Nada repete `data/countries/PT/full.json`, que não foi alterado. Nada montado no app nem publicado.
- Citações conferidas pelo programa (coleta:conferir); as reprovadas foram cortadas (26 nos lugares, 1 nas obras e pratos).
- O que ficou de fora e por quê: `faltaram.json`.
- Posições: 38 lugares estão "em dúvida" (uma só base aberta); conferir antes de publicar.
- Notas, seasonality, travelerFit e logistics do guia são o padrão da categoria, copiados do guia atual de PT: não foram pesquisados. isUnesco está false em todos.
- Horário, preço e se está aberto hoje não foram coletados.
- Antes de montar: juntar `guia-novos.json` à região e usar os slugs dele (com a cidade); `slugColeta` pode sair.
