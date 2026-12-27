# Plano — Código no GitHub, armazenamento no mini servidor, backup no OneDrive

> **Situação (27/12/2026):** etapas 0, 1 e 3 prontas. Na etapa 2, o servidor está instalado e funcionando em casa; falta o endereço na internet, pelo túnel que já existe (parte 3 de [servidor/README.md](../servidor/README.md)). O app ainda não usa o servidor.
> Substitui a Parte 2 do [SETUP.md](./SETUP.md), escrita antes dos guias e dos mapas prontos.

## 1. Resumo

- **GitHub:** o código e os textos-fonte dos guias. É o que o Claude edita pela nuvem, com seu PC desligado.
- **Mini servidor (container novo):** guarda e entrega fotos, guias prontos e mapas offline. Depois, se você quiser, também a sincronização das viagens.
- **OneDrive:** recebe todo dia uma cópia criptografada do servidor.
- **O endereço do app não muda.** Suas viagens ficam guardadas no navegador, presas a `erickmwc.github.io`. Em outro endereço o app abriria vazio, até você restaurar uma cópia de segurança.
- **O servidor busca as novidades no GitHub sozinho.** Ninguém entra nele de fora: nem o GitHub, nem o Claude.

O PC pode ficar desligado. O **mini servidor precisa ficar ligado**; se cair, o app continua abrindo (seção 5).

## 2. O que existe hoje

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
 Claude na nuvem ──► GitHub (código + textos) ──► testes ──► site e app (GitHub Pages)
                              │                                   │
                              │ o servidor busca sozinho          │ o app pede fotos,
                              ▼                                   ▼ guias e mapas
        ┌──────────── container "bordo" no mini servidor ────────────┐
        │  atualizador ─► /srv/bordo ─► Caddy ─► túnel ─► internet   │
        │                     │                                      │
        │                  backup                                    │
        └─────────────────────┼──────────────────────────────────────┘
                              ▼
                   OneDrive (criptografado)
```

### O que fica em cada lugar

| Item | GitHub | Servidor | OneDrive |
|---|---|---|---|
| Código do app e do servidor | ✅ original | cópia em uso | – |
| Textos-fonte e lista de fotos dos guias | ✅ original | cópia | ✅ |
| Guias prontos | sai do repositório na etapa 4 | ✅ entrega | ✅ |
| Fotos | só o endereço, o autor e a licença | ✅ | ✅ |
| Mapas offline | só o script | ✅ gera e entrega | não (são refeitos todo mês) |
| Viagens sincronizadas (etapa 5, opcional) | nunca | ✅ | ✅ |
| Senhas e chaves | **nunca** (repositório público) | ✅ | ✅ |

**Por que os textos-fonte continuam no GitHub:** é a única parte dos guias que o Claude precisa abrir para criar ou corrigir um país. Se ficassem só no servidor, seria preciso abrir uma porta de escrita na sua casa, e os testes automáticos não teriam o que conferir. São 18 MB, sem problema de espaço.

## 4. O container

Um **LXC novo no Proxmox**, separado dos outros, com Docker Compose dentro.

- Debian 12, **sem privilégios**, com *Nesting* e *keyctl* ligados, 2 vCPUs, 2 GB de RAM e 20 GB de disco. A conta: ~1 GB de fotos, ~1,5 GB de mapas em dobro durante a troca, e folga para crescer.
- Se o mini servidor não usa Proxmox, os mesmos arquivos rodam em qualquer máquina com Docker.

| Peça | Função |
|---|---|
| **Caddy** | Entrega os arquivos, somente leitura |
| **Publicador** | Publica os guias, baixa fotos novas e refaz os mapas todo mês |
| **Cloudflared** | Liga o servidor à internet com HTTPS, sem abrir portas no roteador |
| **Backup** | Manda a cópia diária ao OneDrive (`restic` + `rclone`) |
| **PocketBase** | Só na etapa 5: login e sincronização das viagens |

### Pastas
```text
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
2. O GitHub roda os testes. **Só se passarem**, avança a ramificação `publicado`.
3. A cada 10 minutos o servidor confere a `publicado` e, se mudou, atualiza a si mesmo.
4. Tudo é montado numa pasta ao lado, conferido e trocado de uma vez. Se algo falhar, fica a versão anterior.

Para uma **foto nova**, basta o Claude pôr o endereço em `photos.json`: o servidor baixa.

