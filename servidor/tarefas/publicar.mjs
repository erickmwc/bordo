/**
 * Uma volta do publicador: site, guias, fotos candidatas, mapas e fotos, para /dados/publico.
 * Cada parte falha sozinha, e o resultado sai em `status.json`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { publishCandidates } from './candidatas.mjs';
import { PUBLIC, readJson, REPO, STATE, writeJson } from './comum.mjs';
import { collectPhotos, downloadPhotos } from './fotos.mjs';
import { publishGuides, readGuides } from './guias.mjs';
import { freeBytes, publishMaps } from './mapas.mjs';
import { publishSite } from './site.mjs';

const PHOTOS_BUDGET_MS = 20 * 60 * 1000;
const CANDIDATES_BUDGET_MS = 30 * 60 * 1000;
const GUIDES_SOURCE = path.join(REPO, 'apps/web/public/recommendations');
const SITE_ORIGIN =
  process.env.SITE_ORIGEM || 'https://github.com/erickmwc/bordo/releases/download/site';
/** Direto da main: um pedido de fotos não precisa esperar os testes, porque é conferido aqui */
const REQUESTS_ORIGIN =
  process.env.PEDIDOS_ORIGEM ||
  'https://raw.githubusercontent.com/erickmwc/bordo/main/data/pedidos-fotos.json';
const STATUS_FILE = path.join(PUBLIC, 'status.json');

// Para testes e manutenção: BORDO_PULAR=fotos,mapas
const skipped = new Set((process.env.BORDO_PULAR ?? '').split(',').filter(Boolean));
const status = await readJson(STATUS_FILE, {});

const readVersion = async () =>
  (await readFile(path.join(STATE, 'versao.txt'), 'utf8').catch(() => '')).trim();

async function writeStatus() {
  const backup = await readJson(path.join(STATE, 'backup.json'), {});
  await writeJson(STATUS_FILE, {
    ...status,
    atualizadoEm: new Date().toISOString(),
    versao: (await readVersion()).slice(0, 7) || null,
    espacoLivreGb: Number(((await freeBytes(PUBLIC)) / 1024 ** 3).toFixed(1)),
    // Só datas e contagens: esta página é pública
    backup: { ultimo: backup.lastSuccessAt ?? null, testeDeRestauracao: backup.lastTestAt ?? null },
  });
}

async function step(name, work) {
  if (!skipped.has(name)) {
    try {
      status[name] = { ok: true, ...(await work()) };
    } catch (err) {
      console.error(`✗ ${name}: ${err.stderr?.trim() || err.message}`);
      status[name] = { ...status[name], ok: false };
      process.exitCode = 1;
    }
  }
  await writeStatus();
}

await step('site', async () => {
  const { changed, ...summary } = await publishSite({
    version: await readVersion(),
    origin: SITE_ORIGIN,
    targetDir: path.join(PUBLIC, 'site'),
    stateFile: path.join(STATE, 'site.json'),
  });
  if (changed) console.log(`✓ Site publicado: versão ${summary.versao}`);
  return summary;
});

await step('guias', async () => {
  const { changed, ...summary } = await publishGuides(GUIDES_SOURCE, path.join(PUBLIC, 'guias'));
  if (changed) console.log(`✓ Guias publicados: ${summary.guias} (${summary.lugares} lugares)`);
  return summary;
});

// Antes dos mapas, que podem levar mais de uma hora: há alguém esperando estas fotos
await step('candidatas', () =>
  publishCandidates({
    origin: REQUESTS_ORIGIN,
    targetDir: path.join(PUBLIC, 'candidatas'),
    stateDir: path.join(STATE, 'candidatas'),
    budgetMs: CANDIDATES_BUDGET_MS,
  }),
);

await step('mapas', () =>
  publishMaps({
    repo: REPO,
    targetDir: path.join(PUBLIC, 'mapas'),
    stateFile: path.join(STATE, 'mapas.json'),
  }),
);

await step('fotos', async () => {
  const { downloaded, ...summary } = await downloadPhotos({
    photos: collectPhotos(await readGuides(path.join(PUBLIC, 'guias'))),
    dir: path.join(PUBLIC, 'fotos'),
    stateFile: path.join(STATE, 'fotos.json'),
    budgetMs: PHOTOS_BUDGET_MS,
  });
  if (downloaded > 0) console.log(`✓ Fotos: +${downloaded}, ${summary.salvas} de ${summary.total}`);
  return summary;
});
