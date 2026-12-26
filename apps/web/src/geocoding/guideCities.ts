import { haversineKm, type Destination } from '@bordo/core';
import type { RecommendationPlace } from '@/features/discover/catalog';

export interface CityResult {
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
  detail: string | null;
}

export function normalizeQuery(q: string): string {
  return q
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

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

const SAME_CITY_KM = 20;

/**
 * Cidade do guia que corresponde à da viagem. O nome pode ter sido salvo no idioma local
 * ("Budapest", "Praha") e o guia usar o português: sem nome igual, vale a mais próxima no mapa.
 */
export function guideCityFor(
  destination: Pick<Destination, 'name' | 'countryCode' | 'lat' | 'lng'>,
  places: readonly RecommendationPlace[],
): string | null {
  const country = destination.countryCode.trim().toUpperCase();
  const cities = citiesFromGuidePlaces(places.filter((p) => p.countryCode === country));
  const name = normalizeQuery(destination.name);
  const sameName = cities.find((city) => normalizeQuery(city.name) === name);
  if (sameName) return sameName.name;

  let nearest: { name: string; km: number } | null = null;
  for (const city of cities) {
    const km = haversineKm(destination, city);
    if (km <= SAME_CITY_KM && (!nearest || km < nearest.km)) nearest = { name: city.name, km };
  }
  return nearest?.name ?? null;
}
