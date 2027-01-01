# Argentina: notas da coleta

- 31/12/2026: Buenos Aires e arredores pronto para revisão (104 lugares), guia básico em `data/countries/AR/regions/buenos-aires.json`. Ainda não compilado para o app e nada publicado.
- Falta pesquisar (marcados `pendente` em candidatos.json): El Zanjón de Granados, Esquina Homero Manzi, Café de los Angelitos, Bar Británico, Café Margot, La Puerto Rico, Desnivel.
- `overview.json` (pratos, obras, clima, história) veio de outra IA e não passou pela conferência.
- Fora: Palais de Glace (fechado há anos) e Parque Pereyra Iraola (fora da área).
- Antes de publicar: compilar com `country:build AR`, incluir AR no app e procurar fotos.
- 31/12/2026: as outras 8 regiões entraram (227 lugares; 331 no país), em `data/countries/AR/regions/`.
- Sem posição confiável, fora do guia (14): El Leoncito, Bodega Salentein, Zuccardi, La Payunia, Difunta Correa, Parque Predelta, Punta Tombo, Punta Delgada, Punta Norte, Cabo Dos Bahías, Parque Tornquist e Río Manso (este sem fonte); Catedral de Jujuy (fechada) e Museo del Mar (fechado) foram para `recusados.json`.
- Posições das 8 regiões: algumas foram acertadas à mão (opção das bases abertas, Wikipedia ou showcaves.com) e lugares na natureza entraram em `liberados` de `data/cercas/AR.json`. O programa de posições ainda não recalculou a situação delas; rodar `posicoes` antes de publicar.
- Nas 8 regiões só há texto com fonte: horário e preço só onde a outra IA já tinha achado. Restaurantes e cafés: 16 em Buenos Aires, 2 em Mendoza e Cuyo, 1 no Norte, nenhum nas outras 6.
- 31/12/2026: publicado como está, com o sim do dono. Falta: fotos, capas das obras, restaurantes de 6 regiões e recalcular as posições.
- 01/01/2027: conferência de cobertura em Buenos Aires: 44 lugares novos escolhidos (bairros, Kavanagh, museus de La Plata e outros), 44 recusados com motivo em `recusados.json`; 0 por resolver. Posições pedidas; texto, fotos e guia ainda não feitos. Os 104 lugares do guia não mudaram.
