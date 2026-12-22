#!/usr/bin/env node
/**
 * Gera os catálogos estáticos offline de recomendações de lugares (sem IA e sem API paga)
 * para os 5 países desta versão: BA, RS, HU, PL e CZ.
 *
 * Fontes abertas com atribuição preservada:
 * - Wikidata (CC0 1.0) via SPARQL: coordenadas, categoria, sitelinks e flag UNESCO.
 * - Wikipedia (CC BY-SA 4.0): resumo em português com fallback em inglês.
 * - Wikimedia Commons: miniatura (thumburl), autor e licença de cada foto.
 *
 * Uso: node scripts/build-recommendations.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../apps/web/public/recommendations');

const USER_AGENT = 'BordoTravelApp/1.0 (https://github.com/erickmwc/bordo; offline travel guide)';

const COUNTRIES = [
  { code: 'BA', qid: 'Q225', namePt: 'Bósnia e Herzegovina', minSitelinks: 4 },
  { code: 'RS', qid: 'Q403', namePt: 'Sérvia', minSitelinks: 5 },
  { code: 'HU', qid: 'Q28', namePt: 'Hungria', minSitelinks: 8 },
  { code: 'PL', qid: 'Q36', namePt: 'Polônia', minSitelinks: 12 },
  { code: 'CZ', qid: 'Q213', namePt: 'República Tcheca', minSitelinks: 10 },
];

// Mapeamento de QIDs de tipo no Wikidata para as categorias do Bordo
const TYPE_TO_CATEGORY = {
  // Museus
  Q33506: 'museum',
  Q207694: 'museum',
  Q16735822: 'museum',
  Q2772772: 'museum',
  // Monumentos, castelos, palácios, pontes, fortalezas
  Q4989906: 'monument',
  Q23413: 'monument',
  Q16560: 'monument',
  Q57821: 'monument',
  Q12280: 'monument',
  Q839954: 'monument',
  Q751876: 'monument',
  // Parques e jardins
  Q22698: 'park',
  Q46169: 'park',
  Q1107656: 'park',
  Q22746: 'park',
  Q167346: 'park',
  // Mirantes e torres
  Q6017969: 'viewpoint',
  Q1440300: 'viewpoint',
  Q12518: 'viewpoint',
  // Igrejas, catedrais, mesquitas, sinagogas, mosteiros
  Q16970: 'church',
  Q2977: 'church',
  Q32815: 'church',
  Q34627: 'church',
  Q44613: 'church',
  Q160742: 'church',
  Q317557: 'church',
  // Memoriais
  Q5003624: 'memorial',
  Q575759: 'memorial',
  // Atrações gerais (praças, teatros, óperas, bibliotecas, mercados, termas)
  Q570116: 'attraction',
  Q174782: 'attraction',
  Q24354: 'attraction',
  Q153562: 'attraction',
  Q7075: 'attraction',
  Q330284: 'attraction',
  Q6581615: 'attraction',
};

// Normalização amigável de cidades principais para português
const CITY_NAME_NORMALIZE = {
  Beograd: 'Belgrado',
  Belgrade: 'Belgrado',
  'City of Belgrade': 'Belgrado',
  'Grad Beograd': 'Belgrado',
  'Stari Grad': 'Belgrado',
  'Novi Beograd': 'Belgrado',
  Vračar: 'Belgrado',
  Savski: 'Belgrado',
  Zemun: 'Belgrado',
  Budapest: 'Budapeste',
  'District V': 'Budapeste',
  'Belváros-Lipótváros': 'Budapeste',
  'Budavár': 'Budapeste',
  'Terézváros': 'Budapeste',
  'Erzsébetváros': 'Budapeste',
  'Zugló': 'Budapeste',
  'Kraków': 'Cracóvia',
  Krakow: 'Cracóvia',
  Cracow: 'Cracóvia',
  Warsaw: 'Varsóvia',
  Warszawa: 'Varsóvia',
  Prague: 'Praga',
  Praha: 'Praga',
  'Prague 1': 'Praga',
  'Prague 2': 'Praga',
  'Prague 6': 'Praga',
  'Prague 7': 'Praga',
  'Old Town': 'Praga',
  'Malá Strana': 'Praga',
  Hradčany: 'Praga',
  'New Town': 'Praga',
  'Stari Grad, Sarajevo': 'Sarajevo',
  'Centar, Sarajevo': 'Sarajevo',
  'Novo Sarajevo': 'Sarajevo',
  'Novi Grad, Sarajevo': 'Sarajevo',
  Ilidža: 'Sarajevo',
  'Wrocław': 'Wrocław',
  'Gdańsk': 'Gdańsk',
};

// Coordenadas aproximadas dos principais polos para atribuir cidade quando P131 vem como distrito/município
const MAJOR_CITY_CENTERS = {
  BA: [
    { name: 'Sarajevo', lat: 43.8563, lng: 18.4131, radiusKm: 18 },
    { name: 'Mostar', lat: 43.3438, lng: 17.8078, radiusKm: 16 },
    { name: 'Banja Luka', lat: 44.7722, lng: 17.191, radiusKm: 16 },
    { name: 'Jajce', lat: 44.342, lng: 17.2706, radiusKm: 12 },
    { name: 'Višegrad', lat: 43.7826, lng: 19.2926, radiusKm: 12 },
    { name: 'Trebinje', lat: 42.7119, lng: 18.3436, radiusKm: 12 },
  ],
  RS: [
    { name: 'Belgrado', lat: 44.8125, lng: 20.4612, radiusKm: 22 },
    { name: 'Novi Sad', lat: 45.2671, lng: 19.8335, radiusKm: 16 },
    { name: 'Niš', lat: 43.3209, lng: 21.8958, radiusKm: 16 },
    { name: 'Subotica', lat: 46.1, lng: 19.6667, radiusKm: 15 },
  ],
  HU: [
    { name: 'Budapeste', lat: 47.4979, lng: 19.0402, radiusKm: 20 },
    { name: 'Szentendre', lat: 47.6694, lng: 19.0756, radiusKm: 8 },
    { name: 'Eger', lat: 47.9025, lng: 20.3772, radiusKm: 12 },
    { name: 'Pécs', lat: 46.0727, lng: 18.2323, radiusKm: 12 },
    { name: 'Szeged', lat: 46.253, lng: 20.1414, radiusKm: 12 },
    { name: 'Esztergom', lat: 47.7853, lng: 18.7425, radiusKm: 10 },
  ],
  PL: [
    { name: 'Cracóvia', lat: 50.0647, lng: 19.945, radiusKm: 18 },
    { name: 'Varsóvia', lat: 52.2297, lng: 21.0122, radiusKm: 22 },
    { name: 'Gdańsk', lat: 54.352, lng: 18.6466, radiusKm: 16 },
    { name: 'Wrocław', lat: 51.1079, lng: 17.0385, radiusKm: 16 },
    { name: 'Poznań', lat: 52.4064, lng: 16.9252, radiusKm: 15 },
    { name: 'Wieliczka', lat: 49.9871, lng: 20.0647, radiusKm: 7 },
    { name: 'Oświęcim', lat: 50.0344, lng: 19.2098, radiusKm: 10 },
  ],
  CZ: [
    { name: 'Praga', lat: 50.0755, lng: 14.4378, radiusKm: 18 },
    { name: 'Český Krumlov', lat: 48.8127, lng: 14.3175, radiusKm: 10 },
    { name: 'Brno', lat: 49.1951, lng: 16.6068, radiusKm: 15 },
    { name: 'Karlovy Vary', lat: 50.2327, lng: 12.8712, radiusKm: 12 },
    { name: 'Kutná Hora', lat: 49.9484, lng: 15.2682, radiusKm: 10 },
    { name: 'Olomouc', lat: 49.5938, lng: 17.2509, radiusKm: 12 },
  ],
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function resolveCityName(countryCode, rawCity, lat, lng) {
  const centers = MAJOR_CITY_CENTERS[countryCode] ?? [];
  for (const c of centers) {
    if (haversineKm(lat, lng, c.lat, c.lng) <= c.radiusKm) {
      return c.name;
    }
  }
  if (!rawCity) return null;
  if (CITY_NAME_NORMALIZE[rawCity]) return CITY_NAME_NORMALIZE[rawCity];
  for (const [k, v] of Object.entries(CITY_NAME_NORMALIZE)) {
    if (rawCity.toLowerCase().includes(k.toLowerCase())) return v;
  }
  return rawCity;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function computeFame(sitelinks, isUnesco) {
  const fameScore = sitelinks + (isUnesco ? 25 : 0);
  let fameTier = 'hidden_gem';
  if (isUnesco || fameScore >= 40) {
    fameTier = 'world_famous';
  } else if (fameScore >= 14) {
    fameTier = 'city_highlight';
  }
  return { fameScore, fameTier };
}

function parseWktPoint(wkt) {
  const match = /Point\((-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\)/i.exec(wkt || '');
  if (!match) return null;
  return { lng: Number(match[1]), lat: Number(match[2]) };
}

async function fetchJsonWithRetry(url, options = {}, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(40_000),
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(options.headers || {}),
        },
      });
      if (res.status === 429 || res.status >= 500) {
        await sleep(1500 * attempt);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} em ${url}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      await sleep(1200 * attempt);
    }
  }
  throw lastErr;
}

async function queryWikidataCountry(country) {
  const typeValues = Object.keys(TYPE_TO_CATEGORY)
    .map((q) => `wd:${q}`)
    .join(' ');

  const sparql = `
SELECT DISTINCT ?item ?itemLabel ?type ?coord ?sitelinks ?isUnesco ?image ?adminLabel ?ptArticle ?enArticle WHERE {
  {
    SELECT ?item ?type ?coord ?sitelinks WHERE {
      VALUES ?type { ${typeValues} }
      ?item wdt:P17 wd:${country.qid} .
      ?item wdt:P31 ?type .
      ?item wdt:P625 ?coord .
      ?item wikibase:sitelinks ?sitelinks .
      FILTER(?sitelinks >= ${country.minSitelinks})
    }
    ORDER BY DESC(?sitelinks)
    LIMIT 180
  }
  BIND(EXISTS { ?item wdt:P1435 wd:Q9259 . } AS ?isUnesco)
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?item wdt:P131 ?admin . }
  OPTIONAL {
    ?ptArticle schema:about ?item ;
               schema:isPartOf <https://pt.wikipedia.org/> .
  }
  OPTIONAL {
    ?enArticle schema:about ?item ;
               schema:isPartOf <https://en.wikipedia.org/> .
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "pt,en,bs,sr,hu,pl,cs". }
}
ORDER BY DESC(?sitelinks)
LIMIT 220
`;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const data = await fetchJsonWithRetry(url, {
    headers: { Accept: 'application/sparql-results+json' },
  });

  const bindings = data?.results?.bindings ?? [];
  const byQid = new Map();

  for (const row of bindings) {
    const itemUri = row.item?.value;
    const qid = itemUri?.split('/').pop();
    if (!qid) continue;

    const coords = parseWktPoint(row.coord?.value);
    if (!coords) continue;

    const label = row.itemLabel?.value?.trim();
    if (!label || /^Q\d+$/.test(label)) continue;

    const typeQid = row.type?.value?.split('/').pop();
    const category = TYPE_TO_CATEGORY[typeQid] ?? 'attraction';
    const sitelinks = Number(row.sitelinks?.value ?? 0);
    const isUnesco = row.isUnesco?.value === 'true';
    const imageUri = row.image?.value ?? null;
    const imageFile = imageUri ? decodeURIComponent(imageUri.split('/').pop() || '') : null;
    const adminLabel = row.adminLabel?.value ?? null;
    const ptUrl = row.ptArticle?.value ?? null;
    const enUrl = row.enArticle?.value ?? null;

    if (!byQid.has(qid)) {
      byQid.set(qid, {
        wikidataId: qid,
        name: label,
        category,
        lat: Number(coords.lat.toFixed(5)),
        lng: Number(coords.lng.toFixed(5)),
        sitelinks,
        isUnesco,
        imageFile,
        rawCity: adminLabel && !/^Q\d+$/.test(adminLabel) ? adminLabel : null,
        ptUrl,
        enUrl,
      });
    } else {
      const existing = byQid.get(qid);
      if (isUnesco) existing.isUnesco = true;
      if (!existing.imageFile && imageFile) existing.imageFile = imageFile;
      if (!existing.ptUrl && ptUrl) existing.ptUrl = ptUrl;
      if (!existing.enUrl && enUrl) existing.enUrl = enUrl;
      if (existing.category === 'attraction' && category !== 'attraction') {
        existing.category = category;
      }
    }
  }

  // Selecionar até 65 lugares equilibrando famosos, destaques e joias escondidas
  const all = Array.from(byQid.values()).map((item) => {
    const city = resolveCityName(country.code, item.rawCity, item.lat, item.lng) || country.namePt;
    const { fameScore, fameTier } = computeFame(item.sitelinks, item.isUnesco);
    return { ...item, city, fameScore, fameTier };
  });

  all.sort((a, b) => b.fameScore - a.fameScore);
  const worldFamous = all.filter((p) => p.fameTier === 'world_famous').slice(0, 22);
  const highlights = all.filter((p) => p.fameTier === 'city_highlight').slice(0, 26);
  const hiddenGems = all.filter((p) => p.fameTier === 'hidden_gem').slice(0, 18);

  const selected = [...worldFamous, ...highlights, ...hiddenGems];
  // Se algum tier teve poucos itens, completar com o restante ordenado por fama
  const seen = new Set(selected.map((s) => s.wikidataId));
  for (const item of all) {
    if (selected.length >= 60) break;
    if (!seen.has(item.wikidataId)) {
      seen.add(item.wikidataId);
      selected.push(item);
    }
  }

  return selected;
}

function titleFromWikiUrl(wikiUrl) {
  if (!wikiUrl) return null;
  const part = wikiUrl.split('/wiki/')[1];
  return part ? decodeURIComponent(part).replace(/_/g, ' ') : null;
}

async function fetchWikipediaSummaries(lang, titles) {
  const out = new Map();
  const unique = Array.from(new Set(titles.filter(Boolean)));

  for (let i = 0; i < unique.length; i += 20) {
    const batch = unique.slice(i, i + 20);
    const url =
      `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts` +
      `&exintro=1&explaintext=1&exsentences=3&redirects=1&format=json&origin=*` +
      `&titles=${encodeURIComponent(batch.join('|'))}`;
    try {
      const json = await fetchJsonWithRetry(url);
      const normalized = new Map();
      for (const n of json?.query?.normalized ?? []) {
        normalized.set(n.to, n.from);
      }
      const redirects = new Map();
      for (const r of json?.query?.redirects ?? []) {
        redirects.set(r.to, r.from);
      }
      const pages = Object.values(json?.query?.pages ?? {});
      for (const page of pages) {
        const extract = String(page.extract || '').trim();
        if (!extract) continue;
        const clean = extract.length > 360 ? `${extract.slice(0, 357).trim()}…` : extract;
        const title = page.title;
        out.set(title, clean);
        const redirFrom = redirects.get(title);
        if (redirFrom) out.set(redirFrom, clean);
        const normFrom = normalized.get(redirFrom || title);
        if (normFrom) out.set(normFrom, clean);
      }
    } catch (err) {
      console.warn(`Aviso Wikipedia (${lang}):`, err.message);
    }
    await sleep(250);
  }
  return out;
}

async function fetchCommonsMetadata(fileNames) {
  const out = new Map();
  const unique = Array.from(new Set(fileNames.filter(Boolean)));

  for (let i = 0; i < unique.length; i += 20) {
    const batch = unique.slice(i, i + 20);
    const titlesParam = batch.map((f) => (f.startsWith('File:') ? f : `File:${f}`)).join('|');
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo` +
      `&iiprop=url|extmetadata&iiurlwidth=640&format=json&origin=*` +
      `&titles=${encodeURIComponent(titlesParam)}`;
    try {
      const json = await fetchJsonWithRetry(url);
      const normalized = new Map();
      for (const n of json?.query?.normalized ?? []) {
        normalized.set(n.to, n.from);
      }
      const pages = Object.values(json?.query?.pages ?? {});
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info) continue;
        const meta = info.extmetadata ?? {};
        const photoUrl = info.thumburl || info.url || null;
        const rawAuthor = meta.Artist?.value || meta.Credit?.value || 'Autor desconhecido';
        const author = stripHtml(rawAuthor).slice(0, 100) || 'Wikimedia Commons';
        const license =
          stripHtml(meta.LicenseShortName?.value || meta.UsageTerms?.value || 'Wikimedia Commons')
            .slice(0, 60) || 'Wikimedia Commons';

        const value = { photoUrl, photoAuthor: author, photoLicense: license };
        const cleanTitle = String(page.title || '').replace(/^File:/i, '');
        out.set(cleanTitle, value);
        out.set(cleanTitle.replace(/ /g, '_'), value);
        const normFrom = normalized.get(page.title);
        if (normFrom) {
          const cleanNorm = normFrom.replace(/^File:/i, '');
          out.set(cleanNorm, value);
          out.set(cleanNorm.replace(/ /g, '_'), value);
        }
      }
    } catch (err) {
      console.warn('Aviso Wikimedia Commons:', err.message);
    }
    await sleep(250);
  }
  return out;
}

async function buildCountry(country) {
  console.log(`\n[${country.code}] Consultando Wikidata para ${country.namePt} (${country.qid})…`);
  const candidates = await queryWikidataCountry(country);
  console.log(`[${country.code}] ${candidates.length} lugares selecionados. Buscando resumos Wikipedia (pt → en)…`);

  const ptTitles = candidates.map((c) => titleFromWikiUrl(c.ptUrl)).filter(Boolean);
  const ptSummaries = await fetchWikipediaSummaries('pt', ptTitles);

  const missingPtEnTitles = candidates
    .filter((c) => {
      const ptTitle = titleFromWikiUrl(c.ptUrl);
      return !ptTitle || !ptSummaries.has(ptTitle);
    })
    .map((c) => titleFromWikiUrl(c.enUrl))
    .filter(Boolean);

  const enSummaries = await fetchWikipediaSummaries('en', missingPtEnTitles);

  console.log(`[${country.code}] Buscando metadados de fotos no Wikimedia Commons…`);
  const imageFiles = candidates.map((c) => c.imageFile).filter(Boolean);
  const commonsMeta = await fetchCommonsMetadata(imageFiles);

  const places = candidates.map((c) => {
    const ptTitle = titleFromWikiUrl(c.ptUrl);
    const enTitle = titleFromWikiUrl(c.enUrl);
    let summary = ptTitle ? ptSummaries.get(ptTitle) ?? null : null;
    let summaryLang = summary ? 'pt' : null;
    if (!summary && enTitle) {
      summary = enSummaries.get(enTitle) ?? null;
      summaryLang = summary ? 'en' : null;
    }

    const media = c.imageFile
      ? commonsMeta.get(c.imageFile) || commonsMeta.get(c.imageFile.replace(/_/g, ' ')) || null
      : null;

    return {
      wikidataId: c.wikidataId,
      name: c.name,
      city: c.city,
      countryCode: country.code,
      category: c.category,
      lat: c.lat,
      lng: c.lng,
      sitelinks: c.sitelinks,
      isUnesco: c.isUnesco,
      fameScore: c.fameScore,
      fameTier: c.fameTier,
      summary,
      summaryLang,
      wikipediaUrl: c.ptUrl || c.enUrl || null,
      photoUrl: media?.photoUrl ?? null,
      photoAuthor: media?.photoAuthor ?? null,
      photoLicense: media?.photoLicense ?? null,
    };
  });

  const payload = {
    countryCode: country.code,
    countryName: country.namePt,
    generatedAt: new Date().toISOString(),
    attributions: {
      wikidata: 'Wikidata (CC0 1.0)',
      wikipedia: 'Wikipedia (CC BY-SA 4.0)',
      commons: 'Wikimedia Commons (autor e licença por foto)',
    },
    places,
  };

  await mkdir(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, `${country.code}.json`);
  await writeFile(outPath, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(
    `[${country.code}] Salvo ${outPath} (${places.length} lugares; ` +
      `${places.filter((p) => p.fameTier === 'world_famous').length} famosos, ` +
      `${places.filter((p) => p.fameTier === 'city_highlight').length} destaques, ` +
      `${places.filter((p) => p.fameTier === 'hidden_gem').length} joias escondidas)`,
  );
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filterCodes = onlyArg
    ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim().toUpperCase()))
    : null;

  const targets = filterCodes
    ? COUNTRIES.filter((c) => filterCodes.has(c.code))
    : COUNTRIES;

  for (const country of targets) {
    await buildCountry(country);
    await sleep(600);
  }
  console.log('\nCatálogos offline gerados com sucesso!');
}

main().catch((err) => {
  console.error('Erro ao gerar recomendações:', err);
  process.exit(1);
});
