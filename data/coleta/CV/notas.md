# Cabo Verde: notas da coleta (28/12/2026)

- Origem: pesquisa do Claude Duet (175 lugares), conferida aqui; mais 65 nomes mapeados sem pesquisa.
- `candidatos.json`: lugar com `pendente: true` ainda não tem prova suficiente ou não foi pesquisado.
- O turismo oficial (visit-caboverde.com) não respondeu durante a conferência. As frases que vinham só dele foram retiradas. Vale tentar de novo na etapa 3.
- Sites que recusam o programa (vagamundos.pt, caboverde-info.com por robots.txt) não valem como fonte.
- Segunda fonte, quando faltava, foi buscada à parte; a frase está em `editorial` no arquivo de fatos.
- A maior parte das posições vem de uma base aberta só (`posicaoFonte`); a etapa 3 precisa olhar as que têm `posicaoConfirmada: false`.
- O teste de cobertura com artigos conhecidos não foi refeito aqui.

## Conferência (28/12/2026)

- Os 173 lugares pesquisados foram conferidos; 4 saíram (marcados com `foraDoGuia` em `candidatos.json`). Os 67 com `pendente: true` seguem sem pesquisa e não passaram por aqui.
- Ordem que vale na etapa 4: `decisoes.json`, depois `conferencia/`, depois `fatos/`. Os textos corrigidos estão em `editorial` dentro da conferência.
- As páginas de museu do instituto do patrimônio (ipc.cv) têm horário e preço no quadro "Informações Úteis". As observações da coleta que dizem o contrário estão erradas.
- Preços em escudos cabo-verdianos têm `moeda: "CVE"`. Só o Museu dos Náufragos publica em euros.
- 19 posições foram trocadas ou reforçadas pelo OpenStreetMap, já em `candidatos.json`; outras 43 foram confirmadas por ele.
- `joias.json`: a olaria de Fonte Lima foi aprovada, mas está sem posição (`posicaoPendente`). Sem ela, não entra no guia.
- O turismo oficial (visit-caboverde.com) e a Inforpress continuaram sem responder.
