/**
 * Fotos candidatas dos lugares de um guia novo, sem IA: o pedido chega num arquivo do GitHub, e o
 * resultado sai em /candidatas/<id>/ (index.json e miniaturas) para alguém olhar e escolher.
 * Some sozinho quando o prazo acaba ou o pedido sai do arquivo.
 */
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { distanciaM } from '../../scripts/coleta/comum.mjs';
import { palavrasDoNome } from '../../scripts/coleta/posicoes.mjs';
import { readJson, writeJson } from './comum.mjs';
import { downloadPhotos } from './fotos.mjs';
import { createWikimedia, inBatches, SearchBusy } from './wikimedia.mjs';

const COMMONS = 'commons.wikimedia.org';
const MAX_DAYS = 14;
const MAX_PLACES = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FILES_PER_LIST = '50';
/** Categoria com menos arquivos que isto: vale olhar também as subcategorias */
const FEW_FILES = 8;
const MAX_SUBCATEGORIES = 3;
const SEARCH_REFUSALS_TO_STOP = 3;

const ID = /^[A-Z]{2}(-[A-Z]{2})?-[a-z0-9-]{1,40}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LANG = /^[a-z]{2,3}$/;

const BAD_FILE =
  /\.(svg|pdf|tiff?|djvu|gif|webm|og[gv])$|\b(flag|coat of arms|grb|mapa?|map of|location|locator|logo|icon|emblem|stamp|signature|diagram|chart|plan|floor ?plan|plaque|poster|scan)\b/i;
const FREE_LICENSE =
  /^(cc0|cc[ -]by(-sa)?[ -]\d|public domain|pd\b|no restrictions|attribution\b)/i;
/** Dizem o tipo do lugar, não qual é ele: "Manastir Savina" só é provado por "Savina" */
const GENERIC = new Set(
  `museum muzej museu church crkva igreja kostel monastery manastir mosteiro cathedral katedrala
  catedral restaurant restoran restaurante resto konoba bar cafe fortress fort tvrdava fortaleza
  castle castelo zamek grad grada gradski city town cidade stari stara old velha village selo vila
  lake jezero lago cave pecina gruta bridge most ponte park national nacionalni parque st saint sveti
  svetog sveta sao santa walls bedemi muralhas rafting nekropola hotel tower kula torre square trg`.split(
    /\s+/,
  ),
);

const text = (value, max = 200) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Confere o pedido inteiro antes de qualquer consulta; `null` = pedido inválido. */
export function readRequest(raw, now) {
  const createdAt = Date.parse(raw?.criadoEm ?? '');
  const days = Math.min(MAX_DAYS, Number(raw?.dias) || 5);
  if (!ID.test(raw?.id ?? '') || Number.isNaN(createdAt) || !Array.isArray(raw.lugares))
    return null;
  if (raw.lugares.length === 0 || raw.lugares.length > MAX_PLACES) return null;
  const places = raw.lugares.map((p) => ({
    slug: p?.slug,
    names: [...new Set((p?.nomes ?? []).map((n) => text(n)).filter(Boolean))].slice(0, 12),
    city: text(p?.cidade),
    lat: p?.lat,
    lng: p?.lng,
    radiusKm: Math.min(20, Math.max(0.1, Number(p?.raioKm) || 1)),
    title: text(p?.wikipediaTitle) || null,
    lang: LANG.test(p?.wikipediaLang ?? '') ? p.wikipediaLang : 'en',
  }));
  const valid = places.every(
    (p) =>
      SLUG.test(p.slug ?? '') &&
      p.names.length > 0 &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180,
  );
  if (!valid || new Set(places.map((p) => p.slug)).size !== places.length) return null;
  return {
    id: raw.id,
    langs: [...new Set((raw.idiomas ?? ['en']).filter((l) => LANG.test(l)))].slice(0, 6),
    perPlace: Math.min(10, Math.max(1, Math.round(Number(raw.porLugar) || 3))),
    // Pedido com data no futuro não ganha prazo maior
    expiresAt: Math.min(createdAt, now) + days * DAY_MS,
    places,
  };
}

