# Plano — Site oficial no mini servidor, código no GitHub, tudo copiado no OneDrive

> **Situação (27/12/2026):** etapas 0 a 3 prontas. O site oficial está no ar em `https://bordo.painel.central.nom.br`, pelo túnel que já existia. Falta levar as viagens para lá (etapa 4).
> Substitui a Parte 2 do [SETUP.md](./SETUP.md), escrita antes dos guias e dos mapas prontos.

## 1. Resumo

- **Mini servidor (container próprio):** hospeda o **site oficial**, as fotos, os guias e os mapas offline. Depois, se você quiser, também a sincronização das viagens.
- **GitHub:** cópia do código e o caminho das mudanças. É por ele que o Claude edita pela nuvem, com seu PC desligado, e é de lá que o servidor recebe as versões já testadas.
- **OneDrive:** recebe todo dia uma cópia criptografada de **tudo**, inclusive o código com o histórico. Só os mapas ficam de fora, porque são refeitos.
- **O endereço do app muda.** As viagens ficam guardadas no navegador, presas ao endereço. No novo, o app abre vazio até você restaurar nele uma cópia de segurança feita no antigo (Configurações).
- **O site do GitHub continua no ar como reserva.** As viagens de um não aparecem no outro: use só o oficial no dia a dia.
- **O servidor busca as novidades sozinho.** Ninguém entra nele de fora: nem o GitHub, nem o Claude.

O PC pode ficar desligado. O **mini servidor precisa ficar ligado**; se cair, o app continua abrindo nos aparelhos que já o usaram (seção 5).

## 2. O que existia antes

| Conteúdo | Tamanho | Onde está | Problema |
|---|---|---|---|
| Código | ~5 MB | GitHub | Nenhum |
| Textos-fonte dos guias (`data/countries`) | 18 MB | GitHub | Nenhum |
| Guias prontos (`recommendations/*.json`) | 20 MB | GitHub e site | Cópia gerada, regravada inteira a cada mudança |
| Mapas offline (275 cidades + mapa-múndi) | 817 MB | Só no site publicado | **Perto do limite** |
| Fotos e capas (3.763 imagens) | ~1 GB (estimativa) | **Em nenhum lugar nosso** | O app só guarda o endereço na Wikimedia ou no Open Library |
| Viagens, documentos e gastos | varia | Só em cada aparelho | Cópia de segurança manual |

A estimativa das fotos vem de só 4 imagens medidas (média de 274 KB): a Wikimedia limitou as demais consultas.

**Quatro achados que definem o plano:**

1. **Os mapas estão no limite.** O GitHub Pages aceita até 1 GB por site, e nosso script para em 800 MB de cidades. Já usamos 736 MB (771 milhões de bytes). As 6 regiões que faltam da Espanha devem estourar isso, e cidades começariam a ficar de fora.
2. **2.740 endereços de foto só existiam nos guias prontos** (HU, CZ, BA, PL e RS). Apagar esses arquivos do GitHub perderia as fotos escolhidas. *Resolvido na etapa 0.*
3. **As fotos somem se a Wikimedia apagar ou limitar o acesso**, e o app não as guarda para o modo avião.
4. **103 capas vêm da área local das Wikipédias**, onde ficam pôsteres com direitos reservados. Não devemos republicá-las: continuam vindo do endereço atual, assim como as 31 do Open Library.

## 3. Como vai ficar

```text
 Claude na nuvem ──► GitHub (código) ──► testes ──► versão liberada ──► site reserva
                                                          │
                                                          │ o servidor busca sozinho
                                                          ▼
        ┌──────────── container "bordo" no mini servidor ────────────┐
        │  atualizador ─► /srv/bordo ─► Caddy ─► túnel ─► internet ──┼──► você, no
        │                     │                                      │    site oficial
        │                  backup                                    │
        └─────────────────────┼──────────────────────────────────────┘
                              ▼
                   OneDrive (criptografado)
```

### O que fica em cada lugar

| Item | Servidor | GitHub | OneDrive |
|---|---|---|---|
| Site oficial | ✅ entrega | compila e testa | ✅ |
| Código e textos-fonte dos guias | cópia em uso, com histórico | ✅ onde se edita | ✅ com histórico |
| Guias prontos | ✅ entrega | cópia | ✅ |
| Fotos | ✅ | só o endereço, o autor e a licença | ✅ |
| Mapas offline | ✅ gera e entrega | só na reserva | não (são refeitos todo mês) |
| Viagens sincronizadas (etapa 5, opcional) | ✅ | nunca | ✅ |
| Viagens surpresa (destino, pistas, caixinha e fotos) | ✅ | nunca | ✅ |
| Senhas e chaves | ✅ | **nunca** (repositório público) | ✅ |

