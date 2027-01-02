#!/usr/bin/env node
/**
 * Busca ampla de fotos para os lugares que ficaram sem: usa outros nomes de cada lugar (em inglês,
 * esloveno, alemão ou italiano), as categorias do Commons, os artigos da Wikipédia e a vizinhança.
 * Só junta candidatas e monta as folhas: a escolha é feita olhando, uma a uma.
 *
 *   FATIA=0/4 node scripts/coleta/fotos-ampla.mjs SI
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { citesPlace, readFile } from '../../servidor/tarefas/candidatas.mjs';
import { USER_AGENT } from '../../servidor/tarefas/fotos.mjs';
import { SearchBusy, createWikimedia, inBatches } from '../../servidor/tarefas/wikimedia.mjs';
import { ROOT, distanciaM, gravarJson, lerJson } from './comum.mjs';
import { nomeDoArquivo } from './escolher-fotos.mjs';
import { folha } from './navegador.mjs';

const COMMONS = 'commons.wikimedia.org';
const QUANTAS = 8;
const COMIDA = new Set(['restaurant', 'cafe', 'nightlife']);
const ESPALHADO = new Set(['experience', 'park', 'scenic_drive', 'viewpoint']);
const FRACA =
  /\b(postcard|razglednica|portrait|sign|fingerpost|crucifix|shrine|plaque|spominska|1[89]\d\d|document|drawing|engraving|lithograph)\b/i;
const ARQUIVO = {
  prop: 'imageinfo|coordinates',
  iiprop: 'url|extmetadata|size|mime',
  iiurlwidth: '960',
  iiextmetadatafilter: 'Artist|Credit|LicenseShortName|UsageTerms|ImageDescription|Assessments',
  colimit: 'max',
};

const pais = process.argv[2];
if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais ?? '')) throw new Error('Informe o código do país');
const [parte, partes] = (process.env.FATIA ?? '0/1').split('/').map(Number);
const pasta = path.join(ROOT, 'data/coleta', pais, 'fotos');
const registro = lerJson(path.join(ROOT, 'data/countries', pais, 'photos.json')).places;
const lugares = lerJson(path.join(pasta, 'busca-ampla.json'))
  .filter((l) => !registro[l.slug]?.photoUrl)
  .filter((_, i) => i % partes === parte);
const usadas = new Set(
  Object.values(registro).filter((f) => f?.photoUrl).map((f) => nomeDoArquivo(f.source)),
);
// Recusadas numa rodada anterior: não voltam às folhas
const arquivoVistas = path.join(pasta, 'ja-vistas.json');
if (fs.existsSync(arquivoVistas)) lerJson(arquivoVistas).forEach((f) => usadas.add(nomeDoArquivo(f)));
const wiki = createWikimedia({ intervalMs: 1000 });
const avisos = [];

let falhas = 0;

/** Uma consulta que falha não derruba as outras; busca ocupada é repetida com pausas crescentes. */
async function insistir(consulta, vazio) {
  for (let vez = 1; ; vez++) {
    try {
      return await consulta();
    } catch (err) {
      if (err instanceof SearchBusy && vez < 6) {
        await sleep(8000 * vez);
        continue;
      }
      falhas += 1;
      avisos.push(err.message);
      return vazio;
    }
  }
}

const paginas = (host, params) =>
  insistir(async () => (await wiki.pages(host, params)).pages, []);

