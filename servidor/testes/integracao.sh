#!/usr/bin/env bash
# Liga o servidor de verdade numa pasta temporária e confere: entrega dos arquivos, cópia de
# segurança (num "OneDrive" de mentira, uma pasta local) e restauração. Precisa do Docker.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export BORDO_DADOS; BORDO_DADOS="$(mktemp -d)"
export BORDO_PORTA=18080 BORDO_SEM_AGENDA=1 BORDO_PULAR="${BORDO_PULAR-fotos,mapas,candidatas}"
export COMPOSE_PROJECT_NAME=bordo-teste
# O pacote do site vem do próprio servidor de teste, em vez do GitHub
export SITE_ORIGEM=http://caddy:8080/mapas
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
  "mkdir -p \"/p/fotos/$(dirname "$foto")\" && echo foto > \"/p/fotos/$foto\" && mkdir -p /p/mapas && echo 0123456789 > /p/mapas/x-1.pmtiles && echo {} > /p/mapas/index.json"
foto_url="$URL/fotos/commons/thumb/4/44/%C3%81gua%20%5B1%5D.jpg/960px-%C3%81gua%20%5B1%5D.jpg"
conferir 'foto com acento no nome' foto "$(curl -s "$foto_url")"
conferir 'foto pode ficar guardada no aparelho' 'public, max-age=31536000, immutable' "$(cabecalho cache-control "$foto_url")"
conferir 'pedaço de um mapa' 234 "$(curl -s -r 2-4 "$URL/mapas/x-1.pmtiles")"
conferir 'foto que falta vem da original' 'https://upload.wikimedia.org/wikipedia/commons/a/%C3%81%20b.jpg' \
  "$(cabecalho location "$URL/fotos/commons/a/%C3%81%20b.jpg")"
conferir 'mapa no endereço que o app usa' 234 "$(curl -s -r 2-4 "$URL/offline-maps/x-1.pmtiles")"
conferir 'mapa pode ficar guardado' 'public, max-age=31536000, immutable' "$(cabecalho cache-control "$URL/offline-maps/x-1.pmtiles")"
conferir 'lista dos mapas é sempre conferida' no-cache "$(cabecalho cache-control "$URL/offline-maps/index.json")"
conferir 'mapa que falta responde 404' 404 "$(codigo "$URL/mapas/nada.pmtiles")"
conferir 'erro não fica guardado' no-store "$(cabecalho cache-control "$URL/mapas/nada.pmtiles")"

docker run --rm --user 1000:1000 -v "$BORDO_DADOS/publico:/p" --entrypoint sh bordo-tarefas -c \
  'mkdir -p /p/candidatas/ME-1/fotos && echo {} > /p/candidatas/ME-1/index.json && echo foto > /p/candidatas/ME-1/fotos/a-1.jpg'
conferir 'foto candidata' foto "$(curl -s "$URL/candidatas/ME-1/fotos/a-1.jpg")"
conferir 'candidatas ficam fora dos buscadores' noindex "$(cabecalho x-robots-tag "$URL/candidatas/ME-1/index.json")"
conferir 'candidata que falta responde 404' 404 "$(codigo "$URL/candidatas/ME-1/fotos/b-1.jpg")"
# A tarefa de verdade carrega dentro do container e responde a uma lista sem pedidos
conferir 'tarefa das candidatas roda no container' '{"pedidos":[],"recusados":0}' \
  "$("$BORDO" compose exec -T publicador node --input-type=module -e "
    import { publishCandidates } from '/repo/servidor/tarefas/candidatas.mjs';
    console.log(JSON.stringify(await publishCandidates({ origin: 'x', targetDir: '/tmp/a', stateDir: '/tmp/b',
      budgetMs: 1000, fetchImpl: async () => Response.json({ pedidos: [] }) })))")"

