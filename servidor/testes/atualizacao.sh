#!/usr/bin/env bash
# Confere a atualização automática com um "GitHub" de mentira (uma pasta local): versão nova entra
# sozinha, versão quebrada volta para a anterior. Usa o último commit. Precisa do Docker.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TESTE="$(mktemp -d)"
export BORDO_DADOS="$TESTE/dados" BORDO_PORTA=18081 BORDO_SEM_AGENDA=1 BORDO_PULAR=fotos,mapas,candidatas
export COMPOSE_PROJECT_NAME=bordo-teste-atualizacao
export GIT_AUTHOR_NAME=teste GIT_AUTHOR_EMAIL=teste@localhost GIT_COMMITTER_NAME=teste GIT_COMMITTER_EMAIL=teste@localhost
URL="http://127.0.0.1:$BORDO_PORTA"
BORDO="$TESTE/instalado/servidor/bordo"
chmod 755 "$TESTE"

limpar() {
  local codigo=$?
  [ $codigo -eq 0 ] || "$BORDO" compose logs --tail 30 || true
  "$BORDO" compose down --volumes >/dev/null 2>&1 || true
  rm -rf "$TESTE"
  exit $codigo
}
trap limpar EXIT

publicar() { # publicar "mensagem": manda a versão da pasta "autor" para o GitHub de mentira
  git -C "$TESTE/autor" commit --quiet --no-gpg-sign -am "$1"
  git -C "$TESTE/autor" push --quiet origin HEAD:refs/heads/publicado
}
esperar_cabecalho() {
  for _ in $(seq 20); do
    curl -s -D - -o /dev/null "$URL/guias/HU.json" | tr -d '\r' | grep -qi "^x-versao: $1$" && return
    sleep 1
  done
  echo "✗ a versão $1 não está no ar"; exit 1
}
versao() { git -C "$TESTE/instalado" rev-parse HEAD; }

git clone --quiet --bare --depth 1 "file://$RAIZ" "$TESTE/github.git"
git clone --quiet "$TESTE/github.git" "$TESTE/autor"
CADDY="$TESTE/autor/servidor/caddy/Caddyfile"
sed -i 's/^\t\t-Server$/\t\t-Server\n\t\tX-Versao 1/' "$CADDY"
publicar 'versão 1'
git clone --quiet --depth 1 --branch publicado "file://$TESTE/github.git" "$TESTE/instalado"

"$BORDO" instalar >/dev/null 2>&1
esperar_cabecalho 1
echo '✓ versão 1 instalada'

antes="$(versao)"
"$BORDO" atualizar
[ "$(versao)" = "$antes" ]
echo '✓ sem novidade, não mexe em nada'

sed -i 's/X-Versao 1/X-Versao 2/' "$CADDY"
publicar 'versão 2'
"$BORDO" atualizar 2>/dev/null
esperar_cabecalho 2
[ "$(cat "$BORDO_DADOS/estado/versao.txt")" = "$(versao)" ]
echo '✓ versão 2 entrou sozinha'

boa="$(versao)"
sed -i 's/X-Versao 2/X-Versao 3/' "$CADDY"
sed -i 's/^FROM node:22-alpine/FROM imagem-que-nao-existe:0/' "$TESTE/autor/servidor/tarefas/Dockerfile"
publicar 'versão 3, quebrada'
if "$BORDO" atualizar >/dev/null 2>&1; then echo '✗ a versão quebrada foi aceita'; exit 1; fi
[ "$(versao)" = "$boa" ]
esperar_cabecalho 2
echo '✓ versão quebrada: voltou para a 2, que continua no ar'
