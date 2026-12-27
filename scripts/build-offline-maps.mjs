#!/usr/bin/env node
/**
 * Prepara os mapas offline publicados junto com o site: um recorte por cidade-base dos guias em
 * `apps/web/public/recommendations/` e um mapa-múndi leve, tirados da base aberta da Protomaps
 * (OpenStreetMap, licença ODbL). O celular baixa cada cidade como um arquivo comum, sem servidor.
 *
 * Uso: node scripts/build-offline-maps.mjs --out <pasta> [--source <url|arquivo.pmtiles>]
 *        [--only <país ou cidade>] [--budget-mb <MB>] [--dry-run]
 *
 * Precisa do `pmtiles` (go-pmtiles) no PATH ou em PMTILES_BIN. A pasta de saída só é trocada no
 * fim, com tudo pronto: se algo falhar, os mapas anteriores continuam lá.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDES_DIR = path.join(ROOT, 'apps/web/public/recommendations');
const BUILDS_URL = 'https://build-metadata.protomaps.dev/builds.json';
const PMTILES_BIN = process.env.PMTILES_BIN || 'pmtiles';

const CITY_MAX_ZOOM = 14;
const WORLD_MAX_ZOOM = 6;
/** Folga em volta das atrações, para hotéis e estações na borda da cidade */
const MARGIN_KM = 4;
/** O GitHub Pages aceita sites de até 1 GB; sobra espaço para o app e os guias */
const DEFAULT_BUDGET_MB = 800;
const PARALLEL_EXTRACTIONS = 4;
/** Com menos que isto prontos, algo está errado na origem: melhor manter os mapas anteriores */
const MIN_SUCCESS_RATIO = 0.8;

const { values: args } = parseArgs({
  options: {
    out: { type: 'string' },
    source: { type: 'string' },
    only: { type: 'string' },
    'budget-mb': { type: 'string', default: String(DEFAULT_BUDGET_MB) },
    'dry-run': { type: 'boolean', default: false },
  },
});
const TOTAL_BUDGET_BYTES = Number(args['budget-mb']) * 1024 * 1024;
if (!(TOTAL_BUDGET_BYTES > 0)) throw new Error('--budget-mb precisa ser um número maior que zero');

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[łŁ]/g, 'l')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Cidades-base de todos os guias, das que têm mais atrações para as que têm menos. */
async function listCities() {
  const byCity = new Map();
  const files = (await readdir(GUIDES_DIR)).filter((f) => /^[A-Z]{2}(-[A-Z]{2})?\.json$/.test(f));
  for (const file of files) {
    const guide = JSON.parse(await readFile(path.join(GUIDES_DIR, file), 'utf-8'));
    for (const place of guide.places) {
      if (place.isOutsideBaseCity) continue;
      const name = place.baseCity ?? place.city;
      const id = `${guide.countryCode.toLowerCase()}-${slugify(name)}`;
      const city = byCity.get(id) ?? { id, name, countryCode: guide.countryCode, places: [] };
      city.places.push(place);
      byCity.set(id, city);
    }
  }

  return [...byCity.values()]
    .sort((a, b) => b.places.length - a.places.length)
    .map(({ places, ...city }) => {
      const lats = places.map((p) => p.lat);
      const lngs = places.map((p) => p.lng);
      const lat = median(lats);
      const lng = median(lngs);
      const dLat = MARGIN_KM / 111;
      const dLng = MARGIN_KM / (111 * Math.cos((lat * Math.PI) / 180));
      const round = (value) => Number(value.toFixed(4));
      return {
        ...city,
        lat: round(lat),
        lng: round(lng),
        bbox: [
          round(Math.min(...lngs) - dLng),
          round(Math.min(...lats) - dLat),
          round(Math.max(...lngs) + dLng),
          round(Math.max(...lats) + dLat),
        ],
        maxZoom: CITY_MAX_ZOOM,
      };
    });
}

