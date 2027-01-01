import {
  guideCodeOf,
  type CountryIndexEntry,
  type CountryRecommendationCatalog,
  type DiscoverCategory,
  type RecommendationPlace,
} from './catalog';

export interface Cover {
  url: string;
  author: string | null;
  license: string | null;
  place: string;
}

export interface GuideCity {
  name: string;
  guideCode: string;
  regionId: string | null;
  /** Com os bate-voltas: é o que a página da cidade mostra ao abrir */
  count: number;
  cover: Cover | null;
}

/** Quanto cada tipo de lugar funciona como cartão-postal; o resto perde pontos. */
const CATEGORY_BONUS: Partial<Record<DiscoverCategory, number>> = {
  viewpoint: 6,
  village: 6,
  monument: 5,
  attraction: 4,
  park: 4,
  church: 3,
  scenic_drive: 3,
};
/** Cemitério, campo de concentração e prato de comida não representam um destino numa capa. */
const NEVER_COVER = new Set<DiscoverCategory>(['memorial', 'restaurant', 'cafe']);

function coverScore(place: RecommendationPlace): number {
  return (
    place.fameScore +
    (place.scores?.iconicMustSee ?? 5) * 2 +
    (place.scores?.panoramicsAndPhoto ?? 5) * 3 +
    (CATEGORY_BONUS[place.category] ?? -8) +
    (place.isUnesco ? 4 : 0)
  );
}

/** Foto que melhor apresenta um destino. A do país vem pronta no índice, com a mesma conta. */
export function pickCover(places: readonly RecommendationPlace[]): Cover | null {
  let best: RecommendationPlace | null = null;
  let bestScore = -Infinity;
  for (const place of places) {
    if (!place.photoUrl || NEVER_COVER.has(place.category)) continue;
    const score = coverScore(place);
    if (score > bestScore) {
      best = place;
      bestScore = score;
    }
  }
  if (!best?.photoUrl) return null;
  return {
    url: best.photoUrl,
    author: best.photoAuthor,
    license: best.photoLicense,
    place: best.name,
  };
}

export function cityOf(place: Pick<RecommendationPlace, 'city' | 'baseCity'>): string {
  return place.baseCity || place.city;
}

const citiesCache = new WeakMap<CountryRecommendationCatalog, GuideCity[]>();

/** Cidades-base do guia, da que tem mais lugares para a que tem menos. */
export function citiesOfGuide(catalog: CountryRecommendationCatalog): GuideCity[] {
  const cached = citiesCache.get(catalog);
  if (cached) return cached;

  const byCity = new Map<string, RecommendationPlace[]>();
  for (const place of catalog.places) {
    const name = cityOf(place);
    const list = byCity.get(name);
    if (list) list.push(place);
    else byCity.set(name, [place]);
  }

  const cities = [...byCity].map(([name, places]) => {
    const regions = new Map<string, number>();
    for (const { regionId } of places) {
      if (regionId) regions.set(regionId, (regions.get(regionId) ?? 0) + 1);
    }
    const mainRegion = [...regions].sort((a, b) => b[1] - a[1])[0];
    const inCity = places.filter((p) => !p.isOutsideBaseCity);
    return {
      name,
      guideCode: guideCodeOf(catalog),
      regionId: mainRegion?.[0] ?? null,
      count: places.length,
      cover: pickCover(inCity) ?? pickCover(places),
    };
  });
  cities.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  citiesCache.set(catalog, cities);
  return cities;
}

export function coverOfGuide(
  entry: Pick<CountryIndexEntry, 'cover'> | null | undefined,
  catalog: CountryRecommendationCatalog | null | undefined,
): Cover | null {
  return entry?.cover ?? (catalog ? pickCover(catalog.places) : null);
}
