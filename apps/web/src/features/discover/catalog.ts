import { db } from '@/db/database';

export const SUPPORTED_RECOMMENDATION_COUNTRIES = ['BA', 'RS', 'HU', 'PL', 'CZ'] as const;
export type SupportedRecommendationCountry = (typeof SUPPORTED_RECOMMENDATION_COUNTRIES)[number];

export type DiscoverCategory =
  | 'attraction'
  | 'museum'
  | 'monument'
  | 'park'
  | 'viewpoint'
  | 'church'
  | 'memorial';

export type FameTier = 'world_famous' | 'city_highlight' | 'hidden_gem';

export interface RecommendationPlace {
  wikidataId: string;
  name: string;
  city: string;
  countryCode: SupportedRecommendationCountry;
  category: DiscoverCategory;
  lat: number;
  lng: number;
  sitelinks: number;
  isUnesco: boolean;
  fameScore: number;
  fameTier: FameTier;
  summary: string | null;
  summaryLang: 'pt' | 'en' | null;
  wikipediaUrl: string | null;
  photoUrl: string | null;
  photoAuthor: string | null;
  photoLicense: string | null;
}

export interface CountryRecommendationCatalog {
  countryCode: SupportedRecommendationCountry;
  countryName: string;
  generatedAt: string;
  attributions: {
    wikidata: string;
    wikipedia: string;
    commons: string;
  };
  places: RecommendationPlace[];
}

const memoryCache = new Map<SupportedRecommendationCountry, CountryRecommendationCatalog>();

function cacheKey(code: SupportedRecommendationCountry): string {
  return `rec_catalog_v1:${code}`;
}

function resolveCatalogUrl(code: SupportedRecommendationCountry): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}recommendations/${code}.json`;
}

/**
 * Carrega o catálogo estático de recomendações de um país:
 * 1. Memória -> 2. Dexie (offline garantido) -> 3. Fetch do arquivo estático (cacheados pelo Workbox).
 */
export async function loadCountryRecommendations(
  code: SupportedRecommendationCountry,
): Promise<CountryRecommendationCatalog | null> {
  const mem = memoryCache.get(code);
  if (mem) return mem;

  // Tentar ler do Dexie primeiro para abertura instantânea offline
  const stored = await db.sync_meta.get(cacheKey(code));
  if (stored?.value) {
    try {
      const parsed = JSON.parse(stored.value) as CountryRecommendationCatalog;
      if (parsed && Array.isArray(parsed.places)) {
        memoryCache.set(code, parsed);
        return parsed;
      }
    } catch {
      // Cache corrompido — tenta fetch abaixo
    }
  }

  try {
    const res = await fetch(resolveCatalogUrl(code));
    if (!res.ok) return null;
    const data = (await res.json()) as CountryRecommendationCatalog;
    if (!data || !Array.isArray(data.places)) return null;
    memoryCache.set(code, data);
    await db.sync_meta.put({
      key: cacheKey(code),
      value: JSON.stringify(data),
    });
    return data;
  } catch {
    return null;
  }
}

export async function loadAllRecommendations(): Promise<CountryRecommendationCatalog[]> {
  const results = await Promise.all(
    SUPPORTED_RECOMMENDATION_COUNTRIES.map((code) => loadCountryRecommendations(code)),
  );
  return results.filter((c): c is CountryRecommendationCatalog => c !== null);
}

/**
 * Pré-aquece os 5 catálogos estáticos no Dexie em segundo plano para garantir
 * acesso instantâneo em modo avião mesmo antes do Service Worker assumir o controle.
 */
export async function warmRecommendationsCache(): Promise<void> {
  try {
    await loadAllRecommendations();
  } catch {
    // Silencioso caso offline antes do primeiro carregamento
  }
}
