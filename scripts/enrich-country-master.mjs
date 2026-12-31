#!/usr/bin/env node
/**
 * Compila e enriquece com fotos verificadas (Wikipédia + Wikimedia Commons)
 * um país no formato `bordo-country-master-v2`:
 *
 * Entrada:
 *   data/countries/<CC>/overview.json
 *   data/countries/<CC>/regions/*.json
 *
 * Saída:
 *   apps/web/public/recommendations/<CC>.json
 *
 * Uso:
 *   node scripts/enrich-country-master.mjs BA
 *   node scripts/enrich-country-master.mjs BR-AL   (no Brasil, um guia por estado)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCountriesIndex } from './build-countries-index.mjs';
import { camposDoMapa } from './coleta/cercas.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const USER_AGENT = 'BordoTravelApp/1.0 (https://github.com/erickmwc/bordo; offline-travel-guide)';

const BAD_FILE_RE =
  /\.(svg|pdf|ogg|ogv|webm|wav|mp3|tif|tiff|djvu|gif)$|flag_of|coat_of_arms|grb_|mapa|map_of|location_map|locator|logo|icon|emblem|stamp|signature|blank|diagram|chart|plan_|ground_plan|floorplan/i;

/** Dicas de busca no Wikimedia Commons para locais tradicionais sem artigo próprio na Wikipédia */
const CURATED_COMMONS_HINTS = {
  'donja-gradina-memorial': ['Donja Gradina', 'Jasenovac memorial'],
  'travnik-casa-ivo-andric': ['Rodna kuca Ive Andrica Travnik', 'Ivo Andric museum Travnik'],
  'travnik-lutvina-kahva': ['Lutvina kahva Travnik', 'Plava voda Travnik'],
  'travnik-cevapi-hari': ['Ćevapi Travnik', 'Ćevapi', 'Bosnian food cevapi'],
  'novi-travnik-maculje': ['Stecci Radimlja', 'Stecak'],
  'jajce-svemirko-pub': ['Jajce waterfall', 'Jajce'],
  'jajce-moinhos-do-pliva': ['Mlincici Jajce', 'Pliva watermills Jajce'],
  'tuzla-museu-do-sal': ['Tuzla salt', 'Solni trg Tuzla'],
  'tuzla-cevabdzinica-limenka': ['Tuzla Bosnia cevapi', 'Cevapi'],
  'tuzla-pivnica-taverna': ['Tuzlanski pilsner', 'Tuzla Bosnia centre'],
  'bijeljina-etno-selo-stanisici': ['Etno selo Stanisici', 'Stanisici Bijeljina'],
  'mostar-kujundziluk': ['Kujundziluk Mostar', 'Old Bazaar Mostar'],
  'mostar-mesquita-koski-mehmed-pasha': ['Koski Mehmed Pasha Mosque Mostar', 'Koski Mehmed-pasina dzamija'],
  'mostar-museu-guerra-genocidio': ['Mostar war museum', 'Mostar Old Town stone'],
  'mostar-fortica-skywalk': ['Fortica Mostar', 'Mostar panorama Fortica'],
  'mostar-cafe-de-alma': ['Bosnian coffee', 'Turkish coffee cezve'],
  'mostar-tima-irma': ['Cevapi plate', 'Cevapi'],
  'bihac-torre-do-capitao': ['Kapetanova kula Bihac', 'Captain Tower Bihac'],
  'bihac-kostelski-buk': ['Una river Bihac', 'Bihac Una'],
  'banja-luka-museu-republika-srpska': ['Muzej Republike Srpske Banja Luka', 'Banja Luka museum'],
  'banja-luka-kod-muje': ['Banjalucki cevapi', 'Cevapi'],
  'banja-luka-mac-tire-pub': ['Gospodska ulica Banja Luka', 'Banja Luka center'],
  'sarajevo-zeljo': ['Cevapi Sarajevo', 'Cevapi'],
  'sarajevo-dzirlo': ['Bosnian coffee', 'Cezve coffee'],
  'sarajevo-zlatna-ribica': ['Sarajevo cafe coffee', 'Ferhadija Sarajevo'],
  'bajina-basta-rafting-no-drina': ['Drina River Serbia', 'Drina Bajina Basta'],
  'soko-grad': ['Sokograd Sokobanja', 'Sokobanja fortress'],
  'tara-estrada-perucac-mitrovac': ['Perucac Lake Tara', 'Tara National Park Serbia'],
  'zlatibor-kafana-ljubis': ['Zlatibor Serbia', 'Pljeskavica'],
  'vrnjacka-banja-etno-kuca-gocko': ['Vrnjacka Banja', 'Vrnjacka Banja park'],
  'pirot-kod-pirocanca': ['Pirot Serbia', 'Pirot fortress'],
  'kopaonik-restaurante-mecava': ['Kopaonik ski', 'Karadjordjeva snicla'],
  'sokobanja-restaurante-marko-polo': ['Sokograd', 'Rtanj Serbia'],
  'tisza-to-barco': ['Lake Tisza Hungary', 'Tisza-tó'],
  'zselic-parque-estrelas': ['Zselic Hungary', 'Zselic forest'],
  'sopron-loverek-karoly': ['Károly-kilátó Sopron', 'Sopron tower'],
  'berekfurdo-termas': ['Berekfürdő', 'Hungarian thermal bath'],
  'cserkeszolo-termas': ['Cserkeszőlő', 'Thermal bath Hungary'],
  'sopron-vinho-kekfrankos': ['Sopron Firewatch Tower', 'Hungarian red wine'],
  'szombathely-iseum': ['Iseum Szombathely', 'Szombathely'],
  'kecskemet-museu-brinquedos': ['Kecskemét Hungary', 'Kecskemét center'],
  'kecskemet-sinagoga': ['Kecskemét Synagogue', 'Kecskemét'],
  'szekesfehervar-relogio-musical': ['Székesfehérvár', 'Székesfehérvár old town'],
  'sopron-sinagoga-antiga': ['Sopron Old Synagogue', 'Synagogue Sopron'],
  'godollo-arboreto': ['Gödöllő Palace park', 'Gödöllő'],
  'karlovy-vary-vridlo': ['Vridlo Karlovy Vary', 'Hot Spring Colonnade Karlovy Vary'],
  'lednice-minarete': ['Minaret Lednice', 'Lednice Minaret'],
  'macocha-abismo': ['Propast Macocha', 'Macocha Abyss'],
  'mikulov-colina-santa': ['Svaty kopecek Mikulov', 'Mikulov'],
  'olomouc-fontes': ['Caesarova kasna Olomouc', 'Olomouc fountain'],
  'brno-museu-mendel': ['Mendel Museum Brno', 'St Thomas Abbey Brno'],
  'divoka-souteska': ['Bohemian Switzerland', 'Kamenice Hrensko', 'Hrensko'],
  'frantiskovy-lazne-colunata-sal': ['Frantiskovy Lazne colonnade', 'Frantiskovy Lazne'],
  'most-igreja-deslocada': ['Kostel Nanebevzeti Panny Marie Most', 'Church of the Assumption Most'],
  'olomouc-capela-sarkander': ['Kaple svateho Jana Sarkandra Olomouc', 'Olomouc'],
  'dalesice-cervejaria': ['Pivovar Dalesice', 'Dalesice'],
  'chlum-museu-guerra-1866': ['Chlum 1866', 'Battle of Koniggratz'],
  'krupka-komari-vizka': ['Komari vizka', 'Komari hurka'],
  'mikulov-tumba-dietrichstein': ['Dietrichsteinska hrobka Mikulov', 'Mikulov'],
  'raby-casa-pao-de-mel': ['Pernikova chaloupka Raby', 'Kuneticka hora'],
  'mohelno-estepe': ['Mohelenska hadcova step', 'Mohelno'],
  'zubrnice-museu': ['Skanzen Zubrnice', 'Zubrnice'],
  'plzen-banhos': ['Mestske lazne Plzen', 'Plzen'],
  'foca-rafting-drina-scepan': ['Tara river canyon', 'Drina river Bosnia', 'Foca Bosnia'],
  'sutjeska-museu-memorial': ['Tjentiste', 'Sutjeska National Park'],
  'kakanj-tajan': ['Kakanj', 'Zavidovici Bosnia'],
  'jajce-mesquita-esma-sultanija': ['Esma Sultanija', 'Jajce'],
  'vitez-kruscica': ['Vitez Bosnia', 'Travnik mountain'],
  'zenica-carsija': ['Zenica mosque', 'Zenica'],
  'travnik-dolac': ['Travnik church', 'Travnik'],
  'neum-marinero': ['Neum beach', 'Neum'],
  'travnik-torre-relogio': ['Sahat kula Travnik', 'Travnik'],
  'travnik-fortaleza-torican': ['Travnik fortress', 'Vlasic'],
  'mostar-galeria-aluminij': ['Mostar Bosnia', 'Mostar'],
  'brcko-savska': ['Brcko', 'Brcko Bosnia'],
  'bijeljina-centro': ['Bijeljina', 'Bijeljina Bosnia'],
};

