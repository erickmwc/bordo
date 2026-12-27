#!/usr/bin/env bash
# Liga o servidor de verdade numa pasta temporária e confere: entrega dos arquivos, cópia de
# segurança (num "OneDrive" de mentira, uma pasta local) e restauração. Precisa do Docker.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export BORDO_DADOS; BORDO_DADOS="$(mktemp -d)"
export BORDO_PORTA=18080 BORDO_SEM_AGENDA=1 BORDO_PULAR="${BORDO_PULAR-fotos,mapas}"
export COMPOSE_PROJECT_NAME=bordo-teste
export BACKUP_DESTINO=rclone:onedrive:/dados/cache/onedrive-de-mentira/backup
BORDO="$RAIZ/servidor/bordo"
URL="http://127.0.0.1:$BORDO_PORTA"

limpar() {
  local codigo=$?
  [ $codigo -eq 0 ] || "$BORDO" compose logs --tail 40 || true
  "$BORDO" compose down --volumes >/dev/null 2>&1 || true
  rm -rf "$BORDO_DADOS"
  exit $codigo
}
trap limpar EXIT

conferir() { # conferir "o que é" esperado obtido
  [ "$2" = "$3" ] || { echo "✗ $1: esperava '$2', veio '$3'"; exit 1; }
  echo "✓ $1"
}
codigo() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
cabecalho() { curl -s -D - -o /dev/null "${@:2}" | tr -d '\r' | sed -n "s/^$1: //Ip"; }

"$BORDO" instalar
for _ in $(seq 60); do [ "$(codigo "$URL/guias/HU.json")" = 200 ] && break; sleep 1; done

echo "— Entrega"
esperado="$(sha256sum "$RAIZ/apps/web/public/recommendations/HU.json" | cut -d' ' -f1)"
conferir 'guia chega igual, comprimido no caminho' "$esperado" \
  "$(curl -s --compressed "$URL/guias/HU.json" | sha256sum | cut -d' ' -f1)"
conferir 'guia é comprimido' gzip "$(cabecalho content-encoding -H 'Accept-Encoding: gzip' "$URL/guias/HU.json")"
conferir 'o app, em outro endereço, pode ler' '*' "$(cabecalho access-control-allow-origin "$URL/guias/HU.json")"

foto='commons/thumb/4/44/Água [1].jpg/960px-Água [1].jpg'
docker run --rm --user 1000:1000 -v "$BORDO_DADOS/publico:/p" --entrypoint sh bordo-tarefas -c \
  "mkdir -p \"/p/fotos/$(dirname "$foto")\" && echo foto > \"/p/fotos/$foto\" && mkdir -p /p/mapas && echo 0123456789 > /p/mapas/x-1.pmtiles"
foto_url="$URL/fotos/commons/thumb/4/44/%C3%81gua%20%5B1%5D.jpg/960px-%C3%81gua%20%5B1%5D.jpg"
conferir 'foto com acento no nome' foto "$(curl -s "$foto_url")"
conferir 'foto pode ficar guardada no aparelho' 'public, max-age=31536000, immutable' "$(cabecalho cache-control "$foto_url")"
conferir 'pedaço de um mapa' 234 "$(curl -s -r 2-4 "$URL/mapas/x-1.pmtiles")"
conferir 'foto que falta responde 404' 404 "$(codigo "$URL/fotos/commons/nada.jpg")"
conferir 'erro não fica guardado' no-store "$(cabecalho cache-control "$URL/fotos/commons/nada.jpg")"

echo "— O que não pode aparecer"
for caminho in /segredos/senha-backup.txt /../segredos/senha-backup.txt /guias/..%2f..%2fsegredos/senha-backup.txt \
  /estado/backup.json /fotos/ /; do
  conferir "GET $caminho" 404 "$(codigo --path-as-is "$URL$caminho")"
done
conferir 'gravar é recusado' 405 "$(codigo -X PUT -d x "$URL/guias/HU.json")"
conferir 'publicador não enxerga os segredos' '' "$("$BORDO" compose exec -T publicador ls /dados/segredos 2>/dev/null || true)"

echo "— Cópia de segurança"
printf '[onedrive]\ntype = local\n' | docker run --rm -i --user 1000:1000 -v "$BORDO_DADOS/segredos:/s" \
  --entrypoint sh bordo-tarefas -c 'cat > /s/rclone.conf'
"$BORDO" copiar
"$BORDO" copiar
conferir 'nada legível no destino' '' \
  "$(grep -rl 'countries-index\|senha-backup' "$BORDO_DADOS/cache/onedrive-de-mentira" || true)"

echo "— Perda total e volta"
antes="$(cd "$BORDO_DADOS/publico" && find fotos guias -type f -print0 | sort -z | xargs -0 sha256sum)"
"$BORDO" restaurar | tee "$BORDO_DADOS/saida.txt"
grep -q 'Diferentes dos atuais: 0' "$BORDO_DADOS/saida.txt"
"$BORDO" compose stop publicador >/dev/null 2>&1
rm -rf "$BORDO_DADOS/publico/fotos" "$BORDO_DADOS/publico/guias"
"$BORDO" restaurar >/dev/null
cp -a "$BORDO_DADOS/restaurado/dados/publico/." "$BORDO_DADOS/publico/"
conferir 'fotos e guias voltaram idênticos' "$antes" \
  "$(cd "$BORDO_DADOS/publico" && find fotos guias -type f -print0 | sort -z | xargs -0 sha256sum)"
conferir 'e já são entregues de novo' foto "$(curl -s "$foto_url")"

echo "— Situação"
"$BORDO" compose start publicador >/dev/null 2>&1
for _ in $(seq 30); do curl -s "$URL/status.json" | grep -q '"testeDeRestauracao": "20' && break; sleep 1; done
curl -s "$URL/status.json"
curl -s "$URL/status.json" | grep -q '"testeDeRestauracao": "20'
echo "✓ Tudo certo"
