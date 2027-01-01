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
  PE: 'América do Sul',
  US: 'América do Norte',
  CA: 'América do Norte',
  MX: 'América do Norte',
};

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

  fs.writeFileSync(INDEX_PATH, JSON.stringify(indexObj, null, 2), 'utf8');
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
