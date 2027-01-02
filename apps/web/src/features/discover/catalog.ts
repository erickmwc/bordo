import type {
  Destination,
  HiddenGemInfo,
  Place,
  PlaceDimensionScores,
  PlaceLogistics,
  PlaceSeasonality,
  PlaceTide,
  PlaceTravelerFit,
} from '@bordo/core';
import { haversineKm } from '@bordo/core';
import { db } from '@/db/database';

/** Lista de fallback caso o índice ainda não tenha sido carregado (novos países vêm dinamicamente de countries-index.json) */
export const SUPPORTED_RECOMMENDATION_COUNTRIES = ['BA', 'RS', 'HU', 'PL', 'CZ', 'PT', 'AT', 'ES', 'ME', 'CV', 'MT', 'AR', 'MK', 'CO', 'SI', 'BG', 'BR-AL'] as const;
export type SupportedRecommendationCountry = string;

export type DiscoverCategory =
  | 'attraction'
  | 'museum'
  | 'monument'
  | 'park'
  | 'viewpoint'
  | 'church'
  | 'memorial'
  | 'restaurant'
  | 'cafe'
  | 'experience'
  | 'village'
  | 'scenic_drive';

export type FameTier = 'world_famous' | 'city_highlight' | 'hidden_gem';

/** Área atendida pelo guia de um estado */
export interface GuideBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface CountryIndexEntry {
  /** País ("HU") ou, no Brasil, o estado ("BR-AL") */
  code: string;
  /** Só nos guias de um estado: o país e a área que eles atendem */
  countryCode?: string;
  bounds?: GuideBounds;
  name: string;
  continent: string;
  schemaVersion: string;
  hasFullGuide: boolean;
  placesCount: number;
  regionsCount: number;
  foodCount: number;
  mediaCount: number;
  sizeBytes: number;
  sizeKb: number;
  contentHash: string;
  generatedAt: string;
  /** Ausentes em índice gravado no aparelho por uma versão antiga do app */
  cover?: CountryIndexCover | null;
  /** Cidades-base do guia: nome, latitude, longitude e quantos lugares */
  cities?: Array<[name: string, lat: number, lng: number, places: number]>;
}

export interface CountryIndexCover {
  url: string;
  author: string | null;
  license: string | null;
  place: string;
}

export interface CountriesIndexDocument {
  schemaVersion: string;
  generatedAt: string;
  countries: CountryIndexEntry[];
}

export interface DownloadedPackMeta {
  code: string;
  contentHash: string;
  sizeBytes: number;
  downloadedAt: string;
  placesCount: number;
}

export type NetworkAutoDownloadPolicy = 'wifi_auto' | 'ask_cellular' | 'ask_unknown';

export interface CountryMonthlyInfo {
  month: number;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  avgTempC: { min: number; max: number };
  crowdLevel: 'low' | 'medium' | 'high' | 'peak';
  priceLevel: 'low' | 'medium' | 'high';
  overallScore: number;
  highlights: string[];
  warnings: string[];
  events: string[];
}

export interface CountryRegionInfo {
  id: string;
  name: string;
  baseCities: string[];
  center: { lat: number; lng: number };
  recommendedDays: { quick: number; ideal: number; deep: number };
  bestMonths: number[];
  vibeSummary: string;
  transportFromCapital: string;
}

export interface CountryFoodCultureItem {
  name: string;
  type: 'dish' | 'snack' | 'dessert' | 'coffee' | 'drink' | 'product' | 'shopping' | 'experience';
  description: string;
  avgPriceBam?: string;
  avgPriceLocal?: string | null;
  whereToTry?: string;
}