function stripHtml(str) {
  if (!str) return null;
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms) {
  if (process.argv.includes('--offline')) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** `--offline`: monta o guia sem buscar fotos novas (elas entram na próxima vez com internet) */
const OFFLINE = process.argv.includes('--offline');

async function fetchJson(url, retries = 4) {
  if (OFFLINE) return null;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      });
      if (res.status === 429 || res.status >= 500) {
        // O site diz quantos segundos esperar; insistir antes só gera nova recusa
        const waitSeconds = Math.min(65, Number(res.headers.get('retry-after')) || 0);
        await sleep(Math.max(1500 * (attempt + 1), waitSeconds * 1000));
        continue;
      }
      if (!res.ok) return null;
      const body = await res.json();
      // A busca do Commons responde 200 com erro dentro quando está ocupada
      if (/too-busy|ratelimited/.test(body?.error?.code ?? '')) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      return body;
    } catch {
      await sleep(500 * (attempt + 1));
    }
  }
  return null;
}

/**
 * Busca informações completas de um arquivo no Wikimedia Commons (thumb 960px + autor + licença)
 */
async function fetchCommonsFileInfo(fileTitle) {
  const normalizedTitle = fileTitle.startsWith('File:') ? fileTitle : `File:${fileTitle}`;
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*` +
    `&titles=${encodeURIComponent(normalizedTitle)}` +
    `&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=960`;

  const data = await fetchJson(url);
  const pages = data?.query?.pages;
  if (!pages) return null;
  const page = Object.values(pages)[0];
  const info = page?.imageinfo?.[0];
  if (!info) return null;

  const mime = String(info.mime || '');
  if (!mime.startsWith('image/') || mime === 'image/svg+xml' || mime === 'image/gif') {
    return null;
  }
  if ((info.width ?? 0) < 400 || (info.height ?? 0) < 250) {
    return null;
  }

  const meta = info.extmetadata || {};
  const author =
    stripHtml(meta.Artist?.value) ||
    stripHtml(meta.Credit?.value) ||
    'Wikimedia Commons';
  const license =
    stripHtml(meta.LicenseShortName?.value) ||
    stripHtml(meta.UsageTerms?.value) ||
    'CC BY-SA';

  return {
    photoUrl: info.thumburl || info.url,
    photoAuthor: author.slice(0, 90),
    photoLicense: license.slice(0, 48),
  };
}

const WIKI_LANGS_BY_COUNTRY = {
  BA: ['en', 'bs', 'hr', 'sr', 'sh', 'pt'],
  RS: ['en', 'sr', 'sh', 'hr', 'bs', 'pt'],
  PL: ['en', 'pl', 'pt'],
  HU: ['en', 'hu', 'pt'],
  CZ: ['en', 'cs', 'pt'],
  PT: ['pt', 'en'],
  AT: ['en', 'de', 'pt'],
  ES: ['en', 'es', 'ca', 'pt'],
  ME: ['en', 'sr', 'sh', 'pt'],
  CV: ['en', 'pt'],
  MT: ['en', 'mt', 'pt'],
  AR: ['es', 'en', 'pt'],
  BR: ['pt', 'en'],
};

const COUNTRY_NAME_EN = {
  BA: 'Bosnia',
  RS: 'Serbia',
  PL: 'Poland',
  HU: 'Hungary',
  CZ: 'Czech Republic',
  PT: 'Portugal',
  AT: 'Austria',
  ES: 'Spain',
  ME: 'Montenegro',
  CV: 'Cape Verde',
  MT: 'Malta',
  AR: 'Argentina',
  BR: 'Brazil',
};

/**
 * Busca foto e URL oficial na Wikipédia a partir de um `wikipediaTitle`.
 */
async function fetchFromWikipedia(wikipediaTitle, countryCode = 'BA', wikipediaLang = null) {
  // Com o idioma informado, o título só vale lá: em outro idioma pode ser outro assunto
  const langs = wikipediaLang ? [wikipediaLang] : WIKI_LANGS_BY_COUNTRY[countryCode] || ['en', 'pt'];
  const cleanTitle = wikipediaTitle.trim().replace(/ /g, '_');

  for (const lang of langs) {
    const apiUrl =
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
      `&redirects=1&titles=${encodeURIComponent(cleanTitle)}` +
      `&prop=pageimages|info|langlinks&piprop=original|thumbnail|name&pithumbsize=960` +
      `&inprop=url&lllimit=50`;

    const data = await fetchJson(apiUrl);
    const pages = data?.query?.pages;
    if (!pages) continue;
    const page = Object.values(pages)[0];
    if (!page || page.missing !== undefined) continue;

    const wikipediaUrl = page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(cleanTitle)}`;
    const sitelinks = Array.isArray(page.langlinks) ? page.langlinks.length + 1 : 1;

    // Se tiver pageimage válida (não mapa/logo/svg), busca metadados completos no Commons
    if (page.pageimage && !BAD_FILE_RE.test(page.pageimage)) {
      const info = await fetchCommonsFileInfo(page.pageimage);
      if (info) {
        return {
          ...info,
          wikipediaUrl,
          sitelinks,
        };
      }
      if (page.thumbnail?.source) {
        return {
          photoUrl: page.thumbnail.source,
          photoAuthor: 'Wikimedia Commons',
          photoLicense: 'CC BY-SA',
          wikipediaUrl,
          sitelinks,
        };
      }
    }

    // Página existe mas sem pageimage boa — guarda URL e tenta Commons
    return {
      photoUrl: null,
      photoAuthor: null,
      photoLicense: null,
      wikipediaUrl,
      sitelinks,
    };
  }

  return null;
}

