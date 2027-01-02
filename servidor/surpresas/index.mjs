/**
 * Serviço das viagens surpresa: o único pedaço do Bordo que precisa de servidor, porque é ele que
 * segura o segredo até a hora marcada. Sem nenhuma peça de fora: só o Node.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, createApi } from './api.mjs';
import { openStore } from './banco.mjs';
import { createLimiter } from './limites.mjs';

const PREFIX = '/api/surpresas';
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const HERE = path.dirname(fileURLToPath(import.meta.url));

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new ApiError(413, 'grandeDemais'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => {
      if (size === 0) return resolve({});
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error('forma');
        resolve(body);
      } catch {
        reject(new ApiError(400, 'pedidoInvalido'));
      }
    });
  });
}

/** `testClock`: só nos testes, deixa o relógio do serviço andar para a frente. */
export function createService({ dir, testClock = false, limiter = createLimiter() }) {
  const store = openStore(dir);
  let offset = 0;
  const handle = createApi(store, { clock: () => Date.now() + offset, limiter });

  const server = createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        // O segredo não pode ficar guardado no caminho nem no navegador
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        // O APK e a reserva no GitHub usam outro endereço. Não há cookie: a chave vai no cabeçalho
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Bordo-Pasta',
        'Access-Control-Max-Age': '86400',
      });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    try {
      if (req.method === 'OPTIONS') return send(204);
      const { pathname } = new URL(req.url, 'http://bordo');
      if (!pathname.startsWith(`${PREFIX}/`)) return send(404, { erro: 'naoEncontrado' });
      const route = pathname.slice(PREFIX.length);
      if (route === '/situacao') return send(200, { ok: true });
      const address = req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress;
      if (!limiter.take('request', address)) throw new ApiError(429, 'muitosPedidos');
      const body = req.method === 'GET' ? {} : await readBody(req);
      if (testClock && route === '/teste/relogio') {
        offset = body.reset ? 0 : offset + body.ms;
        return send(200, { now: Date.now() + offset });
      }
      return send(200, handle({
        ...{ method: req.method, path: route, body, address },
        token: /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1],
        dossierToken: req.headers['x-bordo-pasta'],
      }));
    } catch (err) {
      if (err instanceof ApiError) return send(err.status, { erro: err.code, ...err.details });
      console.error(`✗ ${req.method}: ${err.stack ?? err}`);
      return send(500, { erro: 'falhaNoServidor' });
    }
  });
  return { server, store };
}

/** Impressão digital do próprio código, para saber quando uma versão nova chegou. */
function codeDigest() {
  const hash = createHash('sha256');
  for (const name of readdirSync(HERE).sort()) hash.update(name).update(readFileSync(path.join(HERE, name)));
  return hash.digest('hex');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.env.SURPRESAS_DADOS || '/dados/surpresas';
  const { server, store } = createService({ dir, testClock: process.env.SURPRESAS_TESTE === '1' });
  const stop = () => {
    server.close();
    server.closeAllConnections();
    store.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  const backUp = () => {
    try {
      store.backUp();
    } catch (err) {
      console.error(`✗ Cópia das viagens surpresa: ${err.message}`);
    }
  };
  backUp();
  setInterval(backUp, 3_600_000);

  // O `bordo atualizar` troca os arquivos sem recriar este container: ao notar, sai, e o Docker
  // o liga de novo já com o código novo
  const started = codeDigest();
  setInterval(() => {
    try {
      if (codeDigest() !== started) stop();
    } catch {
      // Arquivos no meio da troca: confere de novo no próximo minuto
    }
  }, 60_000);

  server.listen(Number(process.env.SURPRESAS_PORTA || 8090), process.env.SURPRESAS_ENDERECO || '0.0.0.0', () => {
    console.log('✓ Viagens surpresa no ar');
  });
}
