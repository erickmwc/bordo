import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { mirroredPhotoUrl } from '../../packages/core/src/photos/mirror.ts';
import { backupIsDue, testIsDue } from '../tarefas/agenda.mjs';
import { listFiles } from '../tarefas/comum.mjs';
import { collectPhotos, downloadPhotos, photoPath } from '../tarefas/fotos.mjs';
import { publishGuides, readGuides } from '../tarefas/guias.mjs';
import { mapsAreDue, publishMaps } from '../tarefas/mapas.mjs';
import { publishSite } from '../tarefas/site.mjs';

const REAL_GUIDES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../apps/web/public/recommendations',
);
const tempDir = () => mkdtemp(path.join(tmpdir(), 'bordo-'));
const COMMONS = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44';

test('caminho da foto: sai do endereço, sem a parte de estatística', () => {
  assert.equal(
    photoPath(`${COMMONS}/%C3%81gua.JPG/960px-%C3%81gua.JPG?utm_source=x`),
    'commons/thumb/4/44/Água.JPG/960px-Água.JPG',
  );
});

test('caminho da foto: recusa capas protegidas, outros sites e nomes que saem da pasta', () => {
  for (const url of [
    'https://upload.wikimedia.org/wikipedia/en/d/db/Poster.jpg',
    'https://covers.openlibrary.org/b/id/1-M.jpg',
    'http://upload.wikimedia.org/wikipedia/commons/a/ab/A.jpg',
    'https://upload.wikimedia.org.exemplo.com/wikipedia/commons/a/ab/A.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/..%2F..%2Fsegredos/A.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/a//A.jpg',
    'https://upload.wikimedia.org/wikipedia/commons/%E0%A4%A',
    'não é endereço',
  ]) {
    assert.equal(photoPath(url), null, url);
  }
});

test('guias reais: toda foto do Commons tem caminho próprio', async () => {
  const guides = await readGuides(REAL_GUIDES);
  const urls = new Set(
    guides.flatMap((g) => [
      ...g.places.map((p) => p.photoUrl),
      ...(g.overview.culturalMedia ?? []).map((m) => m.coverUrl),
    ]),
  );
  const commons = [...urls].filter((u) => u?.includes('/wikipedia/commons/'));
  assert.ok(commons.length > 3000);
  assert.deepEqual(commons.filter((u) => !photoPath(u)), []);
  assert.equal(collectPhotos(guides).size, new Set(commons.map((u) => new URL(u).pathname)).size);
});

const image = () => new Response('imagem', { headers: { 'content-type': 'image/jpeg' } });
const refusal = () => new Response('', { status: 429, headers: { 'retry-after': '10' } });

/** Relógio de mentira: `wait` anda o tempo na hora. */
async function photosFixture(names) {
  const dir = path.join(await tempDir(), 'fotos');
  const clock = { time: 1_000_000, waits: [] };
  const options = {
    photos: new Map(names.map((n) => [`commons/a/${n}.jpg`, `https://exemplo/${n}.jpg`])),
    dir,
    stateFile: path.join(dir, '../estado.json'),
    budgetMs: 60 * 60 * 1000,
    now: () => clock.time,
    wait: async (ms) => {
      clock.waits.push(ms);
      clock.time += ms;
    },
  };
  return { dir, clock, options };
}

test('fotos: baixa só o que falta e não repete', async () => {
  const { dir, options } = await photosFixture(['um', 'dois']);
  const asked = [];
  const fetchImpl = async (url) => (asked.push(url), image());
  const first = await downloadPhotos({ ...options, fetchImpl });
  assert.deepEqual(first, { total: 2, salvas: 2, comProblema: 0, downloaded: 2 });
  assert.equal(await readFile(path.join(dir, 'commons/a/um.jpg'), 'utf8'), 'imagem');
  await downloadPhotos({ ...options, fetchImpl });
  assert.equal(asked.length, 2);
});

test('fotos: espera o que a Wikimedia pede e segue em frente', async () => {
  const { clock, options } = await photosFixture(['um', 'dois']);
  const answers = [refusal(), image()];
  const result = await downloadPhotos({ ...options, fetchImpl: async () => answers.shift() });
  assert.equal(result.salvas, 1);
  assert.equal(clock.waits[0], 10_000);
});

test('fotos: recusas seguidas fazem uma pausa de uma hora, e depois continua', async () => {
  const { clock, options } = await photosFixture('abcdefgh'.split(''));
  let calls = 0;
  const refuse = async () => ((calls += 1), refusal());
  await downloadPhotos({ ...options, fetchImpl: refuse });
  assert.equal(calls, 5);
  await downloadPhotos({ ...options, fetchImpl: refuse });
  assert.equal(calls, 5, 'não insiste durante a pausa');
  clock.time += 61 * 60 * 1000;
  assert.equal((await downloadPhotos({ ...options, fetchImpl: async () => image() })).salvas, 8);
});

test('fotos: página de erro não vira foto, e só é tentada de novo depois de uma semana', async () => {
  const { dir, clock, options } = await photosFixture(['um']);
  let calls = 0;
  const html = async () => (
    (calls += 1), new Response('<html>', { headers: { 'content-type': 'text/html' } })
  );
  assert.equal((await downloadPhotos({ ...options, fetchImpl: html })).comProblema, 1);
  assert.deepEqual(await listFiles(dir), []);
  await downloadPhotos({ ...options, fetchImpl: html });
  assert.equal(calls, 1);
  clock.time += 8 * 24 * 60 * 60 * 1000;
  assert.equal((await downloadPhotos({ ...options, fetchImpl: async () => image() })).comProblema, 0);
});

