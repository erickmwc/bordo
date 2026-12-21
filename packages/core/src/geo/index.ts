import type { Bbox } from '../schemas/common.js';
import type { DistanceUnit } from '../schemas/entities.js';

export interface Coordinates {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371.0088;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Calcula a distância em linha reta (Haversine) em quilômetros entre dois pontos.
 */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_KM * c;
}

export interface TravelEstimate {
  /** Distância em linha reta (km) */
  straightLineKm: number;
  /** Tempo estimado a pé em minutos: distância × 1,3 ÷ 4,5 km/h */
  walkingMinutes: number;
  /** Tempo estimado de carro/transporte em cidade: distância × 1,4 ÷ 25 km/h */
  drivingMinutes: number;
  /** Modo recomendado conforme distância (até 2,2 km a pé; acima de transporte/carro) */
  recommendedMode: 'walk' | 'drive';
}

/**
 * Estima tempo a pé e de carro/transporte localmente, sem API externa.
 * Fórmula especificada:
 * - a pé = distância × 1,3 ÷ 4,5 km/h
 * - carro/transporte urbano = distância × 1,4 ÷ 25 km/h
 */
export function estimateTravelBetween(a: Coordinates, b: Coordinates): TravelEstimate {
  const straightLineKm = haversineKm(a, b);
  const walkingHours = (straightLineKm * 1.3) / 4.5;
  const drivingHours = (straightLineKm * 1.4) / 25;

  const walkingMinutes = Math.max(1, Math.round(walkingHours * 60));
  const drivingMinutes = Math.max(1, Math.round(drivingHours * 60));

  return {
    straightLineKm,
    walkingMinutes,
    drivingMinutes,
    recommendedMode: straightLineKm <= 2.2 ? 'walk' : 'drive',
  };
}

/**
 * Converte quilômetros para milhas ou mantém em km.
 */
export function convertDistance(km: number, unit: DistanceUnit): number {
  return unit === 'mi' ? km * 0.62137119 : km;
}

/**
 * Calcula a bounding box [minLng, minLat, maxLng, maxLat] englobando uma lista de pontos
 * mais uma margem em quilômetros (padrão: 3 km para pacotes de mapa offline de cidades).
 */
export function computeBboxWithMargin(points: readonly Coordinates[], marginKm = 3): Bbox {
  if (points.length === 0) {
    return [-180, -85, 180, 85];
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const centerLat = (minLat + maxLat) / 2;
  const latDelta = marginKm / 111.32;
  const cosLat = Math.max(0.05, Math.cos(toRadians(centerLat)));
  const lngDelta = marginKm / (111.32 * cosLat);

  return [
    Math.max(-180, Number((minLng - lngDelta).toFixed(5))),
    Math.max(-85, Number((minLat - latDelta).toFixed(5))),
    Math.min(180, Number((maxLng + lngDelta).toFixed(5))),
    Math.min(85, Number((maxLat + latDelta).toFixed(5))),
  ];
}

/**
 * Verifica se um ponto está dentro de uma bounding box [minLng, minLat, maxLng, maxLat].
 */
export function isPointInBbox(point: Coordinates, bbox: Bbox): boolean {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return (
    point.lng >= minLng &&
    point.lng <= maxLng &&
    point.lat >= minLat &&
    point.lat <= maxLat
  );
}
