import {
  newId,
  normalizeToPlaceCategory,
  type CatalogPlaceCandidate,
  type PlaceLogistics,
} from '@bordo/core';
import type { TFunction } from 'i18next';
import type { db as database } from '@/db/database';
import type { Operation } from '@/db/mutations';
import type { CountryRecommendationCatalog } from './catalog';

/** Lugares dos guias no formato que os motores (Autoplanejar e Plano B de chuva) consomem. */
export function toCatalogCandidates(
  catalogs: readonly CountryRecommendationCatalog[],
): CatalogPlaceCandidate[] {
  return catalogs.flatMap((catalog) =>
    catalog.places.map((p) => ({
      wikidataId: p.wikidataId,
      name: p.name,
      localName: p.localName ?? null,
      address: p.address ?? null,
      city: p.city,
      countryCode: p.countryCode,
      category: normalizeToPlaceCategory(p.category),
      lat: p.lat,
      lng: p.lng,
      fameScore: p.fameScore,
      fameTier: p.fameTier,
      gem: p.gem ?? null,
      isUnesco: p.isUnesco,
      summary: p.summary,
      wikipediaUrl: p.wikipediaUrl,
      photoUrl: p.photoUrl,
      photoAuthor: p.photoAuthor,
      photoLicense: p.photoLicense,
      scores: p.scores ?? null,
      seasonality: p.seasonality ?? null,
      travelerFit: p.travelerFit ?? null,
      logistics: p.logistics ?? null,
      practicalTips: p.practicalTips ?? null,
      tide: p.tide ?? null,
    })),
  );
}

/** `null` no guia é preço não confirmado, e não entrada gratuita. */
export function formatCostLabel(logistics: PlaceLogistics, t: TFunction): string {
  if (logistics.estimatedCost === null) return t('discover.score.costUnknown');
  if (!logistics.estimatedCost || logistics.estimatedCost === '0') return t('discover.score.free');
  const cost = String(logistics.estimatedCost).replace(/\d{4,}/g, (digits) =>
    Number(digits).toLocaleString('pt-BR'),
  );
  return `${cost} ${logistics.currency || ''}`.trim();
}

/** Anotação da parada criada a partir do guia: resumo, aviso de maré e dica. */
export function guideNotes(
  rec: Pick<CatalogPlaceCandidate, 'summary' | 'practicalTips' | 'tide'>,
  t: TFunction,
): string {
  return [
    rec.summary,
    rec.tide ? t('discover.notes.tide', { note: rec.tide.note }) : null,
    rec.practicalTips ? t('discover.notes.tip', { tip: rec.practicalTips }) : null,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Reaproveita o lugar já salvo ou devolve a operação que o cria, para entrar na mesma ação (e no
 * mesmo "Desfazer") que a parada do roteiro.
 */
export async function placeForCandidate(
  db: typeof database,
  rec: CatalogPlaceCandidate,
): Promise<{ placeId: string; operations: Operation[] }> {
  const existing = await db.places
    .filter((p) => !p.deletedAt && p.wikidataId === rec.wikidataId)
    .first();
  if (existing) return { placeId: existing.id, operations: [] };
  const id = newId();
  return {
    placeId: id,
    operations: [
      {
        kind: 'create',
        table: 'places',
        data: {
          id,
          name: rec.name,
          lat: rec.lat,
          lng: rec.lng,
          localName: rec.localName ?? null,
          address: rec.address ?? rec.city,
          city: rec.city,
          countryCode: rec.countryCode,
          category: rec.category,
          source: 'wikidata',
          osmId: null,
          wikidataId: rec.wikidataId,
          openingHours: rec.logistics?.openingPattern ?? null,
          website: rec.wikipediaUrl,
          wikipediaSummary: rec.summary,
          photoUrl: rec.photoUrl,
          photoAuthor: rec.photoAuthor,
          photoLicense: rec.photoLicense,
          popularity: rec.fameScore,
          searchKeys: [rec.name.toLowerCase(), rec.city.toLowerCase()],
          indoor: rec.seasonality?.indoor ?? null,
          goodOnRainyDay: rec.seasonality?.goodOnRainyDay ?? null,
          weatherSensitivity: rec.seasonality?.weatherSensitivity ?? null,
        },
      },
    ],
  };
}
