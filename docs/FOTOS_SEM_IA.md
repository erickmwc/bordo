# Fotos sem IA: o jeito padrão de escolher as fotos de um guia

Pedido do dono em 31/12/2026. O programa roda no GitHub, não gasta token e só usa fotos de licença livre da Wikimedia. Serve para qualquer assistente (Claude, Codex, Antigravity).

## Passo a passo

Num ramo de trabalho (nunca `main` nem `publicado`), com o país já em `data/coleta/<CC>/candidatos.json` ou `data/countries/<CC>/`:

1. **Procurar e escolher.** Grave `data/coleta/pedido-fotos.json` com `{ "paises": ["IT"] }`, faça commit e envie o ramo. Leva de 10 a 40 minutos (aba Actions, "Fotos sem IA"). Não fique consultando enquanto espera.
2. `git pull`. O resultado fica em `data/coleta/<CC>/fotos/`: `escolhas.json` (número da candidata ou `null`), `candidatas.json` e `revisar.html` (o dono pode trocar fotos ali e baixar as escolhas).
3. **Revisar (obrigatório).** Grave `{ "paises": ["IT"], "revisao": true }`, envie e puxe de novo. As folhas em `fotos/revisao/` mostram, por lugar, a foto de hoje no app e as candidatas. Olhe todas e corrija `escolhas.json`: tire o que não mostra o lugar. Lugar sem foto no app precisa estar no arquivo, com número ou `null`; quem já tem foto e não muda pode ficar de fora. Depois apague as folhas (`git rm -r data/coleta/<CC>/fotos/revisao`).
4. **Gravar.** `node scripts/coleta/fotos-programa.mjs <CC> --aplicar` passa as escolhas para `data/countries/<CC>/photos.json`. Compile o guia como de costume. **Publicar só com o sim do dono.**

## Como o programa escolhe

A foto precisa ser a imagem do artigo do lugar ou citar o nome dele. Achada só pelo nome e sem posição é recusada (costuma ser homônimo de outro país). Preto e branco e nomes de arquivo como placa, retrato ou mapa ficam de fora. A mesma foto não vai para dois lugares. Na dúvida, fica sem foto.

## O que esperar

Medido em 31/12/2026 em 256 lugares (Cabo Verde, Malta, Montenegro): das fotos postas, cerca de 80% boas, 12% fracas e 5% erradas (3% não conferidas); 29% dos lugares sem foto. Cabo Verde, com lugares pouco fotografados, é o caso mais difícil. Por isso a revisão é obrigatória.

O Openverse entra só como sugestão no `revisar.html` (sem chave ele barra logo, e o app ainda não copia foto de fora da Wikimedia).
