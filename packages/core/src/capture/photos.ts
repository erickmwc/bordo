import { haversineKm } from '../geo/index.js';
import type { TripPhoto, TripStep } from '../schemas/entities.js';

export interface PhotoMetadataLike {
  takenAt: string;
  lat: number | null;
  lng: number | null;
}

export interface PhotoMatchOptions {
  /** Margem antes/depois do intervalo do passo para encaixe por horário (padrão: 15 min) */
  timeWindowMarginMinutes?: number;
  /** Distância máxima em metros quando a foto tem GPS e bate no horário do passo (padrão: 500 m) */
  maxGpsDistanceWithTimeMeters?: number;
  /** Distância máxima em metros para encaixe apenas por proximidade GPS no mesmo dia (padrão: 250 m) */
  gpsOnlyRadiusMeters?: number;
  /** Janela máxima em minutos para encaixe apenas por horário quando não há GPS (padrão: 120 min) */
  timeOnlyFallbackMinutes?: number;
}

export type PhotoMatchConfidence =
  | 'time_and_gps'
  | 'time_window'
  | 'gps_proximity'
  | 'time_fallback';

export interface PhotoStepMatch {
  stepId: string;
  confidence: PhotoMatchConfidence;
  distanceMeters: number | null;
  timeDiffMinutes: number;
}

function extractDate(iso: string): string {
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match?.[1]) return match[1];
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

function minutesOutsideInterval(takenMs: number, startMs: number, endMs: number): number {
  if (takenMs >= startMs && takenMs <= endMs) return 0;
  if (takenMs < startMs) return (startMs - takenMs) / 60_000;
  return (takenMs - endMs) / 60_000;
}

/**
 * Encaixa uma foto (metadados EXIF de data/hora e GPS) no Passo mais adequado da viagem.
 * Ordem de prioridade determinística:
 * 1. Dentro da janela de horário do passo (±15 min) + GPS próximo (≤ 500 m)
 * 2. Dentro da janela de horário do passo (±15 min) quando a foto não tem GPS
 * 3. Mesmo dia + GPS muito próximo (≤ 250 m), mesmo fora da janela de horário
 * 4. Mesmo dia + passo mais próximo no tempo (≤ 120 min) quando a foto não tem GPS
 */
