#!/usr/bin/env node
/**
 * Gera automaticamente `apps/web/public/recommendations/countries-index.json`
 * a partir de todos os arquivos `<CC>.json` existentes em `apps/web/public/recommendations/`.
 *
 * Cada entrada inclui o hash SHA-256 real do conteúdo (`contentHash`) para
 * verificação atômica de integridade no download offline e detecção automática de atualizações.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REC_DIR = path.join(ROOT, 'apps', 'web', 'public', 'recommendations');
const INDEX_PATH = path.join(REC_DIR, 'countries-index.json');

const CONTINENT_BY_COUNTRY = {
  BA: 'Europa',
  RS: 'Europa',
  HU: 'Europa',
  PL: 'Europa',
  CZ: 'Europa',
  HR: 'Europa',
  SI: 'Europa',
  AT: 'Europa',
  DE: 'Europa',
  IT: 'Europa',
  PT: 'Europa',
  ES: 'Europa',
  FR: 'Europa',
  GR: 'Europa',
  ME: 'Europa',
  MK: 'Europa',
  BG: 'Europa',
  CV: 'África',
  MT: 'Europa',
  AL: 'Europa',
  SK: 'Europa',
  JP: 'Ásia',
  KR: 'Ásia',
  TH: 'Ásia',
  BR: 'América do Sul',
  AR: 'América do Sul',
  CL: 'América do Sul',
  CO: 'América do Sul',
  UY: 'América do Sul',
  PE: 'América do Sul',
  US: 'América do Norte',
  CA: 'América do Norte',
  MX: 'América do Norte',
};

/** Quanto cada tipo de lugar funciona como cartão-postal; o resto perde pontos */
const COVER_CATEGORY_BONUS = {
  viewpoint: 6,
  village: 6,
  monument: 5,
  attraction: 4,
  park: 4,
  church: 3,
  scenic_drive: 3,
};
/** Cemitério, campo de concentração e prato de comida não representam o país numa capa */
const NEVER_COVER = new Set(['memorial', 'restaurant', 'cafe']);

/** Capa escolhida no olho, por `wikidataId`, onde a conta abaixo escolheu uma foto fraca ou em pé */
const CHOSEN_COVER = {
  HU: 'budapeste-parlamento-da-hungria',
  ES: 'segovia-alcazar',
  'BR-AL': 'roteiro-mirante-do-gunga',
  SI: 'bled-lago',
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const round = (value) => Math.round(value * 1000) / 1000;

/** Foto de capa do país. A mesma conta, para as cidades, está em `features/discover/covers.ts`. */
function pickCover(code, places) {
  let best = places.find((p) => p.wikidataId === CHOSEN_COVER[code] && p.photoUrl) ?? null;
  let bestScore = best ? Infinity : -Infinity;
  for (const place of places) {
    if (!place.photoUrl || NEVER_COVER.has(place.category)) continue;
    const score =
      place.fameScore +
      (place.scores?.iconicMustSee ?? 5) * 2 +
      (place.scores?.panoramicsAndPhoto ?? 5) * 3 +
      (COVER_CATEGORY_BONUS[place.category] ?? -8) +
      (place.isUnesco ? 4 : 0);
    if (score > bestScore) {
      best = place;
      bestScore = score;
    }
  }
  if (!best) return null;
  return {
    url: best.photoUrl,
    author: best.photoAuthor ?? null,
    license: best.photoLicense ?? null,
    place: best.name,
  };
}

/** Cidades-base do guia, `[nome, lat, lng, lugares]`: o mapa-múndi as mostra antes do download. */
function listCities(places) {
  const byCity = new Map();
  for (const place of places) {
    const name = place.baseCity || place.city;
    const city = byCity.get(name) ?? { count: 0, inside: [], all: [] };
    city.count += 1;
    city.all.push(place);
    if (!place.isOutsideBaseCity) city.inside.push(place);
    byCity.set(name, city);
  }
  return [...byCity]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .map(([name, { count, inside, all }]) => {
      const points = inside.length > 0 ? inside : all;
      return [
        name,
        round(median(points.map((p) => p.lat))),
        round(median(points.map((p) => p.lng))),
        count,
      ];
    });
}

export function buildCountriesIndex() {
  if (!fs.existsSync(REC_DIR)) {
    throw new Error(`Diretório não encontrado: ${REC_DIR}`);
  }

  const files = fs
    .readdirSync(REC_DIR)
    .filter((f) => /^[A-Z]{2}(-[A-Z]{2})?\.json$/.test(f))
    .sort();

  const countries = [];

  for (const file of files) {
    const filePath = path.join(REC_DIR, file);
    const rawBuffer = fs.readFileSync(filePath);
    const rawText = rawBuffer.toString('utf8');
    const data = JSON.parse(rawText);
    const countryCode = String(data.countryCode || file.slice(0, 2)).toUpperCase();
    // Guia de um estado ("BR-AL"): o app o escolhe pela posição da cidade, não só pelo país
    const code = String(data.guideCode || countryCode).toUpperCase();
    const contentHash = crypto.createHash('sha256').update(rawBuffer).digest('hex');

    const overview = data.overview ?? null;
    const hasFullGuide = Boolean(
      overview && Array.isArray(overview.monthlyCalendar) && overview.monthlyCalendar.length > 0,
    );

    const places = Array.isArray(data.places) ? data.places : [];
    const cities = listCities(places);

    countries.push({
      code,
      ...(data.guideCode ? { countryCode, bounds: data.bounds } : {}),
      name: data.countryName || code,
      continent: CONTINENT_BY_COUNTRY[countryCode] || 'Mundo',
      schemaVersion: data.schemaVersion || 'bordo-country-v1',
      hasFullGuide,
      placesCount: Array.isArray(data.places) ? data.places.length : 0,
      regionsCount: Array.isArray(overview?.regions) ? overview.regions.length : 0,
      foodCount: Array.isArray(overview?.localFoodAndCulture)
        ? overview.localFoodAndCulture.length
        : 0,
      mediaCount: Array.isArray(overview?.culturalMedia) ? overview.culturalMedia.length : 0,
      sizeBytes: rawBuffer.length,
      sizeKb: Math.max(1, Math.round(rawBuffer.length / 1024)),
      contentHash,
      generatedAt: data.generatedAt || new Date().toISOString(),
      cover: pickCover(code, places),
      cities,
    });
  }

  // Ordenar: guias completos v2 primeiro (por nº de lugares desc), depois v1 por nome
  countries.sort(
    (a, b) =>
      Number(b.hasFullGuide) - Number(a.hasFullGuide) ||
      b.placesCount - a.placesCount ||
      a.name.localeCompare(b.name),
  );

  const indexObj = {
    schemaVersion: 'bordo-countries-index-v1',
    generatedAt: new Date().toISOString(),
    countries,
  };

  // Cada cidade numa linha: com uma posição por linha o arquivo quintuplicaria
  const json = JSON.stringify(indexObj, null, 2).replace(
    /\[\n\s+("(?:[^"\\]|\\.)*"),\n\s+(-?[\d.]+),\n\s+(-?[\d.]+),\n\s+(\d+)\n\s+\]/g,
    '[$1, $2, $3, $4]',
  );
  fs.writeFileSync(INDEX_PATH, json, 'utf8');
  const indexSizeKb = (fs.statSync(INDEX_PATH).size / 1024).toFixed(1);
  console.log(
    `[countries-index] Atualizado ${INDEX_PATH} (${indexSizeKb} KB) com ${countries.length} país(es): ` +
      countries.map((c) => `${c.code}(${c.placesCount})`).join(', '),
  );
  return indexObj;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildCountriesIndex();
}
