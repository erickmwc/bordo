#!/usr/bin/env node
/**
 * Baixa fontes (glyphs PBF) e sprites oficiais do Protomaps basemaps-assets
 * para `apps/web/public/map-assets/` para que o mapa funcione 100% offline sem CDN.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../apps/web/public/map-assets');

const BASE_RAW = 'https://raw.githubusercontent.com/protomaps/basemaps-assets/main';

// Faixas Unicode essenciais para Brasil + Europa Central + Bálcãs (Latin, Latin-Ext, Cirílico Sérvio!)
const RANGES = [
  '0-255',
  '256-511',
  '512-767',
  '768-1023',
  '1024-1279', // Cirílico (Sérvia / Belgrado!)
  '8192-8447', // Pontuação geral
];

const FONTS = ['Noto Sans Regular', 'Noto Sans Medium', 'Noto Sans Italic'];

const SPRITE_FILES = [
  'sprites/v4/light.json',
  'sprites/v4/light.png',
  'sprites/v4/light@2x.json',
  'sprites/v4/light@2x.png',
  'sprites/v4/dark.json',
  'sprites/v4/dark.png',
  'sprites/v4/dark@2x.json',
  'sprites/v4/dark@2x.png',
];

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ao baixar ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, buf);
}

async function main() {
  console.log('Baixando glyphs PBF (Latin + Cirílico) e sprites para', OUT_DIR);
  let count = 0;

  for (const font of FONTS) {
    for (const range of RANGES) {
      const encodedFont = encodeURIComponent(font);
      const url = `${BASE_RAW}/fonts/${encodedFont}/${range}.pbf`;
      const dest = path.join(OUT_DIR, 'fonts', font, `${range}.pbf`);
      await download(url, dest);
      count++;
    }
  }

  for (const rel of SPRITE_FILES) {
    const url = `${BASE_RAW}/${rel}`;
    const dest = path.join(OUT_DIR, rel);
    await download(url, dest);
    count++;
  }

  console.log(`Concluído! ${count} arquivos salvos em apps/web/public/map-assets/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
