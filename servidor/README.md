# Servidor do Bordo — passo a passo

O servidor hospeda o site oficial do Bordo, com as fotos, os guias e os mapas, e manda uma cópia criptografada de tudo ao OneDrive todo dia. O porquê de cada escolha está no [plano](../docs/PLANO_SERVIDOR.md).

**Antes de começar:** esta pasta precisa estar na `main` e os testes do GitHub precisam ter passado. É isso que cria a ramificação `publicado`, de onde o servidor se instala e se atualiza.

## 1. Criar o container no Proxmox

1. Em **Create CT**, use o modelo **Debian 12** e deixe **Unprivileged container** marcado.
2. Recursos: **2 vCPUs, 2 GB de RAM, 20 GB de disco**.
3. Antes de ligar, em **Options → Features**, marque **Nesting** e **keyctl**.
4. Ligue o container e abra o **Console**.

> Se o Docker não funcionar no container, crie uma máquina virtual Debian 12 com os mesmos recursos. O resto é igual.

## 2. Instalar

No console do container, um comando por vez:

```bash
apt update && apt install -y git curl
```
```bash
curl -fsSL https://get.docker.com | sh
```
```bash
git clone --branch publicado https://github.com/erickmwc/bordo /opt/bordo
```
```bash
/opt/bordo/servidor/bordo instalar
```

No fim aparece a **senha da cópia de segurança**. Guarde-a **fora do servidor** (gerenciador de senhas ou papel): sem ela, ninguém abre a cópia do OneDrive.

O servidor já começa a baixar fotos e recortar mapas. A primeira carga pode levar horas. Para acompanhar:

```bash
bordo situacao
```

## 3. Ligar à internet (Cloudflare)

Precisa de um domínio na sua conta da Cloudflare. Sem domínio, pare aqui e peça ao Claude a versão com Tailscale.

1. No painel da Cloudflare, abra **Zero Trust → Networks → Tunnels** e crie um túnel do tipo **Cloudflared** chamado `bordo`.
2. Escolha **Docker** e copie o comando que aparece. Não o execute.
3. No console do container, rode o comando abaixo e cole o que copiou (nada aparece enquanto você cola):

```bash
bordo tunel
```

4. De volta ao painel, em **Public Hostname**, adicione: subdomínio `bordo`, seu domínio, tipo **HTTP** e endereço `caddy:8080`.
5. **Teste:** no celular, **fora do Wi-Fi**, abra `https://bordo.SEU-DOMINIO/status.json`. Deve aparecer a situação do servidor.

**Já tem um túnel em outro container?** Não precisa criar outro. Rode `bordo rede` e, no túnel que já existe, adicione uma rota **Published application** do tipo **HTTP** com o endereço que o comando mostrar (como `192.168.0.10:8080`). Se o container do túnel tiver firewall no Proxmox, libere nele a saída (`out`, `ACCEPT`, `tcp`) para esse endereço e porta, acima das regras `DROP`.

## 4. Ligar a cópia no OneDrive

Esta parte usa seu computador uma única vez, para fazer login. Baixe nele o [rclone](https://rclone.org/downloads/).

1. No console do container:

```bash
bordo onedrive
```

2. Responda (os textos podem variar um pouco):

| Pergunta | Resposta |
|---|---|
| `n/s/q` | `n` |
| `name` | `onedrive` (exatamente assim) |
| `Storage` | `onedrive` |
| `client_id`, `client_secret` | Enter |
| `region` | `global` |
| `tenant`, se aparecer | Enter |
| `Edit advanced config?` | `n` |
| `Use web browser to automatically authenticate?` | `n` |

3. Ele mostra um comando que começa com `rclone authorize "onedrive"`. Rode-o **no seu computador**, faça login no navegador e copie o código que aparecer.
4. Cole o código no console, escolha **OneDrive Personal**, confirme com `y` e saia com `q`.

A primeira cópia sai em seguida, junto com um teste de restauração. **Só considere pronto depois de conferir uma restauração completa:**

```bash
bordo restaurar
```

Ela traz tudo para `/srv/bordo/restaurado`, sem mexer no que está em uso, e deve dizer `Diferentes dos atuais: 0`.

## 5. Receber avisos de problema

Já vem ligado: todo dia o GitHub confere o site oficial e manda um e-mail se ele estiver fora do ar, sem cópia recente ou com pouco espaço. Se o endereço mudar, troque-o em `.github/workflows/vigiar-servidor.yml`.

## No dia a dia

O servidor se atualiza sozinho. `bordo ajuda` lista os comandos; os mais úteis:

| Comando | Para quê |
|---|---|
| `bordo situacao` | Ver se está tudo ligado e a data da última cópia |
| `bordo registros` | Ver as mensagens, quando algo falhar |
| `bordo copiar` | Enviar uma cópia agora |

## Se o servidor for perdido

1. Crie outro container e repita as partes 1 e 2.
2. Rode o comando abaixo, com a **senha antiga** (a que você guardou) e o login do OneDrive:

```bash
bordo recuperar
```

3. Repita a parte 3. Enquanto você não recuperar, o servidor novo se recusa a enviar cópias, para não passar por cima das antigas.

## Para quem mexe no código

- `compose.yml`: programas e versões. `caddy/`: entrega. `tarefas/`: publicação e cópia. `bordo`: comandos.
- `surpresas/`: serviço das viagens surpresa, o único que aceita gravação pela internet. Os dados ficam em `/srv/bordo/dados/privado/surpresas` e entram na cópia do OneDrive. O destino fica escondido de quem viaja, não de quem administra o servidor: quem entra nele consegue ler o banco.
- Nada de chaves aqui: elas ficam em `/srv/bordo/segredos`, só no servidor.
- Testes: `pnpm test:servidor` (rápidos), `servidor/testes/integracao.sh` e `servidor/testes/atualizacao.sh` (precisam do Docker). O GitHub roda todos antes de avançar a `publicado`.