/** Base mais recente publicada pela Protomaps (o nome é a data, ex.: `20261220.pmtiles`). */
async function findLatestSource() {
  const res = await fetch(BUILDS_URL);
  if (!res.ok) throw new Error(`Lista de bases da Protomaps respondeu ${res.status}`);
  const latest = (await res.json())
    .map((build) => build.key)
    .filter((key) => /^\d{8}\.pmtiles$/.test(key))
    .sort()
    .at(-1);
  if (!latest) throw new Error('Nenhuma base encontrada na lista da Protomaps');
  return `https://build.protomaps.com/${latest}`;
}

async function sha256Of(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Recorta e dá ao arquivo um nome com o hash: um mapa novo nunca se confunde com o antigo. */
async function extract(source, dir, name, extractArgs) {
  const temporary = path.join(dir, `${name}.tmp`);
  await run(PMTILES_BIN, ['extract', source, temporary, ...extractArgs], {
    timeout: 15 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const sha256 = await sha256Of(temporary);
  const file = `${name}-${sha256.slice(0, 8)}.pmtiles`;
  await rename(temporary, path.join(dir, file));
  return { file, sizeBytes: (await stat(path.join(dir, file))).size, sha256 };
}

async function extractCities(source, dir, cities) {
  const done = [];
  const failed = [];
  const queue = [...cities];
  let usedBytes = 0;
  let skipped = 0;

  const worker = async () => {
    for (let city = queue.shift(); city; city = queue.shift()) {
      if (usedBytes >= TOTAL_BUDGET_BYTES) {
        skipped += 1;
        continue;
      }
      try {
        const result = await extract(source, dir, city.id, [
          `--bbox=${city.bbox.join(',')}`,
          `--maxzoom=${city.maxZoom}`,
        ]);
        if (usedBytes + result.sizeBytes > TOTAL_BUDGET_BYTES) {
          await rm(path.join(dir, result.file));
          skipped += 1;
          continue;
        }
        usedBytes += result.sizeBytes;
        done.push({ ...city, ...result });
        console.log(`✓ ${city.name}: ${(result.sizeBytes / 1024 / 1024).toFixed(1)} MB`);
      } catch (err) {
        failed.push(city.name);
        console.warn(`✗ ${city.name}: ${err.stderr?.trim() || err.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_EXTRACTIONS }, worker));

  if (skipped > 0) console.warn(`${skipped} cidade(s) de fora: limite de tamanho do site`);
  if (done.length < (cities.length - skipped) * MIN_SUCCESS_RATIO) {
    throw new Error(`Só ${done.length} de ${cities.length} cidades ficaram prontas`);
  }
  return { done, usedBytes };
}

async function main() {
  let cities = await listCities();
  if (args.only) {
    const wanted = slugify(args.only);
    cities = cities.filter((c) => c.countryCode.toLowerCase() === wanted || c.id.endsWith(wanted));
  }
  if (cities.length === 0) throw new Error('Nenhuma cidade para preparar');
  if (args['dry-run']) {
    for (const city of cities) console.log(`${city.id}\t${city.bbox.join(',')}`);
    console.log(`${cities.length} cidades`);
    return;
  }
  if (!args.out) throw new Error('Informe a pasta de saída com --out');

  const source = args.source ?? (await findLatestSource());
  const out = path.resolve(args.out);
  const work = `${out}.novo`;
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  console.log(`Origem: ${source} · ${cities.length} cidades`);

  const world = await extract(source, work, 'mundo', [`--maxzoom=${WORLD_MAX_ZOOM}`]);
  console.log(`✓ Mapa-múndi: ${(world.sizeBytes / 1024 / 1024).toFixed(1)} MB`);
  const { done, usedBytes } = await extractCities(source, work, cities);

  const index = {
    schemaVersion: 1,
    baseVersion: path.basename(source, '.pmtiles'),
    world,
    cities: done.sort((a, b) => a.id.localeCompare(b.id)),
  };
  await writeFile(path.join(work, 'index.json'), JSON.stringify(index));
  await rm(out, { recursive: true, force: true });
  await rename(work, out);
  console.log(`${done.length} cidades, ${(usedBytes / 1024 / 1024).toFixed(0)} MB, em ${out}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
