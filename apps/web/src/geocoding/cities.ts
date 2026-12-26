import { loadDownloadedRecommendations } from '@/features/discover/catalog';
import { citiesFromGuidePlaces, normalizeQuery, type CityResult } from './guideCities';
import { searchPhoton, throttleOnePerSecond } from './search';

const MAX_RESULTS = 6;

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