/** Foto e categoria do item da Wikidata com esse nome, se ele ficar perto do lugar. */
async function daWikidata(lugar, nome) {
  const perguntar = (params) => insistir(() => wiki.ask('www.wikidata.org', params), {});
  const ids = new Set();
  for (const language of ['sl', 'en']) {
    const r = await perguntar({ action: 'wbsearchentities', search: nome, language, limit: '5' });
    for (const x of r.search ?? []) ids.add(x.id);
  }
  if (ids.size === 0) return [];
  const { entities } = await perguntar({
    action: 'wbgetentities',
    ids: [...ids].join('|'),
    props: 'claims',
  });
  const saida = [];
  for (const e of Object.values(entities ?? {})) {
    const valor = (p) => e.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
    const c = valor('P625');
    if (!c || distanciaM(lugar, { lat: c.latitude, lng: c.longitude }) > 3000) continue;
    if (valor('P18')) {
      saida.push(...(await paginas(COMMONS, { titles: `File:${valor('P18')}`, ...ARQUIVO })));
    }
    if (valor('P373')) saida.push(...(await naCategoria(`Category:${valor('P373')}`)));
  }
  return saida;
}

const naCategoria = (nome) =>
  paginas(COMMONS, {
    generator: 'categorymembers',
    gcmtitle: nome,
    gcmtype: 'file',
    gcmlimit: '40',
    ...ARQUIVO,
  });

async function dosArtigos(lugar) {
  const arquivos = new Set();
  let url = null;
  for (const lang of ['sl', 'en', 'de', 'it']) {
    const achados = await paginas(`${lang}.wikipedia.org`, {
      generator: 'search',
      gsrsearch: lugar.local,
      gsrlimit: '5',
      prop: 'coordinates|pageimages|images|info',
      piprop: 'name',
      imlimit: '100',
      inprop: 'url',
      colimit: 'max',
    });
    for (const p of achados) {
      const c = p.coordinates?.[0];
      const perto = c && distanciaM(lugar, { lat: c.lat, lng: c.lon }) < 1500;
      if (!perto || !citesPlace({ names: [lugar.local], city: lugar.cidade }, p.title)) continue;
      url ??= p.fullurl;
      if (p.pageimage) arquivos.add(`File:${p.pageimage.replaceAll('_', ' ')}`);
      for (const i of p.images ?? []) arquivos.add(i.title.replace(/^[^:]+:/, 'File:'));
    }
  }
  const saida = [];
  for (const lote of inBatches([...arquivos].slice(0, 50))) {
    saida.push(...(await paginas(COMMONS, { titles: lote.join('|'), ...ARQUIVO })));
  }
  return { url, arquivos: saida };
}

