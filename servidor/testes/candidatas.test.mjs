import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { citesPlace, publishCandidates, rankFiles, readRequest } from '../tarefas/candidatas.mjs';
import { listFiles } from '../tarefas/comum.mjs';
import { createWikimedia, SearchBusy } from '../tarefas/wikimedia.mjs';

const NOW = Date.parse('2026-12-28T18:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const PERAST = {
  slug: 'perast-vila',
  nomes: ['Perast', 'Vila de Perast'],
  cidade: 'Perast',
  lat: 42.4866,
  lng: 18.6992,
  raioKm: 5,
  wikipediaTitle: 'Perast',
  wikipediaLang: 'en',
};
const KAMPANA = {
  slug: 'kotor-karampana',
  nomes: ['Karampana'],
  cidade: 'Kotor',
  lat: 42.425,
  lng: 18.771,
  raioKm: 1,
};
const request = (extra = {}) => ({
  id: 'ME-202612281800',
  criadoEm: '2026-12-28T18:00:00Z',
  dias: 5,
  porLugar: 2,
  idiomas: ['en', 'sr'],
  lugares: [PERAST, KAMPANA],
  ...extra,
});

function file(
  name,
  { author = 'Ana', license = 'CC BY-SA 4.0', at, description = '', ...info } = {},
) {
  const dir = `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${name}`;
  return {
    // Como na API de verdade: espaços no título, "_" só nos endereços
    title: `File:${name.replaceAll('_', ' ')}`,
    ...(at ? { coordinates: [{ lat: at[0], lon: at[1] }] } : {}),
    imageinfo: [
      {
        mime: 'image/jpeg',
        width: 3000,
        height: 2000,
        thumburl: `${dir}/960px-${name}?utm_source=x`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}`,
        extmetadata: {
          Artist: { value: `<a href="#">${author}</a>` },
          LicenseShortName: { value: license },
          ImageDescription: { value: description },
        },
        ...info,
      },
    ],
  };
}
const place = (raw) => readRequest(request({ lugares: [raw] }), NOW).places[0];
const names = (files) => files.map((f) => decodeURIComponent(f.source.split('File:')[1]));

test('pedido: recusa o que não confere e limita o prazo', () => {
  assert.equal(readRequest(request(), NOW).expiresAt, NOW + 5 * DAY);
  assert.equal(readRequest(request({ dias: 900 }), NOW).expiresAt, NOW + 14 * DAY);
  assert.equal(readRequest(request({ criadoEm: '2030-01-01' }), NOW).expiresAt, NOW + 5 * DAY);
  for (const bad of [
    { id: '../../segredos' },
    { id: 'ME-a/b' },
    { criadoEm: 'ontem' },
    { lugares: [] },
    { lugares: [{ ...PERAST, slug: '../x' }] },
    { lugares: [{ ...PERAST, lat: undefined }] },
    { lugares: [PERAST, PERAST] },
  ]) {
    assert.equal(readRequest(request(bad), NOW), null, JSON.stringify(bad));
  }
  assert.equal(readRequest(null, NOW), null);
});

test('prova pelo nome: palavra genérica ou só a cidade não bastam', () => {
  const savina = place({ ...KAMPANA, nomes: ['Manastir Savina'], cidade: 'Herceg Novi' });
  assert.ok(citesPlace(savina, 'Savina Monastery, Montenegro.jpg'));
  assert.ok(citesPlace(savina, 'Манастир Савина.jpg'));
  assert.ok(!citesPlace(savina, 'Manastir Ostrog.jpg'));
  const museum = place({ ...KAMPANA, nomes: ['Muzej grada Budve'], cidade: 'Budva' });
  assert.ok(!citesPlace(museum, 'Budva old town.jpg'));
  assert.ok(citesPlace(museum, 'Muzej grada Budva 1.jpg'));
  const solila = place({ ...KAMPANA, nomes: ['Tivatska solila'], cidade: 'Tivat' });
  assert.ok(citesPlace(solila, 'Special Nature Reserve "Solila", Montenegro 01.jpg'));
  assert.ok(!citesPlace(solila, 'Tivat marina.jpg'));
  const oro = place({ ...KAMPANA, nomes: ["Or'O"], cidade: 'Žabljak' });
  assert.ok(!citesPlace(oro, 'Lake or river.jpg'));
});

test('escolha: exige licença livre, autor, distância e prova', () => {
  const near = [42.4866, 18.6995];
  const found = [
    { page: file('Perast_lead.jpg', { at: near }), from: 'artigo' },
    { page: file('Perast_longe.jpg', { at: [43.5, 19.5] }), from: 'categoria' },
    { page: file('Perast_nc.jpg', { license: 'CC BY-NC 2.0' }), from: 'categoria' },
    { page: file('Perast_sem_autor.jpg', { author: '' }), from: 'categoria' },
    { page: file('Perast_map.jpg'), from: 'categoria' },
    { page: file('Perast_pequena.jpg', { width: 300, height: 200 }), from: 'categoria' },
    { page: file('Barco.jpg', { at: near }), from: 'busca' },
    { page: file('Perast_mar.jpg', { author: 'Bia' }), from: 'busca' },
  ];
  const best = rankFiles(place(PERAST), found, 5);
  assert.deepEqual(names(best), ['Perast_lead.jpg', 'Perast_mar.jpg']);
  assert.equal(best[0].photoUrl.includes('?'), false);
  assert.match(best[0].previewUrl, /\/500px-/);
  assert.equal(best[0].photoAuthor, 'Ana');
});

test('escolha: fotos da mesma série ficam para o fim', () => {
  const found = ['Perast_01.jpg', 'Perast_02.jpg', 'Perast_igreja.jpg'].map((n) => ({
    page: file(n),
    from: 'categoria',
  }));
  assert.deepEqual(names(rankFiles(place(PERAST), found, 2)), [
    'Perast_01.jpg',
    'Perast_igreja.jpg',
  ]);
});

test('Wikimedia: espera o que ela pede, desiste do que não melhora e avisa busca ocupada', async () => {
  const waits = [];
  const answers = [
    new Response('', { status: 429, headers: { 'retry-after': '52' } }),
    Response.json({ query: {} }),
    Response.json({ error: { code: 'cirrussearch-too-busy-error' } }),
    Response.json({ error: { code: 'badvalue' } }),
  ];
  let sent;
  const wiki = createWikimedia({
    fetchImpl: async (url, options) => ((sent = options), answers.shift()),
    wait: async (ms) => waits.push(ms),
  });
  await wiki.ask('x.org', {});
  assert.deepEqual(waits, [1500, 52_000, 1500]);
  assert.match(sent.headers['User-Agent'], /https:\/\/github\.com\//);
  await assert.rejects(wiki.ask('x.org', {}), SearchBusy);
  await assert.rejects(wiki.ask('x.org', {}), /badvalue/);
  assert.equal(wiki.requests, 4);
});

/** Wikimedia de mentira: responde pelos parâmetros e conta o que foi pedido. */
function fakeWorld(requests) {
  const world = { requests, asked: [], down: false };
  world.fetchImpl = async (url, options) => {
    if (url === 'pedidos') return Response.json({ pedidos: world.requests });
    if (url.includes('/wikipedia/commons/')) {
      return new Response('foto', { headers: { 'content-type': 'image/jpeg' } });
    }
    const p = Object.fromEntries(options.body);
    world.asked.push({ host: new URL(url).host, ...p });
    if (world.lagged && p.maxlag) return Response.json({ error: { code: 'maxlag' } });
    if (url.includes('wikidata') && world.wikidataDown) return new Response('', { status: 503 });
    if (world.down) return new Response('', { status: 503 });
    const pages = (list) => Response.json({ query: { pages: list } });
    if (p.action === 'wbgetentities') {
      return Response.json({
        entities: {
          Q1: {
            claims: { P373: [{ mainsnak: { datavalue: { value: 'Perast' } } }] },
            sitelinks: { enwiki: {}, srwiki: {}, commonswiki: { title: 'Category:Perast' } },
          },
        },
      });
    }
    if (url.includes('en.wikipedia.org') && p.titles.split('|').includes('Perast')) {
      return pages([
        {
          title: 'Perast',
          fullurl: 'https://en.wikipedia.org/wiki/Perast',
          pageimage: 'Perast_lead.jpg',
          pageprops: { wikibase_item: 'Q1' },
        },
      ]);
    }
    if (p.generator === 'categorymembers')
      return pages([file('Perast_mar.jpg', { author: 'Bia' })]);
    if (p.generator) return Response.json({ error: { code: 'cirrussearch-too-busy-error' } });
    if (p.titles?.startsWith('File:')) return pages([file('Perast_lead.jpg')]);
    return pages([]);
  };
  return world;
}

async function run(world, at = NOW) {
  world.root ??= await mkdtemp(path.join(tmpdir(), 'bordo-'));
  world.time = Math.max(world.time ?? 0, at);
  return publishCandidates({
    origin: 'pedidos',
    targetDir: path.join(world.root, 'candidatas'),
    stateDir: path.join(world.root, 'estado'),
    budgetMs: 30 * 60 * 1000,
    fetchImpl: world.fetchImpl,
    now: () => world.time,
    wait: async (ms) => {
      world.time += ms;
    },
  });
}

test('pedido inteiro: acha, baixa, publica e não repete a busca', async () => {
  const world = fakeWorld([request()]);
  const { pedidos } = await run(world);
  assert.deepEqual(pedidos, [{ id: 'ME-202612281800', situacao: 'pronto', lugares: 2, fotos: 2 }]);
  const dir = path.join(world.root, 'candidatas/ME-202612281800');
  const index = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'));
  assert.equal(index.situacao, 'pronto');
  assert.deepEqual(names(index.lugares['perast-vila'].candidatas), [
    'Perast_lead.jpg',
    'Perast_mar.jpg',
  ]);
  assert.equal(index.lugares['perast-vila'].sitelinks, 2);
  assert.deepEqual(index.lugares['kotor-karampana'].candidatas, []);
  assert.deepEqual((await listFiles(path.join(dir, 'fotos'))).sort(), [
    'perast-vila-1.jpg',
    'perast-vila-2.jpg',
  ]);
  const count = world.asked.length;
  assert.equal(index.consultas, count);
  await run(world);
  assert.equal(world.asked.length, count, 'pedido pronto não consulta de novo');
});

test('pedido: depois de uma queda, continua; vencido ou retirado, some do ar', async () => {
  const world = fakeWorld([request(), { id: '../x' }]);
  world.down = true;
  await assert.rejects(run(world), /não respondeu/);
  const index = path.join(world.root, 'candidatas/ME-202612281800/index.json');
  assert.match(JSON.parse(await readFile(index, 'utf8')).avisos[0], /wikipedia\.org.*HTTP 503/);
  world.down = false;
  assert.equal((await run(world)).recusados, 1);
  const dirs = [path.join(world.root, 'candidatas'), path.join(world.root, 'estado')];
  assert.ok((await listFiles(dirs[0])).length > 0);
  await run(world, NOW + 6 * DAY);
  for (const dir of dirs) assert.deepEqual(await listFiles(dir), []);
});

test('pedido: site atrasado ou Wikidata fora do ar não impedem o resultado', async () => {
  const lagged = fakeWorld([request()]);
  lagged.lagged = true;
  assert.equal((await run(lagged)).pedidos[0].situacao, 'pronto');

  const partial = fakeWorld([request()]);
  partial.wikidataDown = true;
  assert.equal((await run(partial)).pedidos[0].situacao, 'pronto');
  const file = path.join(partial.root, 'candidatas/ME-202612281800/index.json');
  const index = JSON.parse(await readFile(file, 'utf8'));
  assert.match(index.avisos[0], /wikidata/);
  assert.equal(index.lugares['perast-vila'].sitelinks, null);
  assert.equal(names(index.lugares['perast-vila'].candidatas)[0], 'Perast_lead.jpg');
});
