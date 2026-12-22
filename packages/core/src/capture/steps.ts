import { haversineKm } from '../geo/index.js';
import type { ItineraryItem, Place, TrackPoint, TripStep } from '../schemas/entities.js';

export interface StepDetectionOptions {
  /** Duração mínima parado para virar um Passo (padrão: 30 minutos) */
  minDurationMinutes?: number;
  /** Raio máximo em metros em torno do centro do agrupamento (padrão: 150 metros) */
  maxRadiusMeters?: number;
  /** Precisão máxima aceita em metros para considerar um ponto GPS (padrão: 250 m) */
  maxAccuracyMeters?: number;
  /** Distância máxima em metros para associar automaticamente a um lugar conhecido (padrão: 300 m) */
  placeMatchRadiusMeters?: number;
  /** Número mínimo de pontos no agrupamento (padrão: 2) */
  minPoints?: number;
  /** Lugares disponíveis no banco local para associação */
  places?: readonly Place[];
  /** Itens do roteiro da viagem para priorizar associação no mesmo dia */
  itineraryItems?: readonly ItineraryItem[];
  /** Passos já salvos, para preservar título/nota editados ao reprocessar */
  existingSteps?: readonly TripStep[];
}

export interface DetectedStepCandidate {
  date: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  centerLat: number;
  centerLng: number;
  pointCount: number;
  placeId: string | null;
  itineraryItemId: string | null;
  matchedPlaceName: string | null;
  matchedDistanceMeters: number | null;
  title: string;
  /** ID de um passo já existente que corresponde a este mesmo episódio, se houver */
  existingStepId: string | null;
}

export interface TrackPointLike {
  recordedAt: string;
  lat: number;
  lng: number;
  accuracyMeters?: number | null;
  deletedAt?: string | null;
}

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  return haversineKm(a, b) * 1000;
}

function extractIsoDate(iso: string): string {
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match?.[1]) return match[1];
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '1970-01-01';
  return parsed.toISOString().slice(0, 10);
}

