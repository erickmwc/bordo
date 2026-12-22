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
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCountriesIndex } from './build-countries-index.mjs';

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
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, retries = 4) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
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
};

const COUNTRY_NAME_EN = {
  BA: 'Bosnia',
  RS: 'Serbia',
  PL: 'Poland',
  HU: 'Hungary',
  CZ: 'Czech Republic',
};

/**
 * Busca foto e URL oficial na Wikipédia a partir de um `wikipediaTitle`.
 */
async function fetchFromWikipedia(wikipediaTitle, countryCode = 'BA') {
  const langs = WIKI_LANGS_BY_COUNTRY[countryCode] || ['en', 'pt'];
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
  const hidden = place.scores?.hiddenGem ?? 0;
  if (place.isUnesco || iconic >= 8) return 'world_famous';
  if (iconic >= 5 || hidden < 6) return 'city_highlight';
  return 'hidden_gem';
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

function buildCommonsQueriesForPlace(place, countryCode = 'BA') {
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
  // Fallback temático pela cidade + país
  const countryEn = COUNTRY_NAME_EN[countryCode] || '';
  if (baseCity) {
    queries.push(`${baseCity} ${countryEn}`.trim());
  }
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

async function main() {
  const countryCode = (process.argv[2] || 'BA').toUpperCase();
  const countryDir = path.join(ROOT, 'data', 'countries', countryCode);
  const fullPath = path.join(countryDir, 'full.json');
  const overviewPath = path.join(countryDir, 'overview.json');
  const regionsDir = path.join(countryDir, 'regions');
  const outPath = path.join(ROOT, 'apps', 'web', 'public', 'recommendations', `${countryCode}.json`);

  let overview = null;
  let countryName = countryCode;
  const rawPlaces = [];
  const seenSlugs = new Set();
  let duplicateSlugs = 0;
  let sourceCount = 0;

  if (fs.existsSync(fullPath)) {
    const fullDoc = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    overview = fullDoc.overview || fullDoc;
    countryName = fullDoc.countryName || overview.countryName || countryCode;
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
    countryName = overview.countryName || countryCode;
  } else {
    console.error(`Arquivo não encontrado: ${fullPath} nem ${overviewPath}`);
    process.exit(1);
  }

  if (fs.existsSync(regionsDir)) {
    const regionFiles = fs
      .readdirSync(regionsDir)
      .filter((f) => f.endsWith('.json'))
      .sort();

    for (const file of regionFiles) {
      sourceCount++;
      const fileBase = file.replace(/\.json$/, '');
      const regionData = JSON.parse(fs.readFileSync(path.join(regionsDir, file), 'utf8'));
      const canonicalRegion = resolveCanonicalRegion(fileBase, regionData, overview.regions || []);

      for (const p of regionData.places || []) {
        if (!p.slug || seenSlugs.has(p.slug)) {
          duplicateSlugs++;
          continue;
        }
        seenSlugs.add(p.slug);
        rawPlaces.push({
          ...p,
          countryCode,
          regionId: canonicalRegion.id,
          regionName: canonicalRegion.name,
        });
      }
    }
  }

  if (duplicateSlugs > 0) {
    console.log(`[${countryCode}] Aviso: ${duplicateSlugs} slug(s) duplicado(s) ignorado(s) na fusão dos lotes.`);
  }

  const forceRefetch = process.argv.includes('--force');
  const existingBySlug = new Map();
  if (!forceRefetch && fs.existsSync(outPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (prev?.schemaVersion === 'bordo-country-master-v2' && Array.isArray(prev.places)) {
        for (const ep of prev.places) {
          if (ep.slug && ep.photoUrl) {
            existingBySlug.set(ep.slug, ep);
          }
        }
      }
    } catch {
      // ignora cache anterior inválido
    }
  }

  console.log(
    `[${countryCode}] Enriquecendo ${rawPlaces.length} lugares de ${sourceCount} arquivo(s) ` +
      `(reaproveitando ${existingBySlug.size} fotos já verificadas)...`,
  );

  let wikiPhotoCount = 0;
  let commonsPhotoCount = 0;
  let cachedPhotoCount = 0;
  let missingPhotoCount = 0;

  const enrichedPlaces = await processWithConcurrency(rawPlaces, 3, async (p, idx) => {
    const cached = existingBySlug.get(p.slug);
    let photoUrl = cached?.photoUrl ?? null;
    let photoAuthor = cached?.photoAuthor ?? null;
    let photoLicense = cached?.photoLicense ?? null;
    let wikipediaUrl = cached?.wikipediaUrl ?? null;
    let sitelinks = cached?.sitelinks ?? 0;

    if (photoUrl) {
      cachedPhotoCount++;
    } else {
      if (p.wikipediaTitle) {
        const wiki = await fetchFromWikipedia(p.wikipediaTitle, countryCode);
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
        const queries = buildCommonsQueriesForPlace(p, countryCode);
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
    }

    if ((idx + 1) % 25 === 0 || idx === rawPlaces.length - 1) {
      console.log(
        `  Progresso: ${idx + 1}/${rawPlaces.length} ` +
          `(Cache: ${cachedPhotoCount}, Wiki: ${wikiPhotoCount}, Commons: ${commonsPhotoCount}, Sem foto: ${missingPhotoCount})`,
      );
    }

    return {
      // Campos compatíveis com o catálogo v1 (Descobrir + Autoplanejador + Dexie)
      wikidataId: p.slug,
      slug: p.slug,
      name: p.name,
      localName: p.localName ?? null,
      city: p.city,
      baseCity: p.baseCity ?? p.city,
      countryCode,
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
    };
  });

  // Ordenar por fama/ícone decrescente como ordem base padrão
  enrichedPlaces.sort((a, b) => b.fameScore - a.fameScore || a.name.localeCompare(b.name));

  const output = {
    schemaVersion: 'bordo-country-master-v2',
    countryCode,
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
      regions: overview.regions,
      localFoodAndCulture: overview.localFoodAndCulture,
      ...(Array.isArray(overview.culturalMedia) && overview.culturalMedia.length > 0
        ? { culturalMedia: overview.culturalMedia }
        : {}),
    },
    places: enrichedPlaces,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
  buildCountriesIndex();

  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`\nConcluído! Salvo em ${outPath} (${sizeKb} KB).`);
  const withPhoto = cachedPhotoCount + wikiPhotoCount + commonsPhotoCount;
  console.log(
    `Resumo de fotos: ${withPhoto}/${enrichedPlaces.length} com foto ` +
      `(Cache: ${cachedPhotoCount}, Wikipedia: ${wikiPhotoCount}, Commons: ${commonsPhotoCount}, Sem foto: ${missingPhotoCount})`,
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
