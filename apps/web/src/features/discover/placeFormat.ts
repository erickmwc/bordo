import type { TFunction } from 'i18next';
import type { RecommendationPlace } from './catalog';
import { formatCostLabel } from './catalogCandidates';
import { cityOf } from './covers';

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/** Uma linha com o que ajuda a decidir: tipo, onde, quanto tempo e quanto custa. */
export function placeFacts(
  place: RecommendationPlace,
  t: TFunction,
  options: { showCity: boolean },
): string {
  const { logistics } = place;
  // Preço a confirmar não ajuda a escolher: fica só nos detalhes
  const cost = logistics && logistics.estimatedCost !== null ? formatCostLabel(logistics, t) : null;
  return [
    t(`discover.categories.${place.category}`),
    options.showCity || place.city !== cityOf(place) ? place.city : null,
    logistics ? formatDuration(logistics.durationMinutes) : null,
    cost,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function monthRating(score: number): 'great' | 'good' | 'poor' {
  return score >= 8 ? 'great' : score >= 6 ? 'good' : 'poor';
}
