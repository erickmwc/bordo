import type { RecommendationPlace } from '@/features/discover/catalog';
import { loadDownloadedRecommendations } from '@/features/discover/catalog';
import { normalizeQuery, searchPhoton, throttleOnePerSecond } from './search';

export interface CityResult {
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  detail: string | null;
}

const MAX_RESULTS = 6;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** Cidades-base dos guias baixados; o centro é a mediana das atrações, imune às mais afastadas. */
export function citiesFromGuidePlaces(places: readonly RecommendationPlace[]): CityResult[] {
  const byCity = new Map<string, RecommendationPlace[]>();
  for (const place of places) {
    if (place.isOutsideBaseCity) continue;
    const key = `${place.countryCode}|${place.baseCity ?? place.city}`;
    byCity.set(key, [...(byCity.get(key) ?? []), place]);
  }
  return [...byCity.values()]
    .sort((a, b) => b.length - a.length)
    .map((list) => ({
      name: list[0]!.baseCity ?? list[0]!.city,
      countryCode: list[0]!.countryCode,
      lat: median(list.map((p) => p.lat)),
      lng: median(list.map((p) => p.lng)),
      detail: list[0]!.regionName ?? null,
    }));
}

/**
 * Procura uma cidade com localização de verdade: primeiro nos guias baixados (funciona sem
 * internet), depois no mapa online. Uma lista vazia significa que não
 * foi encontrada; se a busca online falhar e os guias não a tiverem, lança o erro.
 */
export async function searchCities(query: string): Promise<CityResult[]> {
  const norm = normalizeQuery(query);
  if (norm.length < 2) return [];

  const guides = await loadDownloadedRecommendations();
  const local = guides
    .flatMap((guide) => citiesFromGuidePlaces(guide.places))
    .filter((city) => normalizeQuery(city.name).startsWith(norm));
  if (!navigator.onLine) return local.slice(0, MAX_RESULTS);

  let remote: CityResult[] = [];
  try {
    await throttleOnePerSecond();
    const found = await searchPhoton(query.trim(), undefined, undefined, MAX_RESULTS, [
      'place:city',
      'place:town',
      'place:village',
    ]);
    remote = found
      .filter((r) => r.countryCode !== null)
      .map((r) => ({
        name: r.name,
        countryCode: r.countryCode!,
        lat: r.lat,
        lng: r.lng,
        detail: r.address,
      }));
  } catch (err) {
    // Busca online fora do ar: ficam as cidades dos guias, se houver
    if (local.length === 0) throw err;
  }

  const isKnown = (city: CityResult) =>
    local.some(
      (l) => Math.abs(l.lat - city.lat) < 0.15 && Math.abs(l.lng - city.lng) < 0.2,
    );
  return [...local, ...remote.filter((city) => !isKnown(city))].slice(0, MAX_RESULTS);
}