**Por que o código não sai do GitHub:** sem ele, o Claude só conseguiria editar com uma porta de escrita aberta na sua casa, e ninguém testaria as mudanças antes de irem ao ar. Mas o site não depende dele para funcionar: com o GitHub fora do ar, só as atualizações param.

## 4. O container

Um **LXC novo no Proxmox**, separado dos outros, com Docker Compose dentro.

- Debian 12, **sem privilégios**, com *Nesting* e *keyctl* ligados, 2 vCPUs, 2 GB de RAM e 20 GB de disco. A conta: ~1 GB de fotos, ~1,5 GB de mapas em dobro durante a troca, e folga para crescer.
- Se o mini servidor não usa Proxmox, os mesmos arquivos rodam em qualquer máquina com Docker.

| Peça | Função |
|---|---|
| **Caddy** | Entrega os arquivos, somente leitura |
| **Publicador** | Publica o site e os guias, baixa fotos novas e refaz os mapas todo mês |
| **Cloudflared** | Liga o servidor à internet com HTTPS, sem abrir portas no roteador. Desligado aqui: usamos o túnel que já roda em outro container |
| **Backup** | Manda a cópia diária ao OneDrive (`restic` + `rclone`) |
| **PocketBase** | Só na etapa 5: login e sincronização das viagens |

### Pastas
```text
/srv/bordo/publico/site/    o site oficial
/srv/bordo/publico/guias/   índice e guias prontos
/srv/bordo/publico/fotos/   uma imagem por arquivo
/srv/bordo/publico/mapas/   index.json e .pmtiles
/srv/bordo/publico/status.json   versão, contagens e data do último backup
/srv/bordo/estado/          anotações internas
/srv/bordo/privado/         viagens sincronizadas (etapa 5)
/srv/bordo/segredos/        chaves do túnel, do OneDrive e do backup
```
Só `publico/` é visível pela internet.

### Como uma edição chega ao servidor
1. O Claude edita e envia para a `main`.
2. O GitHub roda os testes. **Só se passarem**, guarda o site compilado (o mesmo que passou nos testes de navegador) e avança a ramificação `publicado`.
3. A cada 10 minutos o servidor confere a `publicado` e, se mudou, atualiza a si mesmo.
4. Tudo é montado numa pasta ao lado, conferido e trocado de uma vez. Se algo falhar, fica a versão anterior.

Para uma **foto nova**, basta o Claude pôr o endereço em `photos.json`: o servidor baixa.

### Fotos de um guia novo
Desde 31/12/2026 o caminho padrão é o programa que procura e escolhe no GitHub (`docs/FOTOS_SEM_IA.md`). O que segue é a reserva.

O servidor também **procura** as fotos, sem IA e sem gastar tokens. A internet de casa não sofre o limite que a Wikimedia impõe ao endereço dividido da nuvem.
1. O Claude roda `pnpm coleta:fotos <CC> --pedir` e envia `data/pedidos-fotos.json` para a `main`. O servidor lê o arquivo direto dali, sem esperar os testes, e confere cada campo antes de usar.
2. `candidatas.mjs` pede artigos em lotes de 50, olha as categorias do Commons e só usa a busca para quem ainda precisa. É um pedido por vez, com pausa, contato no cabeçalho e parada quando a Wikimedia manda esperar. Só entra foto com licença livre, autor, prova de que é o lugar e, se tiver posição, perto dele.
3. As candidatas ficam em `/candidatas/<pedido>/`, um endereço público e fora dos buscadores, por 5 dias (14 no máximo), e depois são apagadas.
4. `--receber` monta as folhas para olhar e `--gravar` registra a escolha em `photos.json`.

**Cuidado:** quem consegue enviar para a `main` controla o que roda no container. Por isso ele é isolado, e a conta do GitHub deve ter verificação em duas etapas.

## 5. Mudanças no app

- **Site, guias e mapas no mesmo endereço.** O app já pede os guias e os mapas ao próprio site, então nada muda neles.
- **Fotos sem mexer nos dados:** o caminho da foto no servidor é calculado a partir do endereço original (`mirroredPhotoUrl`), então viagens já criadas também usam a cópia. Só vale no site oficial (`VITE_FOTOS_URL=/fotos`); a reserva e o APK continuam na Wikimedia.
- **Fotos já vistas aparecem em modo avião** (até 600 por aparelho).
- **Se o servidor estiver fora do ar:**

| Conteúdo | O que acontece |
|---|---|
| App, viagens, guias e mapas já baixados | Funcionam normalmente |
| Fotos já vistas | Aparecem |
| Fotos novas, guias e mapas não baixados | Só quando o servidor voltar |
| Aparelho que nunca abriu o site | Precisa do servidor, ou da reserva no GitHub |

