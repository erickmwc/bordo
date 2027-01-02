import type { DiscoverCategory, RecommendationPlace } from './catalog';

/** As 12 categorias dos guias, juntas do jeito que a pessoa procura. */
export const PLACE_KINDS = ['sights', 'museums', 'nature', 'food', 'experiences'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

const KIND_BY_CATEGORY: Record<DiscoverCategory, PlaceKind> = {
  attraction: 'sights',
  monument: 'sights',
  church: 'sights',
  village: 'sights',
  memorial: 'sights',
  museum: 'museums',
  park: 'nature',
  viewpoint: 'nature',
  scenic_drive: 'nature',
  restaurant: 'food',
  cafe: 'food',
  experience: 'experiences',
};

export function kindOf(place: Pick<RecommendationPlace, 'category'>): PlaceKind {
  return KIND_BY_CATEGORY[place.category] ?? 'sights';
}

/** Só os tipos que existem no que está na tela, para ninguém tocar num filtro vazio. */
export function kindsIn(places: readonly Pick<RecommendationPlace, 'category'>[]): PlaceKind[] {
  const present = new Set(places.map(kindOf));
  return PLACE_KINDS.filter((kind) => present.has(kind));
}
