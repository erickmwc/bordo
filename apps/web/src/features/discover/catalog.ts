import type {
  PlaceDimensionScores,
  PlaceLogistics,
  PlaceSeasonality,
  PlaceTravelerFit,
} from '@bordo/core';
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
  | 'memorial'
  | 'restaurant'
  | 'cafe'
  | 'experience'
  | 'village'
  | 'scenic_drive';

export type FameTier = 'world_famous' | 'city_highlight' | 'hidden_gem';

export interface CountryMonthlyInfo {
  month: number;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  avgTempC: { min: number; max: number };
  crowdLevel: 'low' | 'medium' | 'high';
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
  type: 'dish' | 'dessert' | 'coffee' | 'drink' | 'shopping' | 'experience';
  description: string;
  avgPriceBam?: string;
  avgPriceLocal?: string;
  whereToTry: string;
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
  };
  monthlyCalendar: CountryMonthlyInfo[];
  regions: CountryRegionInfo[];
  localFoodAndCulture: CountryFoodCultureItem[];
  culturalMedia?: CountryCulturalMediaItem[];
}

export interface RecommendationPlace {
  wikidataId: string;
  slug?: string;
  name: string;
  localName?: string | null;
  city: string;
  baseCity?: string;
  countryCode: SupportedRecommendationCountry;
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
}

export interface CountryRecommendationCatalog {
  schemaVersion?: 'bordo-country-master-v2';
  countryCode: SupportedRecommendationCountry;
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

const memoryCache = new Map<SupportedRecommendationCountry, CountryRecommendationCatalog>();

function cacheKey(code: SupportedRecommendationCountry): string {
  return `rec_catalog_v4:${code}`;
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