Se só faltar uma foto na cópia, o servidor manda o app buscá-la na Wikimedia.

## 6. Backup no OneDrive

- **Todo dia de madrugada**, com cópias guardadas por 7 dias, 4 semanas e 6 meses.
- **Criptografado antes de sair de casa.** No OneDrive aparecem arquivos ilegíveis; para ver uma foto é preciso restaurar.
- **Entra:** o site, o código com todo o histórico, fotos, guias, configurações, chaves e, na etapa 5, viagens e documentos. O banco de dados é copiado pelo recurso próprio do PocketBase, nunca com o arquivo em uso.
- **Fica de fora:** mapas.
- **Espaço:** ~1 GB no início, mais o histórico.
- **Login do OneDrive:** feito uma vez, num computador com navegador. O uso diário o mantém válido.
- **A senha do backup fica fora do servidor** (gerenciador de senhas ou papel). Sem ela, não há como restaurar.
- **Teste de restauração** uma vez por mês, automático, com alguns arquivos; e um completo antes de dar a etapa por concluída.
- **Servidor novo não apaga o histórico:** um servidor recém-instalado se recusa a enviar cópias enquanto as antigas não forem recuperadas.
- **Aviso de falha:** uma tarefa diária do GitHub lê o `status.json`. Se o servidor não responder ou o backup tiver mais de 2 dias, ela falha e o GitHub avisa por e-mail.

## 7. Etapas

Cada etapa pode ir ao ar sozinha e tem volta.

| # | O que será feito | Quem | Pronto quando |
|---|---|---|---|
| **0** ✅ | Copiar os 2.740 endereços de foto para `photos.json`; o que a busca achar daqui em diante também vai para lá | Claude | Recompilar sem a versão anterior dá as mesmas fotos (conferido nos 9 guias) |
| **1** ✅ | Pasta `servidor/` com Docker Compose, publicador, cópia, atualização e guia de instalação | Claude | Roda inteiro num teste, na nuvem |
| **2** ✅ | Criar o container, baixar fotos e mapas e ligar o endereço no túnel | Os dois | `status.json` abre no celular, fora do Wi-Fi |
| **3** ✅ | Ligar o backup no OneDrive | Você, com passo a passo | Uma restauração completa funciona |
| **4** | Site oficial no servidor; você leva as viagens pela cópia de segurança do app e passa a usar só ele | Os dois | O site abre no celular, fora do Wi-Fi, com as viagens lá |
| **5** | *(Opcional)* Sincronizar viagens entre aparelhos | Os dois | Dois aparelhos com a mesma viagem, e backup testado |

O backup veio **antes** de o app depender do servidor. Para voltar atrás na etapa 4, basta usar de novo o site do GitHub, levando as viagens do mesmo jeito.

Mais adiante, se a reserva deixar de fazer falta, os mapas podem sair do site do GitHub, que está perto do limite de tamanho.

A etapa 5 exige um cuidado: hoje a configuração do PocketBase deixa **qualquer pessoa** criar conta. Isso precisa ser fechado antes de ele ficar visível na internet.

## 8. Riscos

| Risco | O que fazer |
|---|---|
| Wikimedia limita downloads (aconteceu na análise) | Baixar devagar, respeitar o limite e retomar de onde parou. A primeira carga pode levar horas |
| Cloudflare pode limitar contas grátis com muita imagem ou arquivo grande | Uso pessoal deve ficar longe disso. Se o app crescer, mapas vão para o Cloudflare R2, já previsto no roadmap |
| Internet de casa lenta para enviar mapas | Um mapa de cidade tem até 13 MB, e o app o guarda depois de baixar |
| Servidor queima ou é roubado | Recriar o container e restaurar do OneDrive. As viagens continuam nos aparelhos |
| Viagem surpresa parada se a internet de casa cair | O app mostra a última tela vista. Depois da revelação, o roteiro já está no celular dos dois |
| Direitos das fotos | Autor e licença continuam visíveis; capas protegidas não são copiadas |

## 9. Decisões

1. **Código e textos-fonte no GitHub:** sim, como cópia e caminho das edições.
2. **Endereço:** `bordo.painel.central.nom.br`, por uma rota no túnel da Cloudflare que já existia.
3. **Proxmox:** sim, container 111.
4. **OneDrive:** cerca de 374 GB livres.
5. **Falta decidir:** sincronizar as viagens entre aparelhos (etapa 5)? Recomendado, depois que o resto estiver estável. Hoje cada aparelho tem as suas.

## Fontes

- [Limites do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Termos da Cloudflare para imagens e arquivos grandes](https://www.cloudflare.com/service-specific-terms-application-services)
- [rclone com OneDrive](https://rclone.org/onedrive)
- [Limite de miniaturas da Wikimedia](https://phabricator.wikimedia.org/T409450)