const cleanTitle = (title) =>
  title
    .replace(/[|#<>[\]{}_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const stripHtml = (value) =>
  (value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** "jezero" e "jezera", "Budva" e "Budve": a mesma palavra em outra forma. */
function sameWord(a, b) {
  if (a === b) return true;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const ending = Math.max(a.length, b.length) - i;
  return (i >= 5 && ending <= 2) || (i === 4 && ending <= 1);
}

/** "Tivatska", de Tivat: diz a cidade, não o lugar. */
const fromCity = (word, city) =>
  sameWord(word, city) || (city.length >= 5 && word.startsWith(city.slice(0, -1)));

/** O título ou a descrição do arquivo cita o lugar? Palavra genérica sozinha não vale. */
export function citesPlace(place, fileText) {
  const words = [...palavrasDoNome(fileText)];
  const has = (word) => words.some((w) => sameWord(word, w));
  const cityWords = [...palavrasDoNome(place.city)];
  return [...place.names, ...(place.title ? [place.title] : [])].some((name) => {
    const all = [...palavrasDoNome(name)];
    const own = all.filter((w) => !GENERIC.has(w) && !cityWords.some((c) => fromCity(w, c)));
    if (own.some((w) => w.length >= 4)) return own.every(has);
    // "Muzej grada Budve", "Stari grad", "Or'O": sem nome próprio claro, só tudo com a cidade
    return all.length > 0 && all.every(has) && cityWords.every(has);
  });
}

/** Arquivo do Commons pronto para comparar, ou `null` se não serve como foto. */
export function readFile(page) {
  const info = page.imageinfo?.[0];
  const name = page.title?.replace(/^File:/, '') ?? '';
  if (!info || BAD_FILE.test(name.replaceAll('_', ' '))) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) return null;
  const ratio = info.width / info.height;
  if (!(info.width >= 800 && info.height >= 500 && ratio >= 0.65 && ratio <= 2.8)) return null;

  const meta = (key) => stripHtml(info.extmetadata?.[key]?.value);
  const license = meta('LicenseShortName') || meta('UsageTerms');
  const author = meta('Artist') || meta('Credit');
  if (!FREE_LICENSE.test(license) || !author) return null;

  const photoUrl = (info.thumburl || info.url).split('?')[0];
  const coordinates = page.coordinates?.[0];
  return {
    name,
    photoUrl,
    // Tamanho padrão da Wikimedia; foto menor que 960 px vem no tamanho original
    previewUrl: photoUrl.replace(/\/960px-/, '/500px-'),
    source: info.descriptionurl,
    author: author.slice(0, 90),
    license: license.slice(0, 48),
    description: meta('ImageDescription').slice(0, 300),
    awarded: /featured|quality|valued/i.test(meta('Assessments')),
    width: info.width,
    ratio,
    position: coordinates ? { lat: coordinates.lat, lng: coordinates.lon } : null,
  };
}

/**
 * As melhores fotos de um lugar. Precisa de prova: ser a imagem do artigo, estar na categoria
 * ligada a ele ou citar o lugar. Foto tirada longe demais nunca entra.
 */
export function rankFiles(place, found, count) {
  const candidates = [];
  const seen = new Set();
  for (const { page, from } of found) {
    const file = readFile(page);
    if (!file || seen.has(file.name)) continue;
    seen.add(file.name);
    const km = file.position ? distanciaM(place, file.position) / 1000 : null;
    if (km !== null && km > place.radiusKm) continue;
    const cites = citesPlace(place, `${file.name} ${file.description}`);
    if (from !== 'artigo' && from !== 'categoria' && !cites) continue;
    const score =
      (from === 'artigo' ? 5 : 0) +
      (cites ? 3 : 0) +
      (km !== null ? 1 : 0) +
      (file.awarded ? 3 : 0) +
      (file.ratio >= 1.2 && file.ratio <= 1.9 ? 1 : 0) +
      (file.width >= 1600 ? 1 : 0);
    candidates.push({ ...file, from, cites, km, score });
  }
  candidates.sort((a, b) => b.score - a.score);

  // Dez fotos da mesma série dizem o mesmo: primeiro uma de cada
  const series = new Set();
  const first = [];
  const rest = [];
  for (const c of candidates) {
    const key = `${c.author} ${c.name.replace(/\.\w+$/, '').replace(/[\d\W_]+/g, '')}`;
    (series.has(key) ? rest : first).push(c);
    series.add(key);
  }
  return [...first, ...rest].slice(0, count).map((c) => ({
    photoUrl: c.photoUrl,
    previewUrl: c.previewUrl,
    photoAuthor: c.author,
    photoLicense: c.license,
    source: c.source,
    descricao: c.description,
    origem: c.from,
    citaOLugar: c.cites,
    distanciaKm: c.km === null ? null : Number(c.km.toFixed(2)),
  }));
}

/** Artigo de cada lugar: o indicado, ou um de mesmo nome cuja posição confirme. */
async function findArticles(wiki, { places, langs }, warn) {
  const articles = new Map();
  for (const lang of new Set([...langs, ...places.filter((p) => p.title).map((p) => p.lang)])) {
    const wanted = new Map();
    for (const place of places) {
      if (place.title && place.lang === lang) wanted.set(place, [cleanTitle(place.title)]);
      else if (!place.title && !articles.has(place.slug)) {
        wanted.set(place, place.names.map(cleanTitle).filter(Boolean));
      }
    }
    const byTitle = new Map();
    for (const titles of inBatches([...new Set([...wanted.values()].flat())])) {
      const { pages, redirects } = await wiki.pages(`${lang}.wikipedia.org`, {
        titles: titles.join('|'),
        redirects: '1',
        prop: 'pageimages|pageprops|coordinates|info',
        piprop: 'name',
        pilimit: '50',
        colimit: 'max',
        ppprop: 'wikibase_item|disambiguation',
        inprop: 'url',
      });
      const found = new Map(pages.filter((p) => !p.missing && !p.invalid).map((p) => [p.title, p]));
      const next = new Map(redirects.map((r) => [r.from, r.to]));
      for (const title of titles) {
        let final = title;
        for (let i = 0; i < 4 && next.has(final); i++) final = next.get(final);
        if (found.has(final)) byTitle.set(title, found.get(final));
      }
    }
    for (const [place, titles] of wanted) {
      for (const title of titles) {
        const page = byTitle.get(title);
        if (!page || page.pageprops?.disambiguation !== undefined) continue;
        const at = page.coordinates?.[0];
        const km = at ? distanciaM(place, { lat: at.lat, lng: at.lon }) / 1000 : null;
        if (!place.title && !(km !== null && km <= place.radiusKm)) continue;
        articles.set(place.slug, {
          url: page.fullurl,
          item: page.pageprops?.wikibase_item ?? null,
          image: page.pageimage ? `File:${page.pageimage.replaceAll('_', ' ')}` : null,
        });
        break;
      }
    }
  }

  const items = [...new Set([...articles.values()].map((a) => a.item).filter(Boolean))];
  const entities = {};
  try {
    for (const ids of inBatches(items)) {
      const body = await wiki.ask('www.wikidata.org', {
        action: 'wbgetentities',
        ids: ids.join('|'),
        props: 'claims|sitelinks',
      });
      Object.assign(entities, body.entities);
    }
  } catch (err) {
    // Sem ela, ainda há a imagem do artigo e as categorias de mesmo nome
    warn(err.message);
  }
  for (const article of articles.values()) {
    const entity = entities[article.item];
    const value = (property) => entity?.claims?.[property]?.[0]?.mainsnak?.datavalue?.value;
    const commons = entity?.sitelinks?.commonswiki?.title;
    article.category =
      value('P373') ?? (commons?.startsWith('Category:') ? commons.slice(9) : null) ?? null;
    if (!article.image && value('P18')) article.image = `File:${value('P18')}`;
    // `null` = não deu para saber
    article.sitelinks = !entity
      ? null
      : Object.keys(entity.sitelinks ?? {}).filter(
          (site) =>
            /^[a-z_]+wiki$/.test(site) && !/^(commons|species|meta|wikidata|mediawiki)/.test(site),
        ).length;
  }
  return articles;
}

const FILE_PROPS = {
  prop: 'imageinfo|coordinates',
  iiprop: 'url|extmetadata|size|mime',
  iiurlwidth: '960',
  iiextmetadatafilter: 'Artist|Credit|LicenseShortName|UsageTerms|ImageDescription|Assessments',
  colimit: 'max',
};

/** Categorias com o nome do lugar que existem no Commons: título → quantos arquivos têm. */
async function findNamedCategories(wiki, places) {
  const guesses = new Map(
    places.map((p) => [
      p.slug,
      p.names
        .map(cleanTitle)
        .filter(Boolean)
        .flatMap((n) => [n, ...(p.city ? [`${n} (${p.city})`, `${n}, ${p.city}`] : [])]),
    ]),
  );
  const sizes = new Map();
  for (const batch of inBatches([...new Set([...guesses.values()].flat())])) {
    const { pages, redirects } = await wiki.pages(COMMONS, {
      titles: batch.map((n) => `Category:${n}`).join('|'),
      prop: 'categoryinfo',
    });
    const size = new Map(pages.map((p) => [p.title, p.categoryinfo?.size ?? 0]));
    const next = new Map(redirects.map((r) => [r.from, r.to]));
    for (const name of batch) {
      const title = `Category:${name}`;
      const final = next.get(title) ?? title;
      if (size.get(final) > 0) sizes.set(name, final.slice('Category:'.length));
    }
  }
  return new Map(
    [...guesses].map(([slug, names]) => [
      slug,
      [...new Set(names.filter((n) => sizes.has(n)).map((n) => sizes.get(n)))],
    ]),
  );
}

async function filesInCategory(wiki, category) {
  const list = async (name) =>
    (
      await wiki.pages(COMMONS, {
        generator: 'categorymembers',
        gcmtitle: `Category:${name}`,
        gcmtype: 'file',
        gcmlimit: FILES_PER_LIST,
        ...FILE_PROPS,
      })
    ).pages;
  const files = await list(category);
  if (files.length >= FEW_FILES) return files;
  const body = await wiki.ask(COMMONS, {
    action: 'query',
    list: 'categorymembers',
    cmtitle: `Category:${category}`,
    cmtype: 'subcat',
    cmlimit: '20',
  });
  const subcategories = (body.query?.categorymembers ?? [])
    .map((c) => c.title.slice('Category:'.length))
    .filter((name) => !BAD_FILE.test(name));
  for (const name of subcategories.slice(0, MAX_SUBCATEGORIES)) files.push(...(await list(name)));
  return files;
}

/**
 * Procura as candidatas de todos os lugares e devolve `true` quando terminou. `done` guarda o que
 * já foi achado: se o tempo acabar ou a Wikimedia parar de responder, a próxima volta continua.
 */
export async function searchPlaces({
  wiki,
  request,
  done,
  save,
  deadline,
  now = Date.now,
  warn = console.warn,
}) {
  const pending = request.places.filter((p) => !done[p.slug]);
  if (pending.length === 0) return true;
  const articles = await findArticles(wiki, { ...request, places: pending }, warn);
  const named = await findNamedCategories(wiki, pending);

  const leads = new Map();
  const images = [...articles.values()].map((a) => a.image).filter(Boolean);
  for (const titles of inBatches([...new Set(images)])) {
    const { pages } = await wiki.pages(COMMONS, { titles: titles.join('|'), ...FILE_PROPS });
    for (const page of pages) leads.set(page.title, page);
  }

  let searchRefusals = 0;
  for (const place of pending) {
    if (now() >= deadline) return false;
    const article = articles.get(place.slug);
    const found = [];
    const lead = leads.get(article?.image);
    if (lead) found.push({ page: lead, from: 'artigo' });
    const enough = () => rankFiles(place, found, request.perPlace).length >= request.perPlace;

    if (article?.category) {
      for (const page of await filesInCategory(wiki, article.category)) {
        found.push({ page, from: 'categoria' });
      }
    }
    for (const name of named.get(place.slug) ?? []) {
      if (enough() || name === article?.category) continue;
      for (const page of await filesInCategory(wiki, name)) found.push({ page, from: 'nome' });
    }

    // A busca custa caro para a Wikimedia: só para quem ainda precisa, e desiste se ela recusar
    const searches = [
      {
        generator: 'geosearch',
        ggscoord: `${place.lat}|${place.lng}`,
        ggsnamespace: '6',
        ggsradius: String(Math.min(10_000, Math.round(place.radiusKm * 1000))),
        ggslimit: FILES_PER_LIST,
      },
      {
        generator: 'search',
        gsrnamespace: '6',
        gsrlimit: '20',
        gsrsearch: cleanTitle(`${place.names[0]} ${place.city}`),
      },
    ];
    for (const params of searches) {
      if (enough() || searchRefusals >= SEARCH_REFUSALS_TO_STOP) break;
      try {
        const { pages } = await wiki.pages(COMMONS, { ...params, ...FILE_PROPS });
        for (const page of pages) found.push({ page, from: 'busca' });
        searchRefusals = 0;
      } catch (err) {
        if (!(err instanceof SearchBusy)) throw err;
        searchRefusals += 1;
      }
    }

    done[place.slug] = {
      wikipediaUrl: article?.url ?? null,
      sitelinks: article?.sitelinks ?? null,
      candidatas: rankFiles(place, found, request.perPlace),
      ...(searchRefusals > 0 ? { buscaOcupada: true } : {}),
    };
    await save();
  }
  return true;
}

/** Uma volta: atende os pedidos em aberto e apaga os vencidos. Devolve o resumo da situação. */
export async function publishCandidates({
  origin,
  targetDir,
  stateDir,
  budgetMs,
  fetchImpl = fetch,
  now = Date.now,
  wait,
}) {
  const res = await fetchImpl(origin, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Lista de pedidos: HTTP ${res.status}`);
  const raw = (await res.json())?.pedidos ?? [];
  const requests = raw.map((r) => readRequest(r, now()));
  const open = requests.filter((r) => r && r.expiresAt > now());

  // Pedido vencido ou retirado: some do ar, junto com as anotações
  const keep = new Set(open.map((r) => r.id));
  for (const dir of [targetDir, stateDir]) {
    await mkdir(dir, { recursive: true });
    for (const name of await readdir(dir)) {
      if (!keep.has(name)) await rm(path.join(dir, name), { recursive: true, force: true });
    }
  }

  const deadline = now() + budgetMs;
  const summary = [];
  const failures = [];
  for (const request of open) {
    const progressFile = path.join(stateDir, request.id, 'busca.json');
    const avisos = [];
    const progress = {
      lugares: {},
      consultas: 0,
      segundos: 0,
      ...(await readJson(progressFile, {})),
    };
    const dir = path.join(targetDir, request.id);
    const publish = (situacao, fotos = null) =>
      writeJson(path.join(dir, 'index.json'), {
        id: request.id,
        situacao,
        atualizadoEm: new Date(now()).toISOString(),
        expiraEm: new Date(request.expiresAt).toISOString(),
        consultas: progress.consultas,
        segundos: Math.round(progress.segundos),
        fotos,
        // Só o site e o código da recusa: a página é pública
        avisos,
        lugares: progress.lugares,
      });

    const startedAt = now();
    const before = { consultas: progress.consultas, segundos: progress.segundos };
    const measure = () => {
      progress.consultas = before.consultas + wiki.requests;
      progress.segundos = before.segundos + (now() - startedAt) / 1000;
    };
    const wiki = createWikimedia({ fetchImpl, wait });
    const save = async () => {
      measure();
      await writeJson(progressFile, progress);
      await publish('procurando');
    };
    let finished;
    try {
      finished = await searchPlaces({
        wiki,
        request,
        done: progress.lugares,
        save,
        deadline,
        now,
        warn: (message) => avisos.push(message),
      });
    } catch (err) {
      // O que já foi achado fica, a próxima volta continua, e os outros pedidos não esperam
      avisos.push(err.message);
      await save();
      failures.push(err);
      continue;
    }

    const photos = new Map();
    for (const { slug } of request.places) {
      for (const [i, c] of (progress.lugares[slug]?.candidatas ?? []).entries()) {
        photos.set(`${slug}-${i + 1}.jpg`, c.previewUrl);
      }
    }
    const { downloaded, ...fotos } = await downloadPhotos({
      photos,
      dir: path.join(dir, 'fotos'),
      stateFile: path.join(stateDir, request.id, 'fotos.json'),
      budgetMs: Math.max(0, deadline - now()),
      fetchImpl,
      now,
      ...(wait ? { wait } : {}),
    });
    if (downloaded > 0 || !finished) {
      measure();
      await writeJson(progressFile, progress);
    }
    const ready = finished && fotos.salvas + fotos.comProblema >= fotos.total;
    await publish(ready ? 'pronto' : finished ? 'baixando' : 'procurando', fotos);
    summary.push({
      id: request.id,
      situacao: ready ? 'pronto' : 'em andamento',
      lugares: Object.keys(progress.lugares).length,
      fotos: fotos.salvas,
    });
  }
  if (failures.length > 0) throw failures[0];
  return { pedidos: summary, recusados: requests.filter((r) => !r).length };
}