export interface CountryCulturalMediaItem {
  title: string;
  originalTitle?: string | null;
  type: 'film' | 'series' | 'documentary' | 'book' | 'music' | string;
  year?: number | string | null;
  creator?: string | null;
  relatedPlaces?: string[];
  whyWatchOrRead: string;
  contentWarning?: string | null;
  coverUrl?: string | null;
  coverSource?: string | null;
  /** Nome a buscar no JustWatch, quando o catálogo de lá não usa o título em português */
  searchTitle?: string | null;
  episodes?: number | null;
  episodeMinutes?: number | null;
  relevance?: CulturalMediaRelevance | null;
  /** Onde achar no Brasil; `br: null` = procurado e não encontrado */
  availability?: { br: string | null; checkedAt: string } | null;
}

/** Nota editorial 0–100 da obra para quem vai ao país */
export interface CulturalMediaRelevance {
  /** 0–40 */
  history: number;
  /** 0–25 */
  places: number;
  /** 0–20 */
  importance: number;
  /** 0–15 */
  ease: number;
  total: number;
  tier: 'essential' | 'worthwhile' | 'if_time';
  order: number;
  reason: string;
}

export interface CountryMasterOverview {
  currency: {
    code: string;
    symbol: string;
    fixedPegToEur?: number | null;
    cashVsCardNotes: string;
  };
  practicalInfo: {
    languages: string[];
    englishLevel: string;
    plugTypes: string[];
    voltage: string;
    euRoamingIncluded: boolean;
    esimOrSimTip: string;
    drivingSide: string;
    borderAndVisaNotes: string;
    safetyNotes: string;
    intercityTransport: string;
    /** Como ler a tábua de maré, em guias de litoral */
    tideGuide?: string | null;
  };
  monthlyCalendar: CountryMonthlyInfo[];
  regions: CountryRegionInfo[];
  localFoodAndCulture: CountryFoodCultureItem[];
  culturalMedia?: CountryCulturalMediaItem[];
  historyTimeline?: CountryHistoryItem[];
}

export interface CountryHistoryItem {
  period: string;
  title: string;
  summary: string;
  whereToSee?: string | null;
  sources?: string[];
}

export interface RecommendationPlace {
  /** Apesar do nome, é o slug do lugar: as viagens salvas o reconhecem por aqui. Não trocar */
  wikidataId: string;
  /** Código do item na Wikidata ("Q90"), quando a posição e o nome combinaram */
  wikidata?: string;
  slug?: string;
  name: string;
  localName?: string | null;
  city: string;
  baseCity?: string;
  countryCode: SupportedRecommendationCountry;
  /** Só nos guias de um estado ("BR-AL"); ver `guideCodeOf` */
  guideCode?: string;
  regionId?: string;
  regionName?: string;
  isOutsideBaseCity?: boolean;
  distanceFromBaseKm?: number;
  estimatedTravelMinutesFromBase?: number;
  category: DiscoverCategory;
  lat: number;
  lng: number;
  address?: string | null;
  sitelinks: number;
  isUnesco: boolean;
  fameScore: number;
  fameTier: FameTier;
  /** Só nas joias da curadoria dedicada do país */
  gem?: HiddenGemInfo | null;
  summary: string | null;
  summaryLang: 'pt' | 'en' | null;
  practicalTips?: string | null;
  wikipediaUrl: string | null;
  photoUrl: string | null;
  photoAuthor: string | null;
  photoLicense: string | null;
  scores?: PlaceDimensionScores | null;
  seasonality?: PlaceSeasonality | null;
  travelerFit?: PlaceTravelerFit | null;
  logistics?: PlaceLogistics | null;
  tide?: PlaceTide | null;
  /** Região para o link do Google Maps, só onde a cidade tem homônima no país */
  mapsArea?: string;
  /** Posição fora da cerca da cidade (`data/cercas/`): o link do Google Maps não aparece */
  outsideFence?: boolean;
}

/** Selo do lugar. Guia baixado antes da nova curadoria ainda traz "joias" que não eram joias. */
export function displayFameTier(place: Pick<RecommendationPlace, 'fameTier' | 'gem'>): FameTier {
  if (place.gem?.why) return 'hidden_gem';
  return place.fameTier === 'hidden_gem' ? 'city_highlight' : place.fameTier;
}