async function procurar(lugar) {
  const comida = COMIDA.has(lugar.categoria);
  const achadas = [];
  const juntar = (lista, origem) => lista.forEach((page) => achadas.push({ page, origem }));
  const buscas = [...new Set([comida ? `${lugar.local} ${lugar.cidade}` : lugar.local, ...lugar.buscas])];
  let artigo = null;
  if (!comida) {
    const r = await dosArtigos(lugar);
    artigo = r.url;
    juntar(r.arquivos, 'artigo');
  }
  for (const q of comida ? [] : buscas.slice(0, 4)) juntar(await daWikidata(lugar, q), 'artigo');
  for (const q of buscas) {
    if (!comida || lugar.buscas.includes(q)) {
      const cats = await paginas(COMMONS, {
        generator: 'search',
        gsrnamespace: '14',
        gsrsearch: q,
        gsrlimit: '4',
        prop: 'info',
      });
      for (const c of cats) juntar(await naCategoria(c.title), 'categoria');
    }
    juntar(
      await paginas(COMMONS, {
        generator: 'search',
        gsrnamespace: '6',
        gsrsearch: `${q} filetype:bitmap`,
        gsrlimit: '40',
        ...ARQUIVO,
      }),
      'busca',
    );
  }
  juntar(
    await paginas(COMMONS, {
      generator: 'geosearch',
      ggscoord: `${lugar.lat}|${lugar.lng}`,
      ggsnamespace: '6',
      ggsradius: comida ? '60' : '250',
      ggslimit: '40',
      ...ARQUIVO,
    }),
    'perto',
  );

  const raio = comida ? 0.4 : ESPALHADO.has(lugar.categoria) ? 15 : 3;
  const vistas = new Set();
  const notas = [];
  for (const { page, origem } of achadas) {
    const f = readFile(page);
    if (!f || vistas.has(f.name) || usadas.has(nomeDoArquivo(f.source))) continue;
    vistas.add(f.name);
    const km = f.position ? distanciaM(lugar, f.position) / 1000 : null;
    if (km !== null && km > raio) continue;
    const cita = citesPlace(
      { names: [lugar.local, ...lugar.buscas], city: lugar.cidade },
      `${f.name} ${f.description}`,
    );
    const nota =
      { artigo: 4, categoria: 2, busca: 2, perto: 0 }[origem] +
      (cita ? 4 : 0) +
      (km === null ? 0 : km < 0.15 ? 3 : 1) +
      (f.awarded ? 2 : 0) +
      (f.ratio >= 1.2 && f.ratio <= 1.9 ? 1 : 0) +
      (FRACA.test(f.name) ? -5 : 0);
    notas.push({ f, origem, km, cita, nota });
  }
  notas.sort((a, b) => b.nota - a.nota);
  // Primeiro uma de cada série, para as folhas mostrarem variedade
  const series = new Map();
  const ordem = notas.map((n) => {
    const chave = `${n.f.author} ${n.f.name.replace(/\.\w+$/, '').replace(/[\d\W_]+/g, '')}`;
    series.set(chave, (series.get(chave) ?? 0) + 1);
    return { ...n, nota: n.nota - 3 * (series.get(chave) - 1) };
  });
  ordem.sort((a, b) => b.nota - a.nota);
  return {
    wikipediaUrl: artigo,
    sitelinks: null,
    falhas,
    candidatas: ordem.slice(0, QUANTAS).map(({ f, origem, km, cita }) => ({
      photoUrl: f.photoUrl,
      previewUrl: f.previewUrl,
      photoAuthor: f.author,
      photoLicense: f.license,
      source: f.source,
      descricao: f.description,
      origem,
      citaOLugar: cita,
      distanciaKm: km === null ? null : Number(km.toFixed(2)),
    })),
  };
}

async function baixar(url) {
  const arquivo = path.join(ROOT, 'cache/fotos', pais, 'ampla', `${createHash('sha1').update(url).digest('hex')}.jpg`);
  if (fs.existsSync(arquivo)) return arquivo;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, Buffer.from(await res.arrayBuffer()));
    await sleep(500);
    return arquivo;
  } catch {
    return null;
  }
}

const destino = path.join(pasta, `ampla-${parte}`);
const saida = {};
const limite = Date.now() + 110 * 60_000;
for (const lugar of lugares) {
  if (Date.now() > limite) {
    avisos.push(`Tempo acabou em ${lugar.slug}`);
    break;
  }
  falhas = 0;
  saida[lugar.slug] = await procurar(lugar);
  gravarJson(path.join(destino, 'candidatas.json'), saida);
}
const linhas = Object.keys(saida).filter((s) => saida[s].candidatas.length > 0);
for (let n = 0; n * 8 < linhas.length; n++) {
  const quadros = [];
  for (const slug of linhas.slice(n * 8, (n + 1) * 8)) {
    for (let k = 0; k < QUANTAS; k++) {
      const c = saida[slug].candidatas[k];
      quadros.push({ legenda: c ? `${k + 1} ${slug}` : '', arquivo: c ? await baixar(c.previewUrl) : null });
    }
  }
  folha(quadros, path.join(destino, `folha-${String(n + 1).padStart(2, '0')}.jpg`), {
    colunas: QUANTAS,
    largura: 190,
    altura: 140,
  });
}
const resumo = { lugares: Object.keys(saida).length, comCandidata: linhas.length, consultas: wiki.requests, avisos: [...new Set(avisos)] };
gravarJson(path.join(destino, 'resumo.json'), resumo);
console.log(JSON.stringify(resumo));