/**
 * Pesquisa no Wikimedia Commons por uma lista de termos e devolve a melhor foto fotográfica.
 */
async function searchCommonsPhoto(queries) {
  for (const query of queries) {
    if (!query || query.trim().length < 3) continue;
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*` +
      `&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(query)}` +
      `&prop=imageinfo&iiprop=url|extmetadata|size|mime&iiurlwidth=960`;

    const data = await fetchJson(url);
    const pages = data?.query?.pages;
    if (!pages) continue;

    const candidates = Object.values(pages)
      .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
      .filter((p) => {
        if (!p.title || BAD_FILE_RE.test(p.title)) return false;
        const info = p.imageinfo?.[0];
        if (!info) return false;
        const mime = String(info.mime || '');
        if (!['image/jpeg', 'image/webp', 'image/png'].includes(mime)) return false;
        if ((info.width ?? 0) < 600 || (info.height ?? 0) < 350) return false;
        // Preferir fotos mais horizontais ou quadradas (evitar faixas muito estreitas)
        const ratio = info.width / info.height;
        if (ratio < 0.65 || ratio > 2.8) return false;
        return true;
      });

    if (candidates.length > 0) {
      const best = candidates[0];
      const info = best.imageinfo[0];
      const meta = info.extmetadata || {};
      const author =
        stripHtml(meta.Artist?.value) ||
        stripHtml(meta.Credit?.value) ||
        'Wikimedia Commons';
      const license =
        stripHtml(meta.LicenseShortName?.value) ||
        stripHtml(meta.UsageTerms?.value) ||
        'CC BY-SA';
      return {
        photoUrl: info.thumburl || info.url,
        photoAuthor: author.slice(0, 90),
        photoLicense: license.slice(0, 48),
      };
    }
    await sleep(120);
  }
  return null;
}

function deriveFameTier(place) {
  const iconic = place.scores?.iconicMustSee ?? 5;
  // Joia só existe com a curadoria dedicada; a nota `scores.hiddenGem` não basta
  if (place.gem) return 'hidden_gem';
  if (place.isUnesco || iconic >= 8) return 'world_famous';
  return 'city_highlight';
}

function deriveFameScore(place, sitelinks) {
  const iconic = place.scores?.iconicMustSee ?? 5;
  const base = iconic * 8 + (place.isUnesco ? 12 : 0) + Math.min(20, sitelinks ?? 0);
  return Math.max(10, Math.min(100, Math.round(base)));
}

function resolveCanonicalRegion(fileBaseName, regionData, overviewRegions) {
  const cleanFileBase = fileBaseName.replace(/-(lote|batch|parte)\d+$/i, '');

  const byExactId = overviewRegions.find((r) => r.id === regionData.regionId);
  if (byExactId) return byExactId;

  const byFileId = overviewRegions.find((r) => r.id === cleanFileBase || r.id === fileBaseName);
  if (byFileId) return byFileId;

  const normalizedName = (regionData.regionName || '').toLowerCase();
  const byNamePrefix = overviewRegions.find(
    (r) =>
      r.name.toLowerCase().startsWith(normalizedName) ||
      normalizedName.startsWith(r.name.toLowerCase().split(':')[0]),
  );
  if (byNamePrefix) return byNamePrefix;

  return {
    id: regionData.regionId || cleanFileBase,
    name: regionData.regionName || cleanFileBase,
  };
}

function buildCommonsQueriesForPlace(place) {
  const queries = [];
  if (CURATED_COMMONS_HINTS[place.slug]) {
    queries.push(...CURATED_COMMONS_HINTS[place.slug]);
  }
  if (place.commonsSearchQuery) {
    queries.push(place.commonsSearchQuery);
  }
  const cleanLocal = (place.localName || '').replace(/\([^)]*\)/g, '').trim();
  const cleanName = (place.name || '').replace(/\([^)]*\)/g, '').trim();
  const baseCity = (place.baseCity || place.city || '').replace(/\([^)]*\)/g, '').trim();
  const city = (place.city || '').replace(/\([^)]*\)/g, '').trim();

  if (cleanLocal) {
    queries.push(`${cleanLocal} ${city}`);
    queries.push(cleanLocal);
  }
  if (cleanName && cleanName !== cleanLocal) {
    queries.push(`${cleanName} ${baseCity}`);
  }
  if (place.wikipediaTitle) {
    queries.push(place.wikipediaTitle.replace(/_/g, ' '));
  }
  // Nunca buscar só por cidade e país: lugar sem foto é melhor que a mesma foto genérica em dezenas
  return [...new Set(queries.map((q) => q.trim()).filter(Boolean))];
}

async function processWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

/** Área do guia de um estado, para o app saber quais cidades da viagem ele atende */
function computeBounds(places) {
  const round = (value) => Number(value.toFixed(2));
  const lats = places.map((p) => p.lat);
  const lngs = places.map((p) => p.lng);
  const margin = 0.1;
  return {
    south: round(Math.min(...lats) - margin),
    west: round(Math.min(...lngs) - margin),
    north: round(Math.max(...lats) + margin),
    east: round(Math.max(...lngs) + margin),
  };
}

function isGemFile(file) {
  return file.startsWith('hidden-gems');
}

async function main() {
  // "BR-AL" é o guia de um estado: o arquivo leva o código inteiro e os lugares, só o país
  const guideCode = (process.argv[2] || 'BA').toUpperCase();
  const countryCode = guideCode.slice(0, 2);
  const isRegional = guideCode !== countryCode;
  const countryDir = path.join(ROOT, 'data', 'countries', guideCode);
  const fullPath = path.join(countryDir, 'full.json');
  const overviewPath = path.join(countryDir, 'overview.json');
  const regionsDir = path.join(countryDir, 'regions');
  const outPath = path.join(ROOT, 'apps', 'web', 'public', 'recommendations', `${guideCode}.json`);

  let overview = null;
  let countryName = guideCode;
  const rawPlaces = [];
  const seenSlugs = new Set();
  let duplicateSlugs = 0;
  let sourceCount = 0;

  if (fs.existsSync(fullPath)) {
    const fullDoc = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    overview = fullDoc.overview || fullDoc;
    countryName = fullDoc.countryName || overview.countryName || guideCode;
    sourceCount++;
    const regionsList = overview.regions || [];
    for (const p of fullDoc.places || []) {
      if (!p.slug || seenSlugs.has(p.slug)) {
        duplicateSlugs++;
        continue;
      }
      seenSlugs.add(p.slug);
      const canonicalRegion =
        regionsList.find((r) => r.id === p.regionId) ??
        resolveCanonicalRegion(p.regionId || 'default', { regionId: p.regionId }, regionsList);
      rawPlaces.push({
        ...p,
        countryCode,
        regionId: canonicalRegion.id,
        regionName: canonicalRegion.name,
      });
    }
  } else if (fs.existsSync(overviewPath)) {
    overview = JSON.parse(fs.readFileSync(overviewPath, 'utf8'));
    countryName = overview.countryName || guideCode;
  } else {
    console.error(`Arquivo não encontrado: ${fullPath} nem ${overviewPath}`);
    process.exit(1);
  }

  if (fs.existsSync(regionsDir)) {
    const regionFiles = fs
      .readdirSync(regionsDir)
      .filter((f) => f.endsWith('.json'))
      // Joias primeiro: se o mesmo lugar também veio em outro lote, vale a ficha da curadoria
      .sort((a, b) => Number(isGemFile(b)) - Number(isGemFile(a)) || a.localeCompare(b));

    for (const file of regionFiles) {
      sourceCount++;
      const fileBase = file.replace(/\.json$/, '');
      const regionData = JSON.parse(fs.readFileSync(path.join(regionsDir, file), 'utf8'));
      const isGems = regionData.part === 'hidden_gems';
      if (isGems !== isGemFile(file)) {
        throw new Error(`${file}: joias precisam de "part": "hidden_gems" e nome "hidden-gems*.json"`);
      }

      for (const p of regionData.places || []) {
        // Lotes que cobrem o país inteiro trazem a região em cada lugar
        const canonicalRegion = resolveCanonicalRegion(
          fileBase,
          p.regionId ? { regionId: p.regionId } : regionData,
          overview.regions || [],
        );
        if (isGems && !p.gem?.why) throw new Error(`${file}: "${p.slug}" sem "gem.why"`);
        if (!p.slug || seenSlugs.has(p.slug)) {
          duplicateSlugs++;
          continue;
        }
        seenSlugs.add(p.slug);
        rawPlaces.push({
          ...p,
          gem: isGems ? { why: p.gem.why, sources: p.gem.sources ?? [] } : null,
          countryCode,
          regionId: canonicalRegion.id,
          regionName: canonicalRegion.name,
        });
      }
    }
  }

  if (duplicateSlugs > 0) {
    console.log(`[${guideCode}] Aviso: ${duplicateSlugs} slug(s) duplicado(s) ignorado(s) na fusão dos lotes.`);
  }

  const forceRefetch = process.argv.includes('--force');
  console.log(
    `[${guideCode}] Enriquecendo ${rawPlaces.length} lugares de ${sourceCount} arquivo(s)...`,
  );

  // Único registro das fotos e capas. `null` quer dizer "procurei e nenhuma serve", sem busca
  // automática. O que a busca acha entra aqui com `auto: true`, e só `--force` a refaz: o guia
  // compilado nunca é a única cópia de um endereço.
  const curatedPath = path.join(countryDir, 'photos.json');
  const curated = fs.existsSync(curatedPath)
    ? JSON.parse(fs.readFileSync(curatedPath, 'utf8'))
    : { places: {}, media: {} };

  // Códigos da Wikidata, de `pnpm coleta:wikidata`. O que foi escrito à mão vale mais
  const codesPath = path.join(countryDir, 'wikidata.json');
  const codesDoc = fs.existsSync(codesPath) ? JSON.parse(fs.readFileSync(codesPath, 'utf8')) : {};
  const codigos = { ...codesDoc.codigos, ...codesDoc.fixos };

  curated.places ??= {};
  curated.media ??= {};
  let foundCount = 0;

  let curatedPhotoCount = 0;
  let wikiPhotoCount = 0;
  let commonsPhotoCount = 0;
  let missingPhotoCount = 0;

  // Um lugar por vez: sem conta, a Wikimedia aceita um pedido de cada vez
  const doMapa = camposDoMapa(guideCode);
  const enrichedPlaces = await processWithConcurrency(rawPlaces, 1, async (p, idx) => {
    let photoUrl = null;
    let photoAuthor = null;
    let photoLicense = null;
    let wikipediaUrl = null;
    let sitelinks = 0;

    const chosen = curated.places[p.slug];
    if (chosen !== undefined && !(forceRefetch && chosen?.auto)) {
      photoUrl = chosen?.photoUrl ?? null;
      photoAuthor = chosen?.photoAuthor ?? null;
      photoLicense = chosen?.photoLicense ?? null;
      wikipediaUrl = chosen?.wikipediaUrl ?? null;
      sitelinks = chosen?.sitelinks ?? 0;
      if (photoUrl) curatedPhotoCount++;
      else missingPhotoCount++;
    } else {
      if (p.wikipediaTitle) {
        const wiki = await fetchFromWikipedia(p.wikipediaTitle, countryCode, p.wikipediaLang);
        if (wiki) {
          wikipediaUrl = wiki.wikipediaUrl;
          sitelinks = wiki.sitelinks ?? 0;
          if (wiki.photoUrl) {
            photoUrl = wiki.photoUrl;
            photoAuthor = wiki.photoAuthor;
            photoLicense = wiki.photoLicense;
            wikiPhotoCount++;
          }
        }
      }

      if (!photoUrl) {
        const queries = buildCommonsQueriesForPlace(p);
        const commons = await searchCommonsPhoto(queries);
        if (commons) {
          photoUrl = commons.photoUrl;
          photoAuthor = commons.photoAuthor;
          photoLicense = commons.photoLicense;
          commonsPhotoCount++;
        } else {
          missingPhotoCount++;
        }
      }

      if (photoUrl) {
        curated.places[p.slug] = {
          photoUrl,
          photoAuthor,
          photoLicense,
          wikipediaUrl,
          sitelinks,
          auto: true,
        };
        foundCount++;
      }
    }

    if ((idx + 1) % 25 === 0 || idx === rawPlaces.length - 1) {
      console.log(
        `  Progresso: ${idx + 1}/${rawPlaces.length} ` +
          `(Registradas: ${curatedPhotoCount}, Wiki: ${wikiPhotoCount}, Commons: ${commonsPhotoCount}, Sem foto: ${missingPhotoCount})`,
      );
    }

    return {
      // Campos compatíveis com o catálogo v1 (Descobrir + Autoplanejador + Dexie)
      // Apesar do nome, é o slug: as viagens salvas reconhecem o lugar por ele. O código é `wikidata`
      wikidataId: p.slug,
      slug: p.slug,
      ...(codigos[p.slug] ? { wikidata: codigos[p.slug] } : {}),
      name: p.name,
      localName: p.localName ?? null,
      city: p.city,
      baseCity: p.baseCity ?? p.city,
      countryCode,
      ...(isRegional ? { guideCode } : {}),
      regionId: p.regionId,
      regionName: p.regionName,
      isOutsideBaseCity: Boolean(p.isOutsideBaseCity),
      distanceFromBaseKm: typeof p.distanceFromBaseKm === 'number' ? p.distanceFromBaseKm : 0,
      estimatedTravelMinutesFromBase:
        typeof p.estimatedTravelMinutesFromBase === 'number' ? p.estimatedTravelMinutesFromBase : 0,
      category: p.category,
      lat: p.lat,
      lng: p.lng,
      address: p.address ?? null,
      sitelinks,
      isUnesco: Boolean(p.isUnesco),
      fameScore: deriveFameScore(p, sitelinks),
      fameTier: deriveFameTier(p),
      ...(p.gem ? { gem: p.gem } : {}),
      summary: p.summary ?? null,
      summaryLang: 'pt',
      practicalTips: p.practicalTips ?? null,
      wikipediaUrl,
      photoUrl,
      photoAuthor,
      photoLicense,
      // Campos ricos v2 (pontuação 0-100, sazonalidade 12 meses, perfil e logística)
      scores: p.scores,
      seasonality: p.seasonality,
      travelerFit: p.travelerFit,
      logistics: p.logistics,
      ...(p.tide?.dependsOnTide ? { tide: p.tide } : {}),
      ...doMapa({ ...p, baseCity: p.baseCity ?? p.city }),
    };
  });

function normalizeMatchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantTokens(str) {
  return normalizeMatchText(str)
    .split(' ')
    .filter((w) => w.length >= 4 && !['film', 'movie', 'book', 'novel', 'album', 'music', 'series', 'sobre', 'para', 'como', 'entre', 'com'].includes(w));
}

function cleanWikiThumbUrl(url) {
  if (!url) return null;
  return url.split('?')[0];
}

async function fetchTmdbPoster(item) {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) return null;
  const mediaType = item.type === 'series' ? 'tv' : 'movie';
  const queries = [...new Set([item.originalTitle, item.title].filter(Boolean))];
  const yearNum = Number(item.year);

  for (const q of queries) {
    const url =
      `https://api.themoviedb.org/3/search/${mediaType}?api_key=${encodeURIComponent(apiKey)}` +
      `&query=${encodeURIComponent(q)}` +
      (Number.isFinite(yearNum) && yearNum > 1900 ? `&year=${yearNum}` : '');
    const data = await fetchJson(url);
    const hit = (data?.results || []).find((r) => r.poster_path);
    if (hit?.poster_path) {
      return {
        coverUrl: `https://image.tmdb.org/t/p/w500${hit.poster_path}`,
        coverSource: 'tmdb',
      };
    }
  }
  return null;
}