function extractTimeHm(iso: string): string {
  const match = iso.match(/T(\d{2}:\d{2})/);
  if (match?.[1]) return match[1];
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '00:00';
  return `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
}

function computeCentroid(points: readonly { lat: number; lng: number }[]): {
  lat: number;
  lng: number;
} {
  let sumLat = 0;
  let sumLng = 0;
  for (const p of points) {
    sumLat += p.lat;
    sumLng += p.lng;
  }
  return {
    lat: Number((sumLat / points.length).toFixed(6)),
    lng: Number((sumLng / points.length).toFixed(6)),
  };
}

function fitsWithinRadius(
  points: readonly { lat: number; lng: number }[],
  candidatePoint: { lat: number; lng: number },
  maxRadiusMeters: number,
): boolean {
  const nextPoints = [...points, candidatePoint];
  const centroid = computeCentroid(nextPoints);
  for (const p of nextPoints) {
    if (haversineMeters(centroid, p) > maxRadiusMeters) {
      return false;
    }
  }
  return true;
}

function matchNearestPlace(
  center: { lat: number; lng: number },
  stepDate: string,
  places: readonly Place[],
  itineraryItems: readonly ItineraryItem[],
  maxRadiusMeters: number,
): {
  placeId: string | null;
  itineraryItemId: string | null;
  matchedPlaceName: string | null;
  matchedDistanceMeters: number | null;
} {
  const activePlaces = places.filter((p) => !p.deletedAt);
  const placeById = new Map(activePlaces.map((p) => [p.id, p]));
  const activeItems = itineraryItems.filter((item) => !item.deletedAt && item.placeId);

  // 1. Prioridade máxima: item do roteiro planejado para o mesmo dia
  let bestSameDay: { item: ItineraryItem; place: Place; dist: number } | null = null;
  let bestAnyDayItem: { item: ItineraryItem; place: Place; dist: number } | null = null;

  for (const item of activeItems) {
    const place = item.placeId ? placeById.get(item.placeId) : undefined;
    if (!place) continue;
    const dist = haversineMeters(center, place);
    if (dist > maxRadiusMeters) continue;

    if (item.date === stepDate) {
      if (!bestSameDay || dist < bestSameDay.dist) {
        bestSameDay = { item, place, dist };
      }
    } else if (!bestAnyDayItem || dist < bestAnyDayItem.dist) {
      bestAnyDayItem = { item, place, dist };
    }
  }

  if (bestSameDay) {
    return {
      placeId: bestSameDay.place.id,
      itineraryItemId: bestSameDay.item.id,
      matchedPlaceName: bestSameDay.item.title || bestSameDay.place.name,
      matchedDistanceMeters: Math.round(bestSameDay.dist),
    };
  }

  if (bestAnyDayItem) {
    return {
      placeId: bestAnyDayItem.place.id,
      itineraryItemId: bestAnyDayItem.item.id,
      matchedPlaceName: bestAnyDayItem.item.title || bestAnyDayItem.place.name,
      matchedDistanceMeters: Math.round(bestAnyDayItem.dist),
    };
  }

  // 2. Fallback: qualquer lugar cadastrado no cache local dentro do raio
  let bestPlace: { place: Place; dist: number } | null = null;
  for (const place of activePlaces) {
    const dist = haversineMeters(center, place);
    if (dist <= maxRadiusMeters && (!bestPlace || dist < bestPlace.dist)) {
      bestPlace = { place, dist };
    }
  }

  if (bestPlace) {
    return {
      placeId: bestPlace.place.id,
      itineraryItemId: null,
      matchedPlaceName: bestPlace.place.name,
      matchedDistanceMeters: Math.round(bestPlace.dist),
    };
  }

  return {
    placeId: null,
    itineraryItemId: null,
    matchedPlaceName: null,
    matchedDistanceMeters: null,
  };
}

function findMatchingExistingStep(
  candidate: {
    startedAt: string;
    endedAt: string;
    centerLat: number;
    centerLng: number;
  },
  existingSteps: readonly TripStep[],
  usedIds: Set<string>,
  maxRadiusMeters: number,
): TripStep | null {
  const cStart = new Date(candidate.startedAt).getTime();
  const cEnd = new Date(candidate.endedAt).getTime();
  const toleranceMs = 15 * 60 * 1000;

  let best: { step: TripStep; dist: number } | null = null;
  for (const step of existingSteps) {
    if (step.deletedAt || usedIds.has(step.id)) continue;
    const sStart = new Date(step.startedAt).getTime();
    const sEnd = new Date(step.endedAt).getTime();
    const overlaps = cStart <= sEnd + toleranceMs && cEnd >= sStart - toleranceMs;
    if (!overlaps) continue;

    const dist = haversineMeters(
      { lat: candidate.centerLat, lng: candidate.centerLng },
      { lat: step.centerLat, lng: step.centerLng },
    );
    if (dist <= maxRadiusMeters && (!best || dist < best.dist)) {
      best = { step, dist };
    }
  }
  return best?.step ?? null;
}

/**
 * Algoritmo determinístico (zero IA) de detecção de "Passos" (stay-points) a partir de pontos GPS.
 * Agrupa sequências consecutivas onde todos os pontos permanecem dentro de `maxRadiusMeters` (150 m)
 * do centroide por pelo menos `minDurationMinutes` (30 min), associando automaticamente
 * ao lugar mais próximo em `itinerary_items` ou `places`.
 */
export function detectStepsFromTrackPoints(
  rawPoints: readonly (TrackPoint | TrackPointLike)[],
  options: StepDetectionOptions = {},
): DetectedStepCandidate[] {
  const minDurationMinutes = options.minDurationMinutes ?? 30;
  const maxRadiusMeters = options.maxRadiusMeters ?? 150;
  const maxAccuracyMeters = options.maxAccuracyMeters ?? 250;
  const placeMatchRadiusMeters = options.placeMatchRadiusMeters ?? 300;
  const minPoints = Math.max(2, options.minPoints ?? 2);
  const places = options.places ?? [];
  const itineraryItems = options.itineraryItems ?? [];
  const existingSteps = options.existingSteps ?? [];

  const validPoints = rawPoints
    .filter((p) => {
      if (p.deletedAt) return false;
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return false;
      if (
        p.accuracyMeters !== undefined &&
        p.accuracyMeters !== null &&
        p.accuracyMeters > maxAccuracyMeters
      ) {
        return false;
      }
      return !Number.isNaN(new Date(p.recordedAt).getTime());
    })
    .map((p) => ({
      lat: p.lat,
      lng: p.lng,
      recordedAt: p.recordedAt,
      timestampMs: new Date(p.recordedAt).getTime(),
    }))
    .sort((a, b) => a.timestampMs - b.timestampMs);

  if (validPoints.length < minPoints) {
    return [];
  }

  const detected: DetectedStepCandidate[] = [];
  const usedExistingIds = new Set<string>();

  let i = 0;
  while (i < validPoints.length) {
    const cluster = [validPoints[i]!];
    let j = i + 1;

    while (j < validPoints.length) {
      const candidatePoint = validPoints[j]!;
      if (fitsWithinRadius(cluster, candidatePoint, maxRadiusMeters)) {
        cluster.push(candidatePoint);
        j += 1;
      } else {
        break;
      }
    }

    const first = cluster[0]!;
    const last = cluster[cluster.length - 1]!;
    const durationMinutes = (last.timestampMs - first.timestampMs) / 60_000;

    if (cluster.length >= minPoints && durationMinutes >= minDurationMinutes) {
      const center = computeCentroid(cluster);
      const date = extractIsoDate(first.recordedAt);
      const match = matchNearestPlace(
        center,
        date,
        places,
        itineraryItems,
        placeMatchRadiusMeters,
      );
      const existing = findMatchingExistingStep(
        {
          startedAt: first.recordedAt,
          endedAt: last.recordedAt,
          centerLat: center.lat,
          centerLng: center.lng,
        },
        existingSteps,
        usedExistingIds,
        Math.max(maxRadiusMeters, 200),
      );
      if (existing) {
        usedExistingIds.add(existing.id);
      }

      detected.push({
        date,
        startedAt: first.recordedAt,
        endedAt: last.recordedAt,
        durationMinutes: Math.round(durationMinutes),
        centerLat: center.lat,
        centerLng: center.lng,
        pointCount: cluster.length,
        placeId: match.placeId,
        itineraryItemId: match.itineraryItemId,
        matchedPlaceName: match.matchedPlaceName,
        matchedDistanceMeters: match.matchedDistanceMeters,
        title: existing?.title || match.matchedPlaceName || `Parada · ${extractTimeHm(first.recordedAt)}`,
        existingStepId: existing?.id ?? null,
      });

      i = j;
    } else {
      i += 1;
    }
  }

  return detected;
}

/**
 * Calcula a distância total percorrida (em km) ao longo de uma lista de pontos GPS ordenados por horário.
 */
export function computeTrackDistanceKm(rawPoints: readonly TrackPointLike[]): number {
  const sorted = rawPoints
    .filter((p) => !p.deletedAt && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

  let totalKm = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    totalKm += haversineKm(sorted[i - 1]!, sorted[i]!);
  }
  return Number(totalKm.toFixed(2));
}
