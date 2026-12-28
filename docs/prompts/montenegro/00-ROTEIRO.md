# Montenegro: roteiro do teste, da coleta ao blog

Este é um teste pequeno para descobrir duas coisas: se o Haiku serve para a primeira coleta e se o método novo dá um guia confiável. São até **44 lugares**, **6 joias** e **3 artigos**.

## Como usar

1. Abra uma **conversa nova** no Bordo para cada pedido abaixo.
2. Escolha o modelo e o esforço indicados. Se o app não oferecer esforço para o Haiku, deixe como está.
3. Cole o pedido. As instruções completas ficam no arquivo que ele cita.
4. Faça a sua parte e siga para o próximo. **Não rode duas conversas ao mesmo tempo:** elas salvam no mesmo lugar.

São 18 conversas no total. Você pode parar depois da etapa 4: ela já responde se o Haiku serve.

## Resumo

| Etapa | Modelo | Esforço | Conversas |
|---|---|---|---|
| 1. Ferramentas | Opus | Alto | 1 |
| 2. Lista de lugares | Opus | Alto | 1 |
| 3. Piloto | Haiku e Sonnet | Baixo no Haiku; médio no Sonnet | 2 |
| 4. Comparação | Opus | Médio | 1 |
| 5. Coleta | O vencedor | Baixo no Haiku; médio no Sonnet | 4 |
| 6. Conferência | Sonnet | Médio | 2 |
| 7. Dúvidas e joias | Opus | Alto | 1 |
| 8. Textos do guia | Sonnet | Médio | 2 |
| 9. Fotos e montagem | Sonnet | Médio | 1 |
| 10. Blog | Opus | Alto | 3 |

## Pedidos para colar

### 1. Ferramentas

**Opus, esforço alto.** Cria os programas que baixam as páginas e barram dado sem prova.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-01-ferramentas.md inteiro e faça o que está lá. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Veja se a resposta diz que os testes passaram.

### 2. Lista de lugares

**Opus, esforço alto.** Escolhe até 44 lugares, acha posição e site oficial, e escreve uma ficha por região.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-02-lista.md inteiro e faça o que está lá. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Aprove o cartão que libera os sites. Leia a lista e diga o que tirar ou incluir.

### 3. Piloto

**Haiku e Sonnet, esforço baixo no Haiku; médio no Sonnet.** Os dois copiam os fatos dos mesmos 10 lugares, sem ver a resposta um do outro.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-03-piloto.md inteiro e faça o que está lá. Você é o haiku. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-03-piloto.md inteiro e faça o que está lá. Você é o sonnet. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Anote o consumo mostrado no app antes e depois de cada conversa.

### 4. Comparação

**Opus, esforço médio.** Faz um gabarito, conta os erros e decide quem coleta o resto.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-04-comparar.md inteiro e faça o que está lá. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Leia a decisão. Ela define o modelo da etapa 5.

### 5. Coleta

**O vencedor, esforço baixo no Haiku; médio no Sonnet.** Copia os fatos dos outros lugares, uma região por conversa.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-05-coleta.md inteiro e faça o que está lá. A região é baia-de-kotor. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-05-coleta.md inteiro e faça o que está lá. A região é budva-litoral. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-05-coleta.md inteiro e faça o que está lá. A região é cetinje-lovcen-skadar. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-05-coleta.md inteiro e faça o que está lá. A região é durmitor-tara. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Veja se a resposta diz que o programa não reprovou nada.

### 6. Conferência

**Sonnet, esforço médio.** Outra conversa confere o sentido, busca uma segunda fonte e dá o selo.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-06-conferencia.md inteiro e faça o que está lá. A região é baia-de-kotor. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-06-conferencia.md inteiro e faça o que está lá. As regiões são budva-litoral, cetinje-lovcen-skadar e durmitor-tara. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Se mais de 1 em cada 10 campos estava errado, refaça a coleta daquela região.

### 7. Dúvidas e joias

**Opus, esforço alto.** Decide onde as fontes discordam e procura até 6 joias escondidas.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-07-duvidas-e-joias.md inteiro e faça o que está lá. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Diga se concorda com as joias.

### 8. Textos do guia

**Sonnet, esforço médio.** Escreve as fichas dos lugares e, em outra conversa, a visão geral com comida, história e obras.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-08-textos.md inteiro e faça o que está lá. A parte é lugares. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-08-textos.md inteiro e faça o que está lá. A parte é visao-geral. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Leia 5 textos. Soam úteis ou genéricos?

### 9. Fotos e montagem

**Sonnet, esforço médio.** Escolhe as fotos olhando uma a uma, põe Montenegro no app e testa.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-09-montagem.md inteiro e faça o que está lá. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Olhe a folha de fotos e confira os 10 lugares sorteados. Só então autorize publicar.

### 10. Blog

**Opus, esforço alto.** Escreve três artigos só com o que foi conferido.

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-10-blog.md inteiro e faça o que está lá. O artigo é kotor. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-10-blog.md inteiro e faça o que está lá. O artigo é pais. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

```text
Na ramificação claude/zealous-clarke-k07fe6 do repositório bordo, leia docs/prompts/montenegro/etapa-10-blog.md inteiro e faça o que está lá. O artigo é joias. Autorizo salvar e enviar o trabalho nessa mesma ramificação. Não publique nada na main.
```

**Sua parte:** Leia como viajante e acrescente os seus relatos.

## Como saber se o teste deu certo

| Medida | Meta |
|---|---|
| Dados inventados no guia final | 0 |
| Fotos erradas ou repetidas | 0 |
| Lugares com selo `conferido` ou `com_fonte` | 9 em cada 10 |
| Seus 10 lugares sorteados, conferidos à mão | Pelo menos 9 certos, nenhum fechado |
| Roteiro de 3 dias em Kotor | Nenhuma visita com o lugar fechado |

As metas são um critério inicial, para ajustar depois do resultado. Se alguma falhar, o problema está numa etapa específica: corrija ali antes de usar o método em outro país.

## O que já se sabe

Testes feitos em 28 de dezembro de 2026:

- **A rede bloqueia os sites de Montenegro** neste ambiente. A etapa 2 pede a liberação com um cartão para você aprovar. Sem isso, a coleta não funciona.
- **A base aberta cobre bem o país:** 28.531 registros na área, 9.094 com site. Mas traz posição errada e site duplicado, por isso o programa mostra todas as opções.
- **Os sites de viagem discordam:** o ingresso das muralhas de Kotor aparece de € 8 a € 15 para 2026. O lugar está no piloto por isso.
- **Muitos restaurantes devem ficar sem horário**, por não terem site. O certo é escrever "Confirmar antes de ir".

## O que este teste não inclui

- A tela de blog no app: os artigos ficam guardados, prontos para ela.
- O selo visível no app.
- A correção das fotos erradas dos outros países.
