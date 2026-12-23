#!/usr/bin/env node
/**
 * Gera um arquivo HTML único e autocontido
 * para abrir o aplicativo Bordo diretamente no navegador ou no painel de artefatos
 * sem precisar de servidor local.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Um arquivo só não pode buscar as telas separadas: compila tudo em um único JavaScript, à parte
// de `apps/web/dist`.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(__dirname, '../apps/web');
const DIST = path.join(WEB, 'dist-standalone');
const OUT = process.argv[2] || path.join(WEB, 'dist/bordo-standalone.html');

execFileSync('pnpm', ['exec', 'vite', 'build', '--outDir', DIST, '--emptyOutDir'], {
  cwd: WEB,
  stdio: 'inherit',
  env: { ...process.env, BORDO_SINGLE_FILE: '1', VITE_BASE_PATH: '/' },
});

const indexHtml = readFileSync(path.join(DIST, 'index.html'), 'utf-8');
const cssMatch = indexHtml.match(/href="(\/assets\/[^"]+\.css)"/);
const jsMatch = indexHtml.match(/src="(\/assets\/[^"]+\.js)"/);

if (!cssMatch?.[1] || !jsMatch?.[1]) {
  throw new Error('Não encontrei os arquivos CSS/JS compilados em apps/web/dist/index.html');
}

let css = readFileSync(path.join(DIST, cssMatch[1].replace(/^\//, '')), 'utf-8');
// Embutir as 2 fontes principais (Fraunces Latin + Inter Latin) em base64 e remover demais URLs relativas
css = css.replace(/url\(\/assets\/([^)]+\.woff2)\)/g, (full, fileName) => {
  if (fileName.includes('latin-wght-normal')) {
    const fontPath = path.join(DIST, 'assets', fileName);
    const b64 = readFileSync(fontPath).toString('base64');
    return `url(data:font/woff2;base64,${b64})`;
  }
  return 'url(data:font/woff2;base64,)';
});

const js = readFileSync(path.join(DIST, jsMatch[1].replace(/^\//, '')), 'utf-8');
// Evitar fechamento acidental de </script> dentro do bundle JS
const safeJs = js.replace(/<\/script>/gi, '<\\/script>');

const standaloneHtml = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Bordo — Caderno de Viagens (Prévia Interativa)</title>
    <style>${css}</style>
    <script>window.__BORDO_STANDALONE__ = true;</script>
  </head>
  <body class="bg-paper text-ink antialiased selection:bg-terracotta/20">
    <div id="root"></div>
    <script type="module">${safeJs}</script>
  </body>
</html>
`;

rmSync(DIST, { recursive: true, force: true });
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, standaloneHtml, 'utf-8');
console.log(`Arquivo HTML autocontido gerado em ${OUT} (${(standaloneHtml.length / 1024 / 1024).toFixed(2)} MB)`);