**Cuidado:** quem consegue enviar para a `main` controla o que roda no container. Por isso ele é isolado, e a conta do GitHub deve ter verificação em duas etapas.

## 5. Mudanças no app

- **Um endereço configurável** (`VITE_DADOS_URL`) para guias, fotos e mapas. Em branco, tudo funciona como hoje. Precisa entrar nos fluxos do site **e** do APK.
- **Fotos sem mexer nos dados:** o nome do arquivo no servidor é calculado a partir do endereço original. Assim, viagens já criadas também passam a usar o servidor.
- **Se o servidor estiver fora do ar:**

| Conteúdo | O que acontece |
|---|---|
| Já baixado no aparelho | Funciona normalmente |
| Guia ainda não baixado | Vem de uma cópia reserva publicada com o site |
| Foto | Vem da Wikimedia, como hoje |
| Mapa ainda não baixado | Aviso para tentar mais tarde |

O índice e o guia precisam vir sempre da mesma origem: o app confere a assinatura do arquivo e recusaria uma mistura de versões.

## 6. Backup no OneDrive

- **Todo dia de madrugada**, com cópias guardadas por 7 dias, 4 semanas e 6 meses.
- **Criptografado antes de sair de casa.** No OneDrive aparecem arquivos ilegíveis; para ver uma foto é preciso restaurar.
- **Entra:** fotos, guias, configurações, chaves e, na etapa 5, viagens e documentos. O banco de dados é copiado pelo recurso próprio do PocketBase, nunca com o arquivo em uso.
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
| **2** | Criar o container, ligar o túnel e baixar fotos e mapas | Você, com passo a passo | `status.json` abre no celular, fora do Wi-Fi |
| **3** ✅ | Ligar o backup no OneDrive | Você, com passo a passo | Uma restauração completa funciona |
| **4** | App passa a usar o servidor; depois de 2 semanas estáveis, os mapas saem do site e os guias prontos saem do GitHub | Claude | Testes passam com o servidor ligado **e** desligado |
| **5** | *(Opcional)* Sincronizar viagens entre aparelhos | Os dois | Dois aparelhos com a mesma viagem, e backup testado |

O backup vem **antes** de o app depender do servidor. Para voltar atrás na etapa 4, basta esvaziar `VITE_DADOS_URL` e publicar de novo.

Na etapa 4, o servidor passa a montar os guias. Antes disso, o `country:build` precisa parar de gravar a hora no arquivo: com ela, a mesma versão sairia com assinaturas diferentes no servidor e no site, e o app acharia que há atualização toda hora.

A etapa 5 exige um cuidado: hoje a configuração do PocketBase deixa **qualquer pessoa** criar conta. Isso precisa ser fechado antes de ele ficar visível na internet.

## 8. Riscos

| Risco | O que fazer |
|---|---|
| Wikimedia limita downloads (aconteceu na análise) | Baixar devagar, respeitar o limite e retomar de onde parou. A primeira carga pode levar horas |
| Cloudflare pode limitar contas grátis com muita imagem ou arquivo grande | Uso pessoal deve ficar longe disso. Se o app crescer, mapas vão para o Cloudflare R2, já previsto no roadmap |
| Internet de casa lenta para enviar mapas | Um mapa de cidade tem até 13 MB, e o app o guarda depois de baixar |
| Servidor queima ou é roubado | Recriar o container e restaurar do OneDrive |
| Direitos das fotos | Autor e licença continuam visíveis; capas protegidas não são copiadas |

## 9. O que falta decidir

1. ~~Textos-fonte dos guias no GitHub?~~ **Decidido: sim.**
2. **Há um domínio próprio na Cloudflare?** Com ele o endereço seria algo como `dados.seudominio.com`. Sem ele, dá para usar o Tailscale Funnel, grátis, com endereço `.ts.net` e limite de velocidade não divulgado.
3. **O mini servidor usa Proxmox?** O SETUP antigo supõe que sim.
4. **Quanto espaço livre há no OneDrive?** Reserve ao menos 3 GB.
5. **Sincronizar também as viagens (etapa 5)?** Recomendado: sim, mas só depois que o resto estiver estável.

## Fontes

- [Limites do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Termos da Cloudflare para imagens e arquivos grandes](https://www.cloudflare.com/service-specific-terms-application-services)
- [rclone com OneDrive](https://rclone.org/onedrive)
- [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel)
- [Limite de miniaturas da Wikimedia](https://phabricator.wikimedia.org/T409450)