async function guidesFixture(content, hash) {
  const root = await tempDir();
  const source = path.join(root, 'origem');
  await mkdir(source);
  await writeFile(path.join(source, 'HU.json'), content);
  const contentHash = hash ?? createHash('sha256').update(content).digest('hex');
  await writeFile(
    path.join(source, 'countries-index.json'),
    JSON.stringify({ countries: [{ code: 'HU', placesCount: 3, contentHash }] }),
  );
  return { source, target: path.join(root, 'guias') };
}

test('guias: publica, e não refaz quando nada mudou', async () => {
  const { source, target } = await guidesFixture('{"places":[]}');
  assert.deepEqual(await publishGuides(source, target), { guias: 1, lugares: 3, changed: true });
  assert.equal((await publishGuides(source, target)).changed, false);
  assert.deepEqual((await listFiles(target)).sort(), ['HU.json', 'countries-index.json']);
});

test('guias: um guia que não confere mantém a versão anterior no ar', async () => {
  const good = await guidesFixture('{"places":[]}');
  await publishGuides(good.source, good.target);
  const bad = await guidesFixture('{"places":[1]}', 'assinatura-errada');
  await assert.rejects(publishGuides(bad.source, good.target), /HU não confere/);
  assert.equal(await readFile(path.join(good.target, 'HU.json'), 'utf8'), '{"places":[]}');
});

test('mapas: refaz na virada do mês ou com cidade nova, no máximo uma vez por dia', () => {
  const day = 24 * 60 * 60 * 1000;
  const wanted = { month: '2027-01', cities: 'a' };
  assert.equal(mapsAreDue({}, wanted, day), true);
  assert.equal(mapsAreDue({ ...wanted, triedAt: 0 }, wanted, 90 * day), false);
  assert.equal(mapsAreDue({ ...wanted, month: '2026-12', triedAt: 0 }, wanted, day), true);
  assert.equal(mapsAreDue({ ...wanted, cities: 'b', triedAt: 0 }, wanted, day / 2), false);
});

test('mapas: depois de uma falha, a situação continua acusando o problema', async () => {
  const dir = await tempDir();
  const options = {
    repo: path.resolve(REAL_GUIDES, '../../../..'),
    targetDir: path.join(dir, 'mapas'),
    stateFile: path.join(dir, 'mapas.json'),
  };
  process.env.MAPAS_ORIGEM = path.join(dir, 'origem-que-nao-existe.pmtiles');
  process.env.MAPAS_SOMENTE = 'rs-zajecar';
  await assert.rejects(publishMaps(options));
  assert.equal((await publishMaps(options)).ok, false);
});

test('agenda: uma cópia por dia depois das 3h, um teste por mês', () => {
  const at = (day, hour) => new Date(2027, 0, day, hour);
  assert.equal(backupIsDue(undefined, at(1, 0)), true);
  assert.equal(backupIsDue(at(1, 3).toISOString(), at(1, 23)), false);
  assert.equal(backupIsDue(at(1, 3).toISOString(), at(2, 2)), false);
  assert.equal(backupIsDue(at(1, 3).toISOString(), at(2, 14)), true);
  assert.equal(testIsDue(at(1, 3).toISOString(), at(31, 3)), false);
  assert.equal(testIsDue(at(1, 3).toISOString(), new Date(2028, 0, 1)), true);
});

test('foto: o app pede exatamente o caminho em que o servidor a guarda', async () => {
  for (const [saved, url] of collectPhotos(await readGuides(REAL_GUIDES))) {
    assert.equal(decodeURIComponent(mirroredPhotoUrl(url, '/fotos')), `/fotos/${saved}`);
  }
});

const VERSION = 'a'.repeat(40);
async function sitePackage(files) {
  const dir = await tempDir();
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), text);
  }
  const { stdout } = await promisify(execFile)('tar', ['-czf', '-', '-C', dir, '.'], {
    encoding: 'buffer',
  });
  return stdout;
}

test('site: publica a versão certa, não baixa de novo e recusa pacote com defeito', async () => {
  const dir = await tempDir();
  const target = path.join(dir, 'site');
  const good = await sitePackage({
    'index.html': 'tela',
    'sw.js': '',
    'recommendations/countries-index.json': '{}',
  });
  const incomplete = await sitePackage({ 'index.html': 'quebrado' });
  const asked = [];
  const publish = (version, response) =>
    publishSite({
      version,
      origin: 'https://exemplo/',
      targetDir: target,
      stateFile: path.join(dir, 'site.json'),
      fetchImpl: async (url) => {
        asked.push(url);
        return response;
      },
    });

  assert.equal((await publish(VERSION, new Response(good))).changed, true);
  assert.equal((await publish(VERSION, new Response(good))).changed, false);
  assert.deepEqual(asked, [`https://exemplo/site-${VERSION}.tar.gz`]);

  const next = 'b'.repeat(40);
  await assert.rejects(publish(next, new Response('', { status: 404 })), /404/);
  await assert.rejects(publish(next, new Response(good.subarray(0, 60))));
  await assert.rejects(publish(next, new Response(incomplete)), /incompleto/);
  await assert.rejects(publish('../x', new Response(good)), /desconhecida/);
  assert.equal(await readFile(path.join(target, 'index.html'), 'utf8'), 'tela');
  assert.deepEqual((await listFiles(dir)).filter((f) => f.endsWith('.parcial')), []);
});
