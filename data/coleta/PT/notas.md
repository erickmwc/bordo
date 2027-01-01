# Portugal: só o que falta em Lisboa, Sintra e Cascais (31/12/2026)

- 143 lugares novos em `guia-novos.json`, 13 obras e 9 pratos em `obras-e-pratos.json`. Nada repete `data/countries/PT/full.json`, que não foi alterado. 
- Citações conferidas pelo programa (coleta:conferir); as reprovadas foram cortadas (26 nos lugares, 1 nas obras e pratos).
- O que ficou de fora e por quê: `faltaram.json`.
- Posições: 38 lugares estão "em dúvida" (uma só base aberta); conferir antes de publicar.
- Notas, seasonality, travelerFit e logistics do guia são o padrão da categoria, copiados do guia atual de PT: não foram pesquisados. isUnesco está false em todos.
- Horário, preço e se está aberto hoje não foram coletados.
- Antes de montar: juntar `guia-novos.json` à região e usar os slugs dele (com a cidade); `slugColeta` pode sair.

## Montagem (01/01/2027, com o sim do dono)
- Somado a `data/countries/PT/full.json` e `photos.json`; `slugColeta` retirado. Tipos de comida `snack` viraram `dish` e `product` virou `shopping` (o app só tem esses filtros).
- Vila Franca de Xira (Museu do Neo-Realismo) e Castelo de Alenquer liberados em `data/cercas/PT.json`.
- Fotos e evidências das obras em `fotos/` e `obras/`. Sem códigos da Wikidata nos lugares novos.
- Compilado com `--offline`, sem o contorno do país (pacote `world-atlas` não instalado); a posição dos 143 já tinha passado pela conferência completa no GitHub.