echo "— Site"
conferir 'sem o pacote, nada quebra' 404 "$(codigo "$URL/")"
versao="$(git -C "$RAIZ" rev-parse HEAD)"
docker run --rm --user 1000:1000 -v "$BORDO_DADOS/publico:/p" -v "$RAIZ/apps/web/public/recommendations:/r:ro" \
  --entrypoint sh bordo-tarefas -c "cd /tmp && mkdir assets && cp -r /r recommendations && echo tela > index.html &&
    echo sw > sw.js && echo js > assets/app-1.js && tar -czf /p/mapas/site-$versao.tar.gz ."
"$BORDO" compose restart publicador >/dev/null 2>&1
for _ in $(seq 30); do [ "$(codigo "$URL/")" = 200 ] && break; sleep 1; done
conferir 'página inicial' tela "$(curl -s "$URL/")"
conferir 'endereço de uma tela abre o app' tela "$(curl -s "$URL/viagens/abc/roteiro")"
conferir 'a página sempre confere se há versão nova' 'private, no-cache' "$(cabecalho cache-control "$URL/viagens/abc/roteiro")"
conferir 'e o aviso de versão nova também' 'private, no-cache' "$(cabecalho cache-control "$URL/sw.js")"
conferir 'programa do app fica guardado' 'public, max-age=31536000, immutable' "$(cabecalho cache-control "$URL/assets/app-1.js")"
conferir 'programa que falta não vira página' 404 "$(codigo "$URL/assets/velho.js")"
conferir 'guia pelo endereço do app' "$esperado" "$(curl -s "$URL/recommendations/HU.json" | sha256sum | cut -d' ' -f1)"