export function matchPhotoToStep(
  photo: PhotoMetadataLike,
  steps: readonly TripStep[],
  options: PhotoMatchOptions = {},
): PhotoStepMatch | null {
  const timeMarginMin = options.timeWindowMarginMinutes ?? 15;
  const maxGpsWithTimeMeters = options.maxGpsDistanceWithTimeMeters ?? 500;
  const gpsOnlyRadiusMeters = options.gpsOnlyRadiusMeters ?? 250;
  const timeOnlyFallbackMin = options.timeOnlyFallbackMinutes ?? 120;

  const activeSteps = steps.filter((s) => !s.deletedAt);
  if (activeSteps.length === 0) return null;

  const takenMs = new Date(photo.takenAt).getTime();
  if (Number.isNaN(takenMs)) return null;

  const photoDate = extractDate(photo.takenAt);
  const hasGps =
    photo.lat !== null &&
    photo.lng !== null &&
    Number.isFinite(photo.lat) &&
    Number.isFinite(photo.lng);

  // 1. Janela de horário (+ GPS quando presente)
  let bestTimeMatch: PhotoStepMatch | null = null;
  for (const step of activeSteps) {
    const startMs = new Date(step.startedAt).getTime();
    const endMs = new Date(step.endedAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const diffMin = minutesOutsideInterval(takenMs, startMs, endMs);
    if (diffMin > timeMarginMin) continue;

    const distMeters = hasGps
      ? Math.round(
          haversineKm(
            { lat: photo.lat!, lng: photo.lng! },
            { lat: step.centerLat, lng: step.centerLng },
          ) * 1000,
        )
      : null;

    if (hasGps && distMeters !== null && distMeters > maxGpsWithTimeMeters) {
      continue;
    }

    const candidate: PhotoStepMatch = {
      stepId: step.id,
      confidence: hasGps ? 'time_and_gps' : 'time_window',
      distanceMeters: distMeters,
      timeDiffMinutes: Math.round(diffMin),
    };

    if (!bestTimeMatch) {
      bestTimeMatch = candidate;
    } else if (hasGps && candidate.distanceMeters !== null && bestTimeMatch.distanceMeters !== null) {
      if (
        candidate.distanceMeters < bestTimeMatch.distanceMeters ||
        (candidate.distanceMeters === bestTimeMatch.distanceMeters &&
          candidate.timeDiffMinutes < bestTimeMatch.timeDiffMinutes)
      ) {
        bestTimeMatch = candidate;
      }
    } else if (candidate.timeDiffMinutes < bestTimeMatch.timeDiffMinutes) {
      bestTimeMatch = candidate;
    }
  }

  if (bestTimeMatch) return bestTimeMatch;

  // 2. Proximidade GPS no mesmo dia (ou até 24h)
  if (hasGps) {
    let bestGpsMatch: PhotoStepMatch | null = null;
    for (const step of activeSteps) {
      const startMs = new Date(step.startedAt).getTime();
      const endMs = new Date(step.endedAt).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

      const diffMin = minutesOutsideInterval(takenMs, startMs, endMs);
      const sameDay = step.date === photoDate || diffMin <= 24 * 60;
      if (!sameDay) continue;

      const distMeters = Math.round(
        haversineKm(
          { lat: photo.lat!, lng: photo.lng! },
          { lat: step.centerLat, lng: step.centerLng },
        ) * 1000,
      );
      if (distMeters > gpsOnlyRadiusMeters) continue;

      if (
        !bestGpsMatch ||
        distMeters < (bestGpsMatch.distanceMeters ?? Infinity) ||
        (distMeters === bestGpsMatch.distanceMeters && diffMin < bestGpsMatch.timeDiffMinutes)
      ) {
        bestGpsMatch = {
          stepId: step.id,
          confidence: 'gps_proximity',
          distanceMeters: distMeters,
          timeDiffMinutes: Math.round(diffMin),
        };
      }
    }
    if (bestGpsMatch) return bestGpsMatch;
  }

  // 3. Fallback por horário no mesmo dia quando não há GPS na foto
  if (!hasGps) {
    let bestFallback: PhotoStepMatch | null = null;
    for (const step of activeSteps) {
      if (step.date !== photoDate) continue;
      const startMs = new Date(step.startedAt).getTime();
      const endMs = new Date(step.endedAt).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

      const diffMin = minutesOutsideInterval(takenMs, startMs, endMs);
      if (diffMin > timeOnlyFallbackMin) continue;

      if (!bestFallback || diffMin < bestFallback.timeDiffMinutes) {
        bestFallback = {
          stepId: step.id,
          confidence: 'time_fallback',
          distanceMeters: null,
          timeDiffMinutes: Math.round(diffMin),
        };
      }
    }
    if (bestFallback) return bestFallback;
  }

  return null;
}

/**
 * Recalcula encaixes para fotos ainda sem passo (ou para todas, se `onlyUnassigned = false`).
 */
export function reconcilePhotosWithSteps(
  photos: readonly TripPhoto[],
  steps: readonly TripStep[],
  options: PhotoMatchOptions & { onlyUnassigned?: boolean } = {},
): Array<{ photoId: string; stepId: string; match: PhotoStepMatch }> {
  const onlyUnassigned = options.onlyUnassigned ?? true;
  const activeStepIds = new Set(steps.filter((s) => !s.deletedAt).map((s) => s.id));
  const assignments: Array<{ photoId: string; stepId: string; match: PhotoStepMatch }> = [];

  for (const photo of photos) {
    if (photo.deletedAt) continue;
    if (onlyUnassigned && photo.stepId && activeStepIds.has(photo.stepId)) {
      continue;
    }
    const match = matchPhotoToStep(photo, steps, options);
    if (match && match.stepId !== photo.stepId) {
      assignments.push({ photoId: photo.id, stepId: match.stepId, match });
    }
  }

  return assignments;
}
