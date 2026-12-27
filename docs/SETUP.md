# Guia de Instalação e Publicação — Projeto Bordo

Este guia foi escrito passo a passo para quem **não é programador**. Você pode testar tudo no seu próprio computador primeiro e, quando quiser, publicar no seu **homelab (Proxmox + Cloudflare Tunnel)** para usar no celular durante a viagem.

---

## Parte 1 — Rodar no seu computador (jeito mais fácil: 1 comando só)

### O que precisa estar instalado
1. **Node.js 22** (https://nodejs.org — escolha a versão LTS).
2. **pnpm** (gerenciador de pacotes): após instalar o Node, abra o terminal e rode:
   ```bash
   npm install -g pnpm
   ```
3. **Docker Desktop** *(opcional — só para testar conta/sincronização local; sem ele o app funciona normalmente em modo local).*
4. **go-pmtiles** *(opcional — só se quiser gerar pacotes de mapa offline no seu computador; baixe em https://github.com/protomaps/go-pmtiles/releases).*

### Jeito rápido (recomendado)
Na pasta raiz do projeto, rode apenas **dois comandos** na primeira vez (nas vezes seguintes, só o último):
```bash
pnpm install
pnpm rodar
```
O comando `pnpm rodar` faz tudo sozinho: cria o arquivo `.env` automaticamente já com o mapa mais recente da Protomaps, sobe o PocketBase, sobe o serviço de mapas offline e abre o aplicativo em **http://localhost:5173**!

---

### Jeito manual (passo a passo, caso prefira controlar cada serviço)

### Passo 1: Preparar o arquivo `.env`
Na pasta raiz do projeto, copie o modelo `.env.example` para `.env`:
```bash
cp .env.example .env
```

Abra o arquivo `.env` em qualquer editor de texto. Para rodar localmente, quase tudo já vem pronto! Apenas se quiser testar o **download de mapas offline**, preencha a linha `PMTILES_SOURCE` com a build mais recente da Protomaps:
1. Abra no navegador `https://build-metadata.protomaps.dev/builds.json` e veja o último arquivo listado (ex.: `20261221.pmtiles`).
2. Coloque no `.env`:
   ```env
   PMTILES_SOURCE=https://build.protomaps.com/20261221.pmtiles
   PMTILES_BASE_VERSION=20261221
   ```
   *(Você nunca precisa alterar o código — sempre que quiser atualizar os mapas no futuro, basta trocar essa linha no `.env`.)*

---

### Passo 2: Instalar dependências e preparar os arquivos do mapa
Na pasta raiz do projeto:
```bash
pnpm install
node scripts/fetch-map-assets.mjs
```
O segundo comando baixa as fontes e ícones do mapa (inclusive acentos da Europa Central e alfabeto cirílico da Sérvia) para dentro do app, para funcionar 100% sem internet.

---

### Passo 3: Subir o servidor de sincronização (PocketBase)
Em um terminal, entre na pasta `pocketbase` e suba o contêiner:
```bash
cd pocketbase
docker compose up -d
```
Pronto! O PocketBase estará rodando em `http://127.0.0.1:8090` com todas as tabelas do Bordo criadas automaticamente.
- Se quiser abrir o painel administrativo dele, acesse `http://127.0.0.1:8090/_/` e crie sua senha de administrador.

---

### Passo 4: Subir o serviço de mapas offline (`services/tiles`)
Em um **segundo terminal**, na pasta raiz do projeto:
```bash
set -a && source .env && set +a
pnpm dev:tiles
```
Ele ficará disponível em `http://127.0.0.1:8787`.

---

### Passo 5: Abrir o aplicativo no navegador
Em um **terceiro terminal**, na pasta raiz do projeto:
```bash
pnpm dev
```
Abra no navegador: **http://localhost:5173**

Dica: clique em **"Carregar viagem de exemplo (Bálcãs 2027)"** na tela inicial para ver o app imediatamente preenchido com Belgrado, Sarajevo, Budapeste, Cracóvia, Praga e Madri!

---

### Como rodar os testes e verificações
Na pasta raiz do projeto:
```bash
pnpm test       # Testes unitários (moedas, câmbio, otimização, regras de saúde, tiles, backup e edição)
pnpm build && pnpm test:e2e   # App no navegador (na 1ª vez: pnpm --filter @bordo/web exec playwright install chromium)
                              # Com o PocketBase no ar, E2E_WITH_SERVER=1 inclui conta e sincronização
pnpm lint       # Verificação de qualidade do código
pnpm build      # Compilação completa (Web + PWA + Core + Tiles)
```

---

## Parte 2 — Publicar no seu Homelab (Proxmox LXC + Cloudflare Tunnel)

> **Roteiro antigo.** O plano atual está em [PLANO_SERVIDOR.md](./PLANO_SERVIDOR.md).

A arquitetura foi pensada para gastar o mínimo de memória e funcionar com **HTTPS automático** sem precisar abrir portas no seu roteador de casa.

### Visão geral dos 3 endereços que você vai criar no seu domínio
Supondo que você tenha um domínio na Cloudflare (ex.: `seudominio.com`):
1. `bordo.seudominio.com` → Aplicativo Web/PWA (arquivos estáticos em `apps/web/dist/` servidos por Nginx ou Caddy).
2. `pb.seudominio.com` → PocketBase (porta interna `8090`, sincronização e login).
3. `tiles.seudominio.com` → Serviço `services/tiles` (porta interna `8787`, extração de mapas offline e expansão de links curtos).

---

### Passo 1: Criar um contêiner LXC no Proxmox
1. No painel do Proxmox, clique em **Create CT**.
2. Escolha um template **Ubuntu 24.04** (ou Debian 12).
3. Recursos recomendados: **2 vCPUs**, **2 GB de RAM**, **20 GB de disco** (espaço para cache dos recortes de mapa `.pmtiles` e backup dos seus PDFs).
4. Em *Options → Features*, marque **Nesting** (se for usar Docker dentro do LXC).

---

### Passo 2: Instalar as ferramentas dentro do LXC
Acesse o console do LXC e rode:
```bash
apt update && apt install -y curl git unzip caddy
# Instalar Node 22 e pnpm
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
npm install -g pnpm

# Instalar CLI go-pmtiles
TAG=$(curl -fsSL https://api.github.com/repos/protomaps/go-pmtiles/releases/latest | grep -Po '"tag_name": "\K.*?(?=")')
VER=${TAG#v}
curl -fsSL "https://github.com/protomaps/go-pmtiles/releases/download/${TAG}/go-pmtiles_${VER}_Linux_x86_64.tar.gz" \
  | tar -xz -C /usr/local/bin pmtiles
chmod +x /usr/local/bin/pmtiles
```

Para o **PocketBase**, você pode rodar o binário direto no LXC (ainda mais leve que Docker!):
```bash
mkdir -p /opt/bordo-pb
curl -fsSL "https://github.com/pocketbase/pocketbase/releases/download/v0.25.9/pocketbase_0.25.9_linux_amd64.zip" -o /tmp/pb.zip
unzip /tmp/pb.zip -d /opt/bordo-pb
rm /tmp/pb.zip
```

---

### Passo 3: Copiar o projeto e compilar para produção
Coloque o código do projeto em `/opt/bordo` e crie `/opt/bordo/.env`:
```env
VITE_POCKETBASE_URL=https://pb.seudominio.com
VITE_TILES_SERVICE_URL=https://tiles.seudominio.com
VITE_PROTOMAPS_KEY=
VITE_APP_CONTACT=seu-email@seudominio.com

TILES_PORT=8787
PMTILES_SOURCE=https://build.protomaps.com/20261221.pmtiles
PMTILES_BASE_VERSION=20261221
TILES_CACHE_DIR=/opt/bordo/tiles-cache
PMTILES_BIN=/usr/local/bin/pmtiles
TILES_CORS_ORIGINS=https://bordo.seudominio.com,capacitor://localhost,http://localhost
```

Depois, compile o app com essas URLs:
```bash
cd /opt/bordo
pnpm install
node scripts/fetch-map-assets.mjs
set -a && source .env && set +a
pnpm build
```

---

### Passo 4: Deixar PocketBase e Tiles rodando 24h (systemd)

Crie `/etc/systemd/system/bordo-pb.service`:
```ini
[Unit]
Description=Bordo PocketBase
After=network.target

[Service]
ExecStart=/opt/bordo-pb/pocketbase serve --http=127.0.0.1:8090 --dir=/opt/bordo/pocketbase/pb_data --migrationsDir=/opt/bordo/pocketbase/pb_migrations
Restart=always

[Install]
WantedBy=multi-user.target
```

Crie `/etc/systemd/system/bordo-tiles.service`:
```ini
[Unit]
Description=Bordo Offline Tiles Service
After=network.target

[Service]
WorkingDirectory=/opt/bordo
EnvironmentFile=/opt/bordo/.env
ExecStart=/usr/bin/node /opt/bordo/services/tiles/dist/index.js
Restart=always

[Install]
WantedBy=multi-user.target
```

Configure o Caddy (`/etc/caddy/Caddyfile`) para servir o frontend compilado na porta `8080`:
```caddyfile
:8080 {
  root * /opt/bordo/apps/web/dist
  try_files {path} /index.html
  file_server
}
```

Ative todos os serviços:
```bash
systemctl daemon-reload
systemctl enable --now bordo-pb bordo-tiles caddy
```

---

### Passo 5: Publicar com Cloudflare Tunnel (`cloudflared`)
1. No painel **Cloudflare Zero Trust → Networks → Tunnels**, crie um túnel chamado `homelab-bordo` e siga o comando de instalação do `cloudflared` dentro do LXC.
2. Na aba **Public Hostname** do túnel, adicione 3 rotas:
   - `bordo.seudominio.com` → `HTTP` → `127.0.0.1:8080`
   - `pb.seudominio.com` → `HTTP` → `127.0.0.1:8090`
   - `tiles.seudominio.com` → `HTTP` → `127.0.0.1:8787`
3. Abra `https://bordo.seudominio.com` no celular (Chrome/Android) → menu **Instalar aplicativo** para usar como PWA!

---

## Parte 3 — Atualizar o projeto Android (Capacitor 8)

O projeto Android já está configurado em `apps/web/android/`. Sempre que alterar o app web e quiser atualizar o pacote Android:
```bash
pnpm build
pnpm --filter @bordo/web exec cap sync android
```
Para abrir no Android Studio e gerar o APK (detalhado na Fase 4 do `docs/ROADMAP.md`):
```bash
pnpm --filter @bordo/web exec cap open android
```

---

## Como trocar o nome provisório "Bordo" no futuro
Basta editar o campo `"name"` (e opcionalmente `"appId"`) em **um único arquivo**:
- `packages/core/src/app.config.json`

Depois rode `pnpm build` — todas as telas, traduções, manifesto PWA e configuração do Capacitor assumirão o novo nome automaticamente.