export interface CountryRecommendationCatalog {
  schemaVersion?: 'bordo-country-master-v2';
  countryCode: SupportedRecommendationCountry;
  guideCode?: string;
  bounds?: GuideBounds;
  countryName: string;
  generatedAt: string;
  attributions: {
    wikidata: string;
    wikipedia: string;
    commons: string;
  };
  overview?: CountryMasterOverview;
  places: RecommendationPlace[];
}

/** Código do guia a que um lugar ou catálogo pertence: o do estado, quando há, ou o do país. */
export function guideCodeOf(item: { countryCode: string; guideCode?: string | null }): string {
  return item.guideCode ?? item.countryCode;
}

function isInsideBounds(point: { lat: number; lng: number }, b: GuideBounds): boolean {
  return (
    point.lat >= b.south && point.lat <= b.north && point.lng >= b.west && point.lng <= b.east
  );
}

type LocatedInCountry = Pick<Destination, 'countryCode' | 'lat' | 'lng'>;

/**
 * Guias que atendem um ponto da viagem: o do país ou, onde os guias são por estado, o da área em
 * que ele está. Sem nenhum guia, devolve o próprio país, que a tela mostra como "ainda sem guia".
 */
export function guideCodesForPoint(
  point: LocatedInCountry,
  guides: readonly Pick<CountryIndexEntry, 'code' | 'countryCode' | 'bounds'>[],
): string[] {
  const country = point.countryCode.trim().toUpperCase();
  const regional = guides.filter(
    (g) => g.countryCode === country && g.bounds && isInsideBounds(point, g.bounds),
  );
  return regional.length > 0 ? regional.map((g) => g.code) : [country];
}

const INDEX_META_KEY = 'rec_countries_index_v1';
const PACK_DATA_PREFIX = 'rec_pack_data_v1:';
const PACK_META_PREFIX = 'rec_pack_meta_v1:';

const memoryCache = new Map<string, CountryRecommendationCatalog>();
let memoryIndex: CountriesIndexDocument | null = null;
let persistenceRequested = false;

function packDataKey(code: string): string {
  return `${PACK_DATA_PREFIX}${code.toUpperCase()}`;
}

function packMetaKey(code: string): string {
  return `${PACK_META_PREFIX}${code.toUpperCase()}`;
}

function getBaseRecommendationsUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}recommendations/`;
}

function resolveCatalogUrl(code: string): string {
  return `${getBaseRecommendationsUrl()}${code.toUpperCase()}.json`;
}

function resolveIndexUrl(): string {
  return `${getBaseRecommendationsUrl()}countries-index.json`;
}

export function formatPackSize(sizeBytes: number): string {
  if (sizeBytes >= 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

let ptRegionDisplayNames: Intl.DisplayNames | null = null;

export function formatCountryNamePt(countryCode: string): string {
  const cc = countryCode.trim().toUpperCase();
  try {
    if (!ptRegionDisplayNames && typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
      ptRegionDisplayNames = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
    }
    return ptRegionDisplayNames?.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

/**
 * Detecta se é seguro baixar pacotes automaticamente sem consumir dados móveis/roaming.
 * Safari/iOS não expõem `navigator.connection.type` — nesses casos pergunta sempre ao usuário!
 */
export function detectNetworkAutoDownloadPolicy(): NetworkAutoDownloadPolicy {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'wifi_auto';
    }
  }
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          connection?: { type?: string; saveData?: boolean };
        })
      : null;
  const conn = nav?.connection;
  if (conn?.saveData) return 'ask_cellular';
  if (conn?.type === 'wifi' || conn?.type === 'ethernet') return 'wifi_auto';
  if (conn?.type === 'cellular') return 'ask_cellular';

  // Computadores/notebooks não têm roaming celular (Chrome/Firefox/Safari desktop não expõem connection.type).
  // Em celulares/tablets (ex.: Safari no iPhone) sem confirmação de Wi-Fi, sempre perguntamos antes de baixar.
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileDevice = /Android|iPhone|iPad|iPod|Mobi/i.test(ua);
  if (!isMobileDevice) {
    return 'wifi_auto';
  }
  return 'ask_unknown';
}

async function requestPersistentStorageOnce(): Promise<boolean> {
  if (persistenceRequested) return true;
  persistenceRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Alguns navegadores bloqueiam persist sem interação
  }
  return false;
}

export async function isStoragePersistent(): Promise<boolean | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      return await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }
  return null;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

/**
 * Carrega o índice leve global (`countries-index.json`, ~2-20 KB).
 * Online: busca versão fresca e atualiza cache no Dexie; Offline: lê do Dexie.
 */
export async function loadCountriesIndex(options?: {
  forceRefresh?: boolean;
}): Promise<CountriesIndexDocument | null> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  if (!options?.forceRefresh && memoryIndex && !isOnline) {
    return memoryIndex;
  }

  if (isOnline) {
    try {
      const res = await fetch(resolveIndexUrl(), { cache: 'no-cache' });
      if (res.ok) {
        const doc = (await res.json()) as CountriesIndexDocument;
        if (doc && Array.isArray(doc.countries)) {
          memoryIndex = doc;
          await db.sync_meta.put({
            key: INDEX_META_KEY,
            value: JSON.stringify(doc),
          });
          return doc;
        }
      }
    } catch {
      // Offline ou erro transitório — tenta Dexie abaixo
    }
  }

  if (memoryIndex) return memoryIndex;

  const stored = await db.sync_meta.get(INDEX_META_KEY);
  if (stored?.value) {
    try {
      const parsed = JSON.parse(stored.value) as CountriesIndexDocument;
      if (parsed && Array.isArray(parsed.countries)) {
        memoryIndex = parsed;
        return parsed;
      }
    } catch {
      // ignora
    }
  }

  return null;
}

/**
 * Lista metadados de todos os pacotes de país atualmente salvos e íntegros no aparelho.
 */
export async function listDownloadedCountryPacks(): Promise<Map<string, DownloadedPackMeta>> {
  const allMeta = await db.sync_meta
    .where('key')
    .startsWith(PACK_META_PREFIX)
    .toArray();
  const map = new Map<string, DownloadedPackMeta>();
  for (const row of allMeta) {
    try {
      const parsed = JSON.parse(row.value) as DownloadedPackMeta;
      if (parsed?.code && parsed?.contentHash) {
        map.set(parsed.code.toUpperCase(), parsed);
      }
    } catch {
      // ignora registro corrompido
    }
  }
  return map;
}

/**
 * Guia incompleto não pode derrubar a tela: lista que falta vira vazia e mês sem os números sai.
 * Vale também para os guias que já estão no aparelho.
 */
export function withCompleteOverview(
  catalog: CountryRecommendationCatalog,
): CountryRecommendationCatalog {
  const { overview } = catalog;
  if (!overview) return catalog;
  return {
    ...catalog,
    overview: {
      ...overview,
      regions: overview.regions ?? [],
      localFoodAndCulture: overview.localFoodAndCulture ?? [],
      monthlyCalendar: (overview.monthlyCalendar ?? []).filter(
        (m) =>
          m.avgTempC &&
          [m.highlights, m.warnings, m.events].every((list) => Array.isArray(list)),
      ),
    },
  };
}

/**
 * Lê um pacote de país APENAS do armazenamento local (memória -> Dexie), sem rede.
 */
export async function getLocalCountryPack(
  code: string,
): Promise<CountryRecommendationCatalog | null> {
  const cc = code.toUpperCase();
  const mem = memoryCache.get(cc);
  if (mem) return mem;

  const stored = await db.sync_meta.get(packDataKey(cc));
  if (stored?.value) {
    try {
      const parsed = JSON.parse(stored.value) as CountryRecommendationCatalog;
      if (parsed && Array.isArray(parsed.places)) {
        const catalog = withCompleteOverview(parsed);
        memoryCache.set(cc, catalog);
        return catalog;
      }
    } catch {
      // Cache corrompido
    }
  }
  return null;
}

/**
 * Baixa um pacote de país de forma ATÔMICA:
 * 1. Faz fetch completo em memória;
 * 2. Verifica integridade pelo hash SHA-256 contra `countries-index.json`;
 * 3. Valida estrutura JSON;
 * 4. Só então grava dados + metadados numa transação única do Dexie e pede storage persistente.
 * Se cair a conexão no meio, o pacote anterior (se existir) permanece 100% intacto!
 */
const REMOVED_PACKS_KEY = 'discover_removed_country_packs_v1';

async function getRemovedCountryPacks(): Promise<Set<string>> {
  const row = await db.sync_meta.get(REMOVED_PACKS_KEY);
  if (!row?.value) return new Set();
  try {
    const parsed = JSON.parse(row.value) as string[];
    return new Set(Array.isArray(parsed) ? parsed.map((c) => c.toUpperCase()) : []);
  } catch {
    return new Set();
  }
}

async function setRemovedCountryPacks(codes: Set<string>): Promise<void> {
  await db.sync_meta.put({
    key: REMOVED_PACKS_KEY,
    value: JSON.stringify(Array.from(codes)),
  });
}

export async function downloadCountryPack(
  code: string,
  expectedEntry?: CountryIndexEntry | null,
): Promise<{ catalog: CountryRecommendationCatalog; meta: DownloadedPackMeta }> {
  const cc = code.toUpperCase();
  const entry =
    expectedEntry ??
    (await loadCountriesIndex())?.countries.find((c) => c.code === cc) ??
    null;

  const res = await fetch(resolveCatalogUrl(cc), { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Falha ao baixar guia de ${cc} (HTTP ${res.status})`);
  }

  const buffer = await res.arrayBuffer();
  const actualHash = await computeSha256Hex(buffer);

  if (entry?.contentHash && actualHash && actualHash !== entry.contentHash) {
    throw new Error(
      `Integridade do pacote ${cc} falhou (download incompleto). Tente novamente.`,
    );
  }

  const rawText = new TextDecoder('utf-8').decode(buffer);
  const parsed = JSON.parse(rawText) as CountryRecommendationCatalog;
  if (!parsed || !Array.isArray(parsed.places)) {
    throw new Error(`Arquivo do guia ${cc} inválido.`);
  }
  const data = withCompleteOverview(parsed);

  const meta: DownloadedPackMeta = {
    code: cc,
    contentHash: actualHash ?? entry?.contentHash ?? `len:${buffer.byteLength}`,
    sizeBytes: buffer.byteLength,
    downloadedAt: new Date().toISOString(),
    placesCount: data.places.length,
  };

  // Troca atômica no Dexie: ou salva os dois juntos, ou nada muda
  const removed = await getRemovedCountryPacks();
  removed.delete(cc);
  await db.transaction('rw', db.sync_meta, async () => {
    await db.sync_meta.put({ key: packDataKey(cc), value: rawText });
    await db.sync_meta.put({ key: packMetaKey(cc), value: JSON.stringify(meta) });
    await db.sync_meta.put({
      key: REMOVED_PACKS_KEY,
      value: JSON.stringify(Array.from(removed)),
    });
  });

  memoryCache.set(cc, data);
  void requestPersistentStorageOnce();

  return { catalog: data, meta };
}