echo "— Viagens surpresa"
api="$URL/api/surpresas"
for _ in $(seq 30); do [ "$(codigo "$api/situacao")" = 200 ] && break; sleep 1; done
casal='{"homeCity":"Recife","homeCode":"REC","tripsPerYear":1,"deadlineDay":10,"currency":"BRL","timeZone":"America/Recife","myName":"Ana","partnerName":"Beto","myMonthly":0,"partnerMonthly":0,"pin":"1234","iAmHost":true}'
chave="$(curl -s -X POST -d "$casal" "$api/espacos" | sed 's/.*"token":"\([^"]*\)".*/\1/')"
surpresa() { curl -s -H "Authorization: Bearer $chave" "$api/estado" | grep -o '"passenger":"Beto"'; }
conferir 'casal criado pelo mesmo endereço do site' '"passenger":"Beto"' "$(surpresa)"
conferir 'sem a chave, nada aparece' 401 "$(codigo "$api/estado")"
conferir 'resposta nunca fica guardada' no-store "$(cabecalho cache-control "$api/situacao")"
conferir 'pedido grande demais é recusado' 413 "$(head -c 6000000 /dev/zero | codigo -X POST --data-binary @- "$api/espacos")"
conferir 'o serviço não enxerga os segredos do servidor' '' \
  "$("$BORDO" compose exec -T surpresas ls /dados/segredos 2>/dev/null || true)"

echo "— O que não pode aparecer"
for caminho in /segredos/senha-backup.txt /../segredos/senha-backup.txt /guias/..%2f..%2fsegredos/senha-backup.txt \
  /estado/backup.json /privado/surpresas/surpresas.db /api /candidatas /candidatas/ /candidatas/ME-1/ /fotos/ /guias/ /mapas/ /offline-maps/; do
  conferir "GET $caminho" 404 "$(codigo --path-as-is "$URL$caminho")"
done
conferir 'gravar é recusado' 405 "$(codigo -X PUT -d x "$URL/guias/HU.json")"
conferir 'publicador não enxerga os segredos' '' "$("$BORDO" compose exec -T publicador ls /dados/segredos 2>/dev/null || true)"

echo "— Cópia de segurança"
printf '[onedrive]\ntype = local\n' | docker run --rm -i --user 1000:1000 -v "$BORDO_DADOS/segredos:/s" \
  --entrypoint sh bordo-tarefas -c 'cat > /s/rclone.conf'
touch "$BORDO_DADOS/publico/fotos/.parcial"
"$BORDO" compose restart surpresas >/dev/null 2>&1
for _ in $(seq 30); do [ "$(codigo "$api/situacao")" = 200 ] && break; sleep 1; done
conferir 'o casal continua lá depois de religar' '"passenger":"Beto"' "$(surpresa)"
"$BORDO" copiar
"$BORDO" copiar
conferir 'nada legível no destino' '' \
  "$(grep -rl 'countries-index\|senha-backup' "$BORDO_DADOS/cache/onedrive-de-mentira" || true)"

echo "— Conferência"
"$BORDO" restaurar | tee "$BORDO_DADOS/saida.txt"
grep -q 'Diferentes dos atuais: 0' "$BORDO_DADOS/saida.txt"
codigo_restaurado="$(find "$BORDO_DADOS/restaurado" -path '*/servidor/bordo' | head -1)"
conferir 'o código volta com o histórico' "$versao" \
  "$(git -c safe.directory='*' -C "$(dirname "$codigo_restaurado")" rev-parse HEAD)"
conferir 'download pela metade fica fora da cópia' '' "$(find "$BORDO_DADOS/restaurado" -name '*.parcial')"
rm "$BORDO_DADOS/publico/fotos/.parcial"

echo "— Servidor perdido: um novo, vazio, no lugar"
resumo() { (cd "$BORDO_DADOS/publico" && find fotos -type f -print0 | sort -z | xargs -0 sha256sum); }
antes="$(resumo)"
senha_antiga="$(cat "$BORDO_DADOS/segredos/senha-backup.txt")"
"$BORDO" compose down >/dev/null 2>&1
rm -rf "$BORDO_DADOS"/{publico,estado,privado,restaurado,cache/restic} "$BORDO_DADOS/segredos/senha-backup.txt"
"$BORDO" instalar >/dev/null 2>&1
if echo 'senha-errada' | "$BORDO" recuperar >/dev/null 2>&1; then echo '✗ aceitou senha errada'; exit 1; fi
echo '✓ senha errada é recusada'
echo "$senha_antiga" >"$BORDO_DADOS/segredos/senha-backup.txt"
if "$BORDO" copiar >"$BORDO_DADOS/saida.txt" 2>&1; then echo '✗ servidor vazio enviou cópia'; exit 1; fi
grep -q 'bordo recuperar' "$BORDO_DADOS/saida.txt"
echo '✓ servidor vazio não passa por cima das cópias antigas'
echo "$senha_antiga" | "$BORDO" recuperar 2>/dev/null
conferir 'fotos voltaram idênticas' "$antes" "$(resumo)"
for _ in $(seq 60); do [ "$(codigo "$foto_url")" = 200 ] && break; sleep 1; done
conferir 'e já são entregues de novo' foto "$(curl -s "$foto_url")"
conferir 'o site voltou junto' tela "$(curl -s "$URL/")"
for _ in $(seq 30); do [ "$(codigo "$api/situacao")" = 200 ] && break; sleep 1; done
conferir 'e a viagem surpresa também' '"passenger":"Beto"' "$(surpresa)"
"$BORDO" copiar

echo "— Túnel em outro container"
ip="$(hostname -I | cut -d' ' -f1)"
conferir 'de início, a rede de casa não alcança' 000 "$(codigo --noproxy '*' "http://$ip:$BORDO_PORTA/guias/HU.json" || true)"
"$BORDO" rede 2>/dev/null
for _ in $(seq 20); do [ "$(codigo --noproxy '*' "http://$ip:$BORDO_PORTA/guias/HU.json" || true)" = 200 ] && break; sleep 1; done
conferir 'depois de `bordo rede`, alcança' 200 "$(codigo --noproxy '*' "http://$ip:$BORDO_PORTA/guias/HU.json")"

echo "— Situação"
"$BORDO" compose restart publicador >/dev/null 2>&1
for _ in $(seq 30); do curl -s "$URL/status.json" | grep -q '"testeDeRestauracao": "20' && break; sleep 1; done
curl -s "$URL/status.json"
curl -s "$URL/status.json" | grep -q '"testeDeRestauracao": "20'
echo "✓ Tudo certo"