async function fetchOpenLibraryBookCover(item) {
  const authorLast = (item.creator || '')
    .replace(/\([^)]*\)/g, '')
    .trim()
    .split(/\s+/)
    .pop();
  const titles = [...new Set([item.originalTitle, item.title].filter(Boolean))];

  const attempts = [];
  for (const t of titles) {
    if (authorLast && authorLast.length >= 3) {
      attempts.push({ title: t, author: authorLast });
    }
    attempts.push({ title: t, author: '' });
  }

  for (const att of attempts) {
    const params = new URLSearchParams({ title: att.title, limit: '5' });
    if (att.author) params.set('author', att.author);
    const data = await fetchJson(`https://openlibrary.org/search.json?${params.toString()}`);
    const docs = data?.docs || [];
    const authorNorm = normalizeMatchText(authorLast || '');

    const best =
      docs.find(
        (d) =>
          d.cover_i &&
          (!authorNorm ||
            (Array.isArray(d.author_name) &&
              d.author_name.some((a) => normalizeMatchText(a).includes(authorNorm)))),
      ) ||
      docs.find((d) => d.cover_i);

    if (best?.cover_i) {
      return {
        coverUrl: `https://covers.openlibrary.org/b/id/${best.cover_i}-M.jpg`,
        coverSource: 'openlibrary',
      };
    }
    await sleep(120);
  }
  return null;
}