/**
 * Remove um pacote de país do aparelho (libera espaço sem jamais apagar paradas do roteiro!).
 * Também marca o país como removido manualmente para que o Wi-Fi não rebaixe sem o usuário pedir.
 */
export async function removeCountryPack(code: string): Promise<void> {
  const cc = code.toUpperCase();
  memoryCache.delete(cc);
  const removed = await getRemovedCountryPacks();
  removed.add(cc);
  await db.transaction('rw', db.sync_meta, async () => {
    await db.sync_meta.delete(packDataKey(cc));
    await db.sync_meta.delete(packMetaKey(cc));
    await setRemovedCountryPacks(removed);
  });
}

/**
 * Detecta TODOS os guias necessários para uma viagem olhando tanto os destinos principais
 * quanto as paradas individuais (ex.: bate-volta de Budapeste a Bratislava exige SK!).
 */
export function detectTripCountryCodes(
  destinations: readonly LocatedInCountry[],
  places: readonly Pick<Place, 'countryCode' | 'lat' | 'lng'>[],
  guides: readonly CountryIndexEntry[],
): string[] {
  const codes = new Set<string>();
  for (const { countryCode, lat, lng } of [...destinations, ...places]) {
    if (countryCode?.trim().length !== 2) continue;
    for (const code of guideCodesForPoint({ countryCode, lat, lng }, guides)) codes.add(code);
  }
  return Array.from(codes);
}

