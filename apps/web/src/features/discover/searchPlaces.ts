import { normalizeQuery } from '@/geocoding/guideCities';
import type { RecommendationPlace } from './catalog';

const searchTexts = new WeakMap<RecommendationPlace, string>();

/** Sem acentos: no celular, quase ninguém digita "Český" nem "Kraków". */
function searchTextOf(place: RecommendationPlace): string {
  let text = searchTexts.get(place);
  if (text === undefined) {
    text = normalizeQuery(
      [
        place.name,
        place.localName,
        place.city,
        place.baseCity,
        place.regionName,
        place.summary,
        place.practicalTips,
      ]
        .filter(Boolean)
        .join(' '),
    );
    searchTexts.set(place, text);
  }
  return text;
}

export function searchPlaces(
  places: readonly RecommendationPlace[],
  query: string,
): RecommendationPlace[] {
  const q = normalizeQuery(query);
  if (!q) return [...places];
  return places.filter((place) => searchTextOf(place).includes(q));
}