async function fetchWikipediaMediaCover(item, countryCode) {
  const langs = [...new Set(['en', 'pt', ...(WIKI_LANGS_BY_COUNTRY[countryCode] || [])])].slice(0, 4);
  const orig = (item.originalTitle || '').trim();
  const title = (item.title || '').trim();
  const creator = (item.creator || '').replace(/\([^)]*\)/g, '').trim();
  const year = item.year ? String(item.year).match(/\d{4}/)?.[0] ?? '' : '';

  const queriesByLang = (lang) => {
    const typeHint =
      item.type === 'film' || item.type === 'documentary'
        ? lang === 'pt'
          ? 'filme'
          : 'film'
        : item.type === 'series'
          ? lang === 'pt'
            ? 'série'
            : 'TV series'
          : item.type === 'book'
            ? lang === 'pt'
              ? 'livro'
              : 'novel'
            : lang === 'pt'
              ? 'álbum música'
              : 'album music';

    const list = [];
    if (orig) {
      if (year) list.push(`"${orig}" ${year} ${typeHint}`);
      if (creator) list.push(`"${orig}" ${creator}`);
      list.push(`${orig} ${typeHint}`);
    }
    if (title && title !== orig) {
      if (year) list.push(`"${title}" ${year} ${typeHint}`);
      if (creator) list.push(`"${title}" ${creator}`);
      list.push(`${title} ${typeHint}`);
    }
    if (item.type === 'music' && creator) {
      list.push(creator);
    }
    return [...new Set(list.map((q) => q.trim()).filter((q) => q.length >= 3))];
  };

  const expectedTokens = [
    ...significantTokens(orig),
    ...significantTokens(title),
    ...significantTokens(creator),
  ];

  for (const lang of langs) {
    const queries = queriesByLang(lang).slice(0, 3);
    for (const q of queries) {
      const searchUrl =
        `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
        `&list=search&srlimit=3&srsearch=${encodeURIComponent(q)}`;
      const searchData = await fetchJson(searchUrl);
      const hits = searchData?.query?.search || [];

      for (const hit of hits) {
        if (!hit?.title) continue;
        const combined = normalizeMatchText(`${hit.title} ${stripHtml(hit.snippet) || ''}`);
        const matchesExpected =
          expectedTokens.length === 0 || expectedTokens.some((tok) => combined.includes(tok));
        if (!matchesExpected) continue;

        const pageUrl =
          `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*` +
          `&redirects=1&titles=${encodeURIComponent(hit.title)}` +
          `&prop=pageimages&piprop=thumbnail|name&pithumbsize=500&pilicense=any`;
        const pageData = await fetchJson(pageUrl);
        const page = Object.values(pageData?.query?.pages || {})[0];
        if (!page?.thumbnail?.source) continue;
        if (page.pageimage && BAD_FILE_RE.test(page.pageimage)) continue;

        return {
          coverUrl: cleanWikiThumbUrl(page.thumbnail.source),
          coverSource: 'wikipedia',
        };
      }
      await sleep(100);
    }
  }
  return null;
}

async function enrichSingleCulturalMedia(item, countryCode) {
  const isVideo = item.type === 'film' || item.type === 'series' || item.type === 'documentary';

  if (isVideo) {
    const tmdb = await fetchTmdbPoster(item);
    if (tmdb) return tmdb;
    const wiki = await fetchWikipediaMediaCover(item, countryCode);
    if (wiki) return wiki;
  } else if (item.type === 'book') {
    const ol = await fetchOpenLibraryBookCover(item);
    if (ol) return ol;
    const wiki = await fetchWikipediaMediaCover(item, countryCode);
    if (wiki) return wiki;
  } else {
    const wiki = await fetchWikipediaMediaCover(item, countryCode);
    if (wiki) return wiki;
  }

  // Fallback limpo via Wikimedia Commons (artista, autor ou lugar relacionado)
  const fallbackQueries = [
    item.creator ? `${item.creator}` : null,
    item.originalTitle ? `${item.originalTitle}` : null,
    item.relatedPlaces?.[0] ? `${item.relatedPlaces[0]} ${COUNTRY_NAME_EN[countryCode] || ''}` : null,
  ].filter(Boolean);

  const commons = await searchCommonsPhoto(fallbackQueries);
  if (commons?.photoUrl) {
    return {
      coverUrl: commons.photoUrl,
      coverSource: 'commons',
    };
  }
  return { coverUrl: null, coverSource: null };
}

  // Enriquecer obras culturais (Filmes, Séries, Livros, Música) com capas/pôsteres verificados
  const forceMediaRefetch = forceRefetch || process.argv.includes('--force-media');
  // Título em português pode ser corrigido depois; a obra é a mesma
  const mediaKey = (m) => `${m.type}|${m.originalTitle || m.title}`;
  let enrichedMedia = [];
  if (Array.isArray(overview.culturalMedia) && overview.culturalMedia.length > 0) {
    console.log(
      `[${guideCode}] Enriquecendo ${overview.culturalMedia.length} obra(s) culturais com capas/pôsteres...`,
    );
    enrichedMedia = await processWithConcurrency(overview.culturalMedia, 1, async (item) => {
      const chosen = curated.media[mediaKey(item)];
      if (chosen !== undefined && !(forceMediaRefetch && chosen?.auto)) {
        return { ...item, coverUrl: chosen?.coverUrl ?? null, coverSource: chosen?.coverSource ?? null };
      }
      const cover = await enrichSingleCulturalMedia(item, countryCode);
      if (cover.coverUrl) {
        curated.media[mediaKey(item)] = { ...cover, auto: true };
        foundCount++;
      }
      return {
        ...item,
        coverUrl: cover.coverUrl,
        coverSource: cover.coverSource,
      };
    });
    const coveredCount = enrichedMedia.filter((m) => Boolean(m.coverUrl)).length;
    console.log(
      `[${guideCode}] Capas culturais: ${coveredCount}/${enrichedMedia.length} com capa/pôster.`,
    );
  }

  // Antes do guia: se algo falhar daqui em diante, as fotos achadas já estão guardadas
  if (foundCount > 0) {
    fs.writeFileSync(curatedPath, `${JSON.stringify(curated, null, 1)}\n`, 'utf8');
    console.log(`[${guideCode}] ${foundCount} foto(s) e capa(s) novas registradas em ${curatedPath}.`);
  }

  // Guia em construção: região sem nenhum lugar ainda fica de fora, para não abrir vazia no app
  const regionIdsWithPlaces = new Set(rawPlaces.map((p) => p.regionId));
  const regions = (overview.regions || []).filter((r) => regionIdsWithPlaces.has(r.id));
  const pendingRegions = (overview.regions || []).filter((r) => !regionIdsWithPlaces.has(r.id));
  if (pendingRegions.length > 0) {
    console.log(
      `[${guideCode}] Aviso: ${pendingRegions.length} região(ões) ainda sem lugares, fora do pacote: ` +
        pendingRegions.map((r) => r.name).join(', '),
    );
  }

  // Lista automática (sem curadoria): depois dos curados, sem nota, horário nem preço
  const automaticPath = path.join(countryDir, 'automatic.json');
  if (fs.existsSync(automaticPath)) {
    const automaticos = JSON.parse(fs.readFileSync(automaticPath, 'utf8')).places ?? [];
    for (const p of automaticos) {
      if (seenSlugs.has(p.slug)) continue;
      seenSlugs.add(p.slug);
      const regiao = (overview.regions || []).find((r) => r.id === p.regionId);
      const foto = curated.places[p.slug];
      enrichedPlaces.push({
        wikidataId: p.slug,
        slug: p.slug,
        name: p.name,
        localName: null,
        city: p.city,
        baseCity: p.baseCity,
        countryCode,
        ...(isRegional ? { guideCode } : {}),
        regionId: p.regionId,
        regionName: regiao?.name,
        isOutsideBaseCity: p.isOutsideBaseCity,
        distanceFromBaseKm: p.distanceFromBaseKm,
        estimatedTravelMinutesFromBase: 0,
        category: p.category,
        lat: p.lat,
        lng: p.lng,
        address: null,
        sitelinks: p.languages,
        isUnesco: false,
        // Abaixo de qualquer curado (24 ou mais); os citados em guia vêm antes dos outros
        fameScore: (p.highlight ? 12 : 0) + Math.min(11, p.languages),
        fameTier: 'city_highlight',
        automatic: true,
        highlight: p.highlight,
        textTranslated: p.textTranslated,
        summary: p.summary,
        summaryLang: 'pt',
        practicalTips: null,
        wikipediaUrl: p.wikipediaUrl,
        photoUrl: foto?.photoUrl ?? null,
        photoAuthor: foto?.photoAuthor ?? null,
        photoLicense: foto?.photoLicense ?? null,
        ...doMapa(p),
      });
    }
    console.log(`[${guideCode}] ${automaticos.length} lugares da lista automática.`);
  }

  // Ordenar por fama/ícone decrescente como ordem base padrão
  enrichedPlaces.sort((a, b) => b.fameScore - a.fameScore || a.name.localeCompare(b.name));

  const output = {
    schemaVersion: 'bordo-country-master-v2',
    countryCode,
    ...(isRegional ? { guideCode, bounds: computeBounds(enrichedPlaces) } : {}),
    countryName,
    generatedAt: new Date().toISOString(),
    attributions: {
      wikidata: 'Wikidata (CC0 1.0)',
      wikipedia: 'Wikipedia (CC BY-SA 4.0)',
      commons: 'Wikimedia Commons (autor e licença por foto)',
    },
    overview: {
      currency: overview.currency,
      practicalInfo: overview.practicalInfo,
      monthlyCalendar: overview.monthlyCalendar,
      regions,
      localFoodAndCulture: overview.localFoodAndCulture,
      ...(enrichedMedia.length > 0 ? { culturalMedia: enrichedMedia } : {}),
      ...(overview.historyTimeline?.length > 0 ? { historyTimeline: overview.historyTimeline } : {}),
    },
    places: enrichedPlaces,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
  buildCountriesIndex();

  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`\nConcluído! Salvo em ${outPath} (${sizeKb} KB).`);
  const withPhoto = curatedPhotoCount + wikiPhotoCount + commonsPhotoCount;
  console.log(
    `Resumo de fotos: ${withPhoto}/${enrichedPlaces.length} com foto ` +
      `(Registradas: ${curatedPhotoCount}, Wikipedia: ${wikiPhotoCount}, Commons: ${commonsPhotoCount}, Sem foto: ${missingPhotoCount})`,
  );
  if (missingPhotoCount > 0) {
    console.log(
      'Lugares sem foto:',
      enrichedPlaces.filter((p) => !p.photoUrl).map((p) => `${p.slug} (${p.name})`),
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