/** Guia já baixado que atende a cidade, sem usar a rede. */
export async function getLocalGuideFor(
  city: LocatedInCountry,
): Promise<CountryRecommendationCatalog | null> {
  const country = city.countryCode.trim().toUpperCase();
  const national = await getLocalCountryPack(country);
  if (national) return national;
  for (const code of (await listDownloadedCountryPacks()).keys()) {
    if (!code.startsWith(`${country}-`)) continue;
    const pack = await getLocalCountryPack(code);
    if (pack?.bounds && isInsideBounds(city, pack.bounds)) return pack;
  }
  return null;
}

const SAME_POSITION_KM = 1;

/**
 * O que o guia baixado diz sobre o link do mapa de uma parada que veio dele. Se a posição já foi
 * corrigida na viagem, a cerca do guia não vale mais para ela. Não usa a rede.
 */
export async function getGuideMapHints(
  place: Pick<Place, 'source' | 'wikidataId' | 'countryCode' | 'lat' | 'lng'>,
): Promise<Pick<RecommendationPlace, 'mapsArea' | 'outsideFence'>> {
  if (place.source !== 'wikidata' || !place.wikidataId || !place.countryCode) return {};
  const guide = await getLocalGuideFor({
    countryCode: place.countryCode,
    lat: place.lat,
    lng: place.lng,
  });
  const rec = guide?.places.find((p) => p.wikidataId === place.wikidataId);
  if (!rec) return {};
  return {
    mapsArea: rec.mapsArea,
    outsideFence: rec.outsideFence && haversineKm(rec, place) <= SAME_POSITION_KM,
  };
}

/**
 * Carrega o catálogo de um país:
 * - Se já está no Dexie e está atualizado (ou offline), retorna instantaneamente;
 * - Se estiver online e permitido (ou sob demanda explícita), baixa atomicamente com verificação SHA-256.
 */
export async function loadCountryRecommendations(
  code: string,
  options?: { allowNetworkDownload?: boolean; expectedEntry?: CountryIndexEntry | null },
): Promise<CountryRecommendationCatalog | null> {
  const cc = code.toUpperCase();
  const local = await getLocalCountryPack(cc);
  const downloadedMeta = (await listDownloadedCountryPacks()).get(cc);
  const allowDownload = options?.allowNetworkDownload ?? true;

  // Se existe localmente e não há atualização pendente (ou estamos offline), devolve na hora
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const needsUpdate =
    Boolean(options?.expectedEntry?.contentHash) &&
    Boolean(downloadedMeta?.contentHash) &&
    options?.expectedEntry?.contentHash !== downloadedMeta?.contentHash;

  if (local && (!isOnline || !needsUpdate || !allowDownload)) {
    return local;
  }

  if (!allowDownload || !isOnline) {
    return local;
  }

  try {
    const { catalog } = await downloadCountryPack(cc, options?.expectedEntry);
    return catalog;
  } catch {
    return local;
  }
}

