# Resultado do piloto: quem faz a coleta

**Decisão: a coleta fica com o Sonnet, esforço médio.**

O Haiku não inventou nada, mas ficou abaixo da meta nos outros dois itens. Pela regra da etapa 4, errar mais de 5% do que preencheu já passa a coleta para o Sonnet.

## A regra, item por item

| Exigência para o Haiku | Meta | Haiku | Passou? | Sonnet, para comparar |
|---|---|---|---|---|
| Campos inventados | 0 | 0 | Sim | 0 |
| Acerto no que preencheu | 95% | 13 de 15 (87%) | **Não** | 20 de 21 (95%) |
| Achou o que o gabarito achou | 90% | 13 de 21 (62%) | **Não** | 20 de 21 (95%) |

## Tabela de acertos

| Classificação | Haiku | Sonnet |
|---|---|---|
| Certo | 13 | 20 |
| Incompleto | 1 | 0 |
| Errado | 1 | 1 |
| Inventado | 0 | 0 |
| Vazio certo | 37 | 37 |
| Vazio errado | 7 | 1 |
| Fora da conta | 1 | 1 |
| **Total** | **60** | **60** |

O campo fora da conta é o horário das muralhas de Kotor. Os dois viram o horário na página e o anotaram nas observações, mas o programa de conferência não deixou gravar (veja "Falha no programa, já consertada").

## Erros do Haiku

| Lugar | Campo | Tipo | O que houve |
|---|---|---|---|
| Teleférico | horário | incompleto | Escreveu "9h às 18h". A página diz que na terça abre às 10h30, e o próprio trecho copiado mostra isso. Quem fosse na terça às 9h acharia fechado. Também disse, por engano, que a página não traz o horário dos outros dias. |
| Teleférico | endereço | errado | Escreveu "Station Lovćen; Station Kotor". São os nomes das estações, não onde elas ficam. |
| Teleférico | reserva | vazio errado | A página diz que o bilhete é vendido na bilheteria ou online: não precisa de reserva. |
| Catedral | acesso | vazio errado | Não viu a escadaria que leva à capela das relíquias. |
| Nossa Senhora das Rochas | acesso | vazio errado | Não viu a escada para o andar de cima da casa ao lado da igreja. |
| Museu de Perast | endereço | vazio errado | A página diz que fica no palácio Bujović, na entrada de Perast pelo lado de Risan. |
| Taraca | preço | vazio errado | Viu "15 a 30 euros por pessoa", mas deixou só na observação. A instrução não falava de restaurante. |
| Taraca | endereço | vazio errado | Viu a localização, mas deixou só na observação por não ter rua. A instrução era vaga. |
| Galion | funcionando | vazio errado | A página publica o horário de todos os dias. A instrução não dizia se isso bastava. |

## Erros do Sonnet

| Lugar | Campo | Tipo | O que houve |
|---|---|---|---|
| Muralhas | funcionando | errado | Escreveu "sim" a partir de um aviso de fevereiro de 2025 sobre o início da cobrança. O aviso não diz que está aberto hoje. O trecho existe, mas a conclusão vai além dele. |
| Museu de Perast | endereço | vazio errado | Viu o palácio Bujović, mas deixou só na observação. |

## Onde os dois discordaram e aceitei ambos

No teleférico, "fechado até a primavera de 2027" virou `temporada` no Haiku e `não` no Sonnet. A instrução não separava os dois casos, então contei os dois como certos. O gabarito usa `temporada`, porque há previsão de volta.

## Quanto confiar neste resultado

- **A amostra é pequena.** São 60 campos em 10 lugares: isso mostra diferença grande, não diferença pequena. Achar 20 contra 13 é diferença grande. No acerto, um ou dois campos já mudam a porcentagem: o Sonnet ficou no limite dos 95%.
- **O gabarito não foi feito às cegas.** Os dois arquivos vieram anexados ao pedido e foram vistos antes das páginas. O gabarito foi montado lendo as 21 páginas, mas pode ter sofrido influência.
- **Há campos discutíveis.** Aceitando o endereço do teleférico, o Haiku iria a 14 de 15 (93%), ainda abaixo da meta. Ele só passaria nesse item se o horário incompleto também contasse como certo.
- **Parte dos vazios do Haiku veio de instrução vaga.** Sem os três casos marcados acima, ele acharia 13 de 18 (72%), ainda longe de 90%.
- **O Sonnet também erra.** A conferência da etapa 6 continua necessária.

## O que mudou na etapa 5

A explicação em `docs/prompts/montenegro/etapa-05-coleta.md` agora diz:

- quando usar `sim`, `não` e `temporada`, e que aviso antigo não prova que está aberto;
- que a exceção de um dia da semana entra no horário;
- que preço médio por pessoa vale para restaurante;
- que localização descrita vale como endereço, mas nome solto não;
- que bilhete vendido na hora significa `não precisa` de reserva;
- que escada citada em texto de história também conta em `acesso`;
- o que fazer quando o programa reprova um horário certo.

## Falha no programa, já consertada

No piloto, `pnpm coleta:conferir` lia "20,00 h", mas não "20,00h", sem espaço, como está no aviso oficial das muralhas. Por isso os dois modelos deixaram esse horário vazio, e ele ficou fora da conta. O programa foi consertado depois da comparação, e o gabarito agora passa sem reprovação.

## Esforço e tamanho das conversas

Pelas telas que o dono enviou, as duas conversas estavam em esforço médio. O roteiro pedia baixo para o Haiku, então o esforço não explica o resultado pior dele.

As conversas terminaram com tamanho parecido: 202,5 mil no Haiku e 194,9 mil no Sonnet. Isso é o que estava na memória da conversa no fim, não o consumo do plano. O consumo do piloto não foi medido.
