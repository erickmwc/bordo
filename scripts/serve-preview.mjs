#!/usr/bin/env node
/**
 * Servidor unificado de prévia/produção do Bordo:
 * - Serve o app compilado (apps/web/dist, incluindo PWA Service Worker)
 * - Encaminha /pb/* -> PocketBase (127.0.0.1:8090)
 * - Encaminha /tiles/* -> services/tiles (127.0.0.1:8787)
 */
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../apps/web/dist');
const PORT = Number(process.env.PREVIEW_PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.pbf': 'application/x-protobuf',
};

function proxyRequest(req, res, targetPort, prefix) {
  const targetPath = (req.url || '/').slice(prefix.length) || '/';
  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: targetPort,
      path: targetPath,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${targetPort}` },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Serviço interno indisponível', detail: err.message }));
  });

  req.pipe(proxyReq);
}

const server = http.createServer((req, res) => {
  const urlStr = req.url || '/';

  if (urlStr === '/pb' || urlStr.startsWith('/pb/')) {
    return proxyRequest(req, res, 8090, '/pb');
  }
  if (urlStr === '/tiles' || urlStr.startsWith('/tiles/')) {
    return proxyRequest(req, res, 8787, '/tiles');
  }

  const pathname = decodeURIComponent(urlStr.split('?')[0] || '/');
  let filePath = path.join(DIST_DIR, pathname === '/' ? 'index.html' : pathname);

  // Evitar path traversal e aplicar fallback SPA para rotas React Router
  if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' || filePath.endsWith('sw.js') ? 'no-cache' : 'public, max-age=31536000',
  });
  createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[bordo-preview] App + /pb + /tiles ouvindo em http://0.0.0.0:${PORT}`);
});