/**
 * Carrega todos os pacotes atualmente baixados no aparelho (100% offline).
 */
export async function loadDownloadedRecommendations(): Promise<CountryRecommendationCatalog[]> {
  const metas = await listDownloadedCountryPacks();
  const codes = Array.from(metas.keys());
  const results = await Promise.all(codes.map((code) => getLocalCountryPack(code)));
  return results.filter((c): c is CountryRecommendationCatalog => c !== null);
}

/**
 * Carrega os catálogos disponíveis para uso no Descobrir / Autoplanejador:
 * - Sempre lê instantaneamente o que já está baixado no aparelho;
 * - Em Wi-Fi/localhost, se ainda não houver pacotes ou houver atualização dos países alvo,
 *   sincroniza de forma segura sem gastar dados móveis/roaming.
 */
export async function loadAllRecommendations(options?: {
  countryCodes?: readonly string[];
  allowAutoDownload?: boolean;
}): Promise<CountryRecommendationCatalog[]> {
  const index = await loadCountriesIndex();
  const entryMap = new Map((index?.countries ?? []).map((c) => [c.code, c]));
  const downloadedMetas = await listDownloadedCountryPacks();

  const targetCodes =
    options?.countryCodes && options.countryCodes.length > 0
      ? options.countryCodes.map((c) => c.toUpperCase())
      : index
        ? index.countries.map((c) => c.code)
        : [...SUPPORTED_RECOMMENDATION_COUNTRIES];

  const policy = detectNetworkAutoDownloadPolicy();
  const shouldDownload =
    options?.allowAutoDownload !== undefined
      ? options.allowAutoDownload
      : policy === 'wifi_auto';
  const removedPacks = await getRemovedCountryPacks();

  // Priorizar tudo que já está baixado + baixar apenas se permitido pela política de rede e não removido pelo usuário
  const codesToLoad = Array.from(new Set([...downloadedMetas.keys(), ...targetCodes]));

  const results = await Promise.all(
    codesToLoad.map((code) =>
      loadCountryRecommendations(code, {
        allowNetworkDownload:
          shouldDownload &&
          !removedPacks.has(code) &&
          (entryMap.size === 0 || entryMap.has(code)),
        expectedEntry: entryMap.get(code) ?? null,
      }),
    ),
  );

  return results.filter((c): c is CountryRecommendationCatalog => c !== null);
}

/**
 * Pré-aquece o índice global (~2 KB) e, SOMENTE quando em Wi-Fi/localhost (nunca em roaming!),
 * garante os guias dos países das viagens salvas no aparelho (respeitando pacotes removidos pelo usuário).
 */
export async function warmRecommendationsCache(): Promise<void> {
  try {
    const index = await loadCountriesIndex();
    if (detectNetworkAutoDownloadPolicy() !== 'wifi_auto') {
      return;
    }

    const [destinations, places, removedPacks] = await Promise.all([
      db.destinations.filter((d) => !d.deletedAt).toArray(),
      db.places.filter((p) => !p.deletedAt).toArray(),
      getRemovedCountryPacks(),
    ]);

    const tripCodes = detectTripCountryCodes(destinations, places, index?.countries ?? []);
    if (tripCodes.length === 0) {
      return;
    }
    const availableCodes = new Set((index?.countries ?? []).map((c) => c.code));
    const codesToWarm = tripCodes.filter(
      (cc) => !removedPacks.has(cc) && (availableCodes.size === 0 || availableCodes.has(cc)),
    );

    await Promise.all(
      codesToWarm.map((code) =>
        loadCountryRecommendations(code, {
          allowNetworkDownload: true,
          expectedEntry: index?.countries.find((c) => c.code === code) ?? null,
        }),
      ),
    );
  } catch {
    // Silencioso caso offline antes do primeiro carregamento
  }
}
