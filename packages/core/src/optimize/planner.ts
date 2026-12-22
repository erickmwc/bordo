import { estimateTravelBetween, haversineKm, type Coordinates } from '../geo/index.js';
import type { ItineraryItemType, PlaceCategory } from '../schemas/entities.js';
import { optimizeDayOrder } from './index.js';
import {
  DEFAULT_TRAVELER_PROFILE,
  scorePlaceForTraveler,
  type PlaceDimensionScores,
  type PlaceLogistics,
  type PlaceScoreResult,
  type PlaceSeasonality,
  type PlaceTravelerFit,
  type TravelerScoringProfile,
} from './scoring.js';

export type TravelerInterest =
  | 'museums'
  | 'panoramics'
  | 'monuments'
  | 'food'
  | 'nature_daytrips';

export type TripPace = 'relaxed' | 'balanced' | 'intense';

export type DayComfortLevel = 'light' | 'balanced' | 'packed';

export interface PaceConfig {
  /** Minutos úteis totais no dia (visitas + deslocamentos + folgas) */
  maxActiveMinutes: number;
  /** Minutos de folga entre paradas */
  bufferMinutes: number;
  /** Horário padrão de início do passeio (em minutos desde 00:00) */
  defaultStartMinutes: number;
}

export const PACE_CONFIGS: Record<TripPace, PaceConfig> = {
  relaxed: {
    maxActiveMinutes: 330, // 5h30
    bufferMinutes: 20,
    defaultStartMinutes: 9 * 60 + 30, // 09:30
  },
  balanced: {
    maxActiveMinutes: 450, // 7h30
    bufferMinutes: 15,
    defaultStartMinutes: 9 * 60, // 09:00
  },
  intense: {
    maxActiveMinutes: 570, // 9h30
    bufferMinutes: 10,
    defaultStartMinutes: 8 * 60 + 30, // 08:30
  },
};

export const DEFAULT_DURATION_BY_CATEGORY: Record<PlaceCategory, number> = {
  museum: 105,
  memorial: 75,
  monument: 60,
  attraction: 75,
  church: 45,
  viewpoint: 45,
  park: 75,
  restaurant: 75,
  cafe: 45,
  lodging: 30,
  transport: 45,
  shopping: 60,
  other: 60,
};

export interface PlannerStopInput {
  id: string;
  title: string;
  type: ItineraryItemType;
  category?: PlaceCategory | null;
  /** Data atual (YYYY-MM-DD) ou null se vier do Banco de Ideias */
  date: string | null;
  /** Se preenchido (HH:mm), o item permanece fixo nesse dia/horário */
  startTime: string | null;
  durationMinutes: number | null;
  coordinates: Coordinates | null;
  /** Distância opcional em km ao centro da cidade base (para identificar bate-voltas) */
  distanceFromCityKm?: number;
}

export interface PlannerDaySlot {
  date: string;
  /** Fator de capacidade (ex.: 0.65 em dia de chegada/saída ou 1.0 em dia inteiro) */
  capacityFactor?: number;
  /** Âncora de partida do dia (ex.: hospedagem da noite) */
  lodgingCoordinates?: Coordinates | null;
}

export interface PlannedStopSchedule {
  id: string;
  suggestedStartTime: string;
  suggestedEndTime: string;
  durationMinutes: number;
  travelFromPrevMinutes: number;
  travelFromPrevKm: number;
  travelMode: 'walk' | 'drive' | null;
  interestMatch: boolean;
}

export interface PlannedDayResult {
  date: string;
  stops: PlannedStopSchedule[];
  totalVisitMinutes: number;
  totalTravelMinutes: number;
  totalBufferMinutes: number;
  totalActiveMinutes: number;
  budgetMinutes: number;
  totalDistanceKm: number;
  comfortLevel: DayComfortLevel;
}

export interface AutoPlanResult {
  days: PlannedDayResult[];
  /** IDs que não couberam com conforto dentro do ritmo escolhido (ficam no Banco de Ideias) */
  overflowIds: string[];
  originalDistanceKm: number;
  plannedDistanceKm: number;
  savedKm: number;
  changed: boolean;
}

export interface CatalogPlaceCandidate {
  wikidataId: string;
  name: string;
  city: string;
  countryCode: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  fameScore: number;
  isUnesco?: boolean;
  summary: string | null;
  wikipediaUrl: string | null;
  photoUrl: string | null;
  photoAuthor: string | null;
  photoLicense: string | null;
  scores?: PlaceDimensionScores | null;
  seasonality?: PlaceSeasonality | null;
  travelerFit?: PlaceTravelerFit | null;
  logistics?: PlaceLogistics | null;
  practicalTips?: string | null;
}

export interface RankedPlaceSuggestion {
  place: CatalogPlaceCandidate;
  distanceFromCityKm: number;
  estimatedDriveMinutes: number;
  isNearbyDayTrip: boolean;
  interestScore: number;
  matchedInterests: TravelerInterest[];
  scoreResult?: PlaceScoreResult;
}

function parseHmToMinutes(hm: string | null): number | null {
  if (!hm) return null;
  const m = hm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatMinutesToHm(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 55, Math.round(totalMin / 5) * 5));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getEffectiveDurationMinutes(stop: {
  durationMinutes: number | null;
  category?: PlaceCategory | null;
  type?: ItineraryItemType;
}): number {
  if (stop.durationMinutes && stop.durationMinutes > 0) {
    return stop.durationMinutes;
  }
  if (stop.category && DEFAULT_DURATION_BY_CATEGORY[stop.category]) {
    return DEFAULT_DURATION_BY_CATEGORY[stop.category];
  }
  if (stop.type === 'meal') return 75;
  if (stop.type === 'activity') return 90;
  return 60;
}

/**
 * Pontua o quanto um lugar combina com os interesses escolhidos pelo viajante (0 a 100+).
 * 100% determinístico (zero IA / zero tokens).
 */
export function evaluateInterestMatch(
  params: {
    category?: PlaceCategory | null;
    type?: ItineraryItemType;
    distanceFromCityKm?: number;
  },
  interests: readonly TravelerInterest[],
): { score: number; matched: TravelerInterest[] } {
  if (interests.length === 0) {
    return { score: 10, matched: [] };
  }

  const cat = params.category ?? 'attraction';
  const dist = params.distanceFromCityKm ?? 0;
  const isOutsideCity = dist >= 8 && dist <= 130;
  let score = 0;
  const matched: TravelerInterest[] = [];

  for (const interest of interests) {
    if (interest === 'museums' && (cat === 'museum' || cat === 'memorial')) {
      score += cat === 'museum' ? 36 : 28;
      matched.push(interest);
    } else if (
      interest === 'panoramics' &&
      (cat === 'viewpoint' || cat === 'park' || (isOutsideCity && (cat === 'monument' || cat === 'attraction')))
    ) {
      score += cat === 'viewpoint' ? 38 : cat === 'park' ? 24 : 20;
      if (isOutsideCity) score += 12;
      matched.push(interest);
    } else if (
      interest === 'monuments' &&
      (cat === 'monument' || cat === 'church' || cat === 'attraction')
    ) {
      score += cat === 'monument' ? 32 : cat === 'church' ? 26 : 20;
      matched.push(interest);
    } else if (
      interest === 'food' &&
      (cat === 'restaurant' || cat === 'cafe' || params.type === 'meal')
    ) {
      score += 34;
      matched.push(interest);
    } else if (
      interest === 'nature_daytrips' &&
      (cat === 'park' || cat === 'viewpoint' || isOutsideCity)
    ) {
      score += isOutsideCity ? 36 : 26;
      matched.push(interest);
    }
  }

  return { score, matched };
}

/**
 * Encontra sugestões do catálogo offline filtradas e ranqueadas pelos interesses do viajante:
 * - `inCity`: atrações dentro da cidade (< 8 km)
 * - `nearbyDayTrips`: passeios / panorâmicas / bate-voltas próximos fora da cidade (8 km a 130 km)
 */
export function findInterestSuggestionsForCity(params: {
  cityCenter: Coordinates;
  catalog: readonly CatalogPlaceCandidate[];
  interests: readonly TravelerInterest[];
  scoringProfile?: Partial<TravelerScoringProfile>;
  existingCoordinates?: readonly Coordinates[];
  maxInCity?: number;
  maxNearbyDayTrips?: number;
  nearbyMaxKm?: number;
}): {
  inCity: RankedPlaceSuggestion[];
  nearbyDayTrips: RankedPlaceSuggestion[];
} {
  const {
    cityCenter,
    catalog,
    interests,
    scoringProfile,
    existingCoordinates = [],
    maxInCity = 6,
    maxNearbyDayTrips = 6,
    nearbyMaxKm = 130,
  } = params;

  const effectiveProfile: TravelerScoringProfile = {
    ...DEFAULT_TRAVELER_PROFILE,
    ...scoringProfile,
    interests: scoringProfile?.interests ?? interests,
  };

  const isAlreadyAdded = (lat: number, lng: number) =>
    existingCoordinates.some((c) => haversineKm(c, { lat, lng }) < 0.12);

  const inCity: RankedPlaceSuggestion[] = [];
  const nearbyDayTrips: RankedPlaceSuggestion[] = [];

  for (const place of catalog) {
    if (isAlreadyAdded(place.lat, place.lng)) continue;
    const distKm = haversineKm(cityCenter, { lat: place.lat, lng: place.lng });
    if (distKm > nearbyMaxKm) continue;

    const isNearbyDayTrip = distKm >= 8;
    const { score, matched } = evaluateInterestMatch(
      { category: place.category, distanceFromCityKm: distKm },
      interests,
    );

    const scoreResult = scorePlaceForTraveler(
      {
        category: place.category,
        fameScore: place.fameScore,
        isUnesco: place.isUnesco,
        isOutsideBaseCity: isNearbyDayTrip,
        distanceFromBaseKm: distKm,
        scores: place.scores,
        seasonality: place.seasonality,
        travelerFit: place.travelerFit,
        logistics: place.logistics,
      },
      effectiveProfile,
    );

    // Se o catálogo for rico (v2 com 11 dimensões), usa diretamente a nota 0-100;
    // senão combina pontuação de categoria + fama (compatível com países v1).
    const fameBonus = Math.min(25, place.fameScore / 4) + (place.isUnesco ? 12 : 0);
    const totalRank = place.scores
      ? scoreResult.total - (isNearbyDayTrip ? distKm * 0.04 : 0)
      : score * 2 + fameBonus - (isNearbyDayTrip ? distKm * 0.08 : 0);

    const estimatedDriveMinutes = Math.max(15, Math.round(((distKm * 1.35) / 60) * 60));

    const entry: RankedPlaceSuggestion = {
      place,
      distanceFromCityKm: Number(distKm.toFixed(1)),
      estimatedDriveMinutes,
      isNearbyDayTrip,
      interestScore: Math.round(totalRank),
      matchedInterests: matched,
      scoreResult,
    };

    if (isNearbyDayTrip) {
      nearbyDayTrips.push(entry);
    } else {
      inCity.push(entry);
    }
  }

  inCity.sort((a, b) => b.interestScore - a.interestScore);
  nearbyDayTrips.sort((a, b) => b.interestScore - a.interestScore);

  return {
    inCity: inCity.slice(0, maxInCity),
    nearbyDayTrips: nearbyDayTrips.slice(0, maxNearbyDayTrips),
  };
}

function estimateSegmentTravel(a: Coordinates | null, b: Coordinates | null): {
  minutes: number;
  km: number;
  mode: 'walk' | 'drive' | null;
} {
  if (!a || !b) return { minutes: 0, km: 0, mode: null };
  const est = estimateTravelBetween(a, b);
  if (est.straightLineKm <= 2.2) {
    return {
      minutes: est.walkingMinutes,
      km: est.straightLineKm,
      mode: 'walk',
    };
  }
  return {
    minutes: est.drivingMinutes,
    km: est.straightLineKm,
    mode: 'drive',
  };
}

/**
 * Calcula a programação (ordem ótima + tempos de visita/deslocamento + horários sugeridos)
 * para um único dia.
 */
function buildSingleDaySchedule(
  date: string,
  dayStops: readonly PlannerStopInput[],
  lodging: Coordinates | null,
  pace: TripPace,
  capacityFactor: number,
  interests: readonly TravelerInterest[],
): PlannedDayResult {
  const cfg = PACE_CONFIGS[pace];
  const budgetMinutes = Math.round(cfg.maxActiveMinutes * capacityFactor);

  const opt = optimizeDayOrder(
    dayStops.map((s) => ({
      id: s.id,
      coordinates: s.coordinates,
      startTime: s.startTime,
    })),
    lodging,
  );

  const stopMap = new Map(dayStops.map((s) => [s.id, s]));
  const ordered = opt.optimizedOrderIds
    .map((id) => stopMap.get(id))
    .filter((s): s is PlannerStopInput => Boolean(s));

  let cursorMin = cfg.defaultStartMinutes;
  let prevCoords: Coordinates | null = lodging;
  let totalVisitMinutes = 0;
  let totalTravelMinutes = 0;
  let totalBufferMinutes = 0;
  let totalDistanceKm = 0;

  const scheduled: PlannedStopSchedule[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const stop = ordered[i]!;
    const duration = getEffectiveDurationMinutes(stop);
    const travel = estimateSegmentTravel(prevCoords, stop.coordinates);

    // Somar distância apenas entre atrações (e do hotel até a primeira parada se existir)
    if (i > 0 || lodging) {
      totalTravelMinutes += travel.minutes;
      totalDistanceKm += travel.km;
    }

    const buffer = i > 0 ? cfg.bufferMinutes : 0;
    totalBufferMinutes += buffer;

    const fixedStart = parseHmToMinutes(stop.startTime);
    const arrivalMin = cursorMin + travel.minutes + buffer;
    const startMin = fixedStart !== null ? fixedStart : arrivalMin;
    const endMin = startMin + duration;

    totalVisitMinutes += duration;
    cursorMin = Math.max(cursorMin, endMin);
    if (stop.coordinates) {
      prevCoords = stop.coordinates;
    }

    const { matched } = evaluateInterestMatch(
      {
        category: stop.category,
        type: stop.type,
        distanceFromCityKm: stop.distanceFromCityKm,
      },
      interests,
    );

    scheduled.push({
      id: stop.id,
      suggestedStartTime: stop.startTime ?? formatMinutesToHm(startMin),
      suggestedEndTime: formatMinutesToHm(endMin),
      durationMinutes: duration,
      travelFromPrevMinutes: i === 0 && !lodging ? 0 : travel.minutes,
      travelFromPrevKm: i === 0 && !lodging ? 0 : Number(travel.km.toFixed(2)),
      travelMode: i === 0 && !lodging ? null : travel.mode,
      interestMatch: matched.length > 0,
    });
  }

  const totalActiveMinutes = totalVisitMinutes + totalTravelMinutes + totalBufferMinutes;
  const ratio = budgetMinutes > 0 ? totalActiveMinutes / budgetMinutes : 1;
  const comfortLevel: DayComfortLevel =
    ratio <= 0.72 ? 'light' : ratio <= 1.12 ? 'balanced' : 'packed';

  return {
    date,
    stops: scheduled,
    totalVisitMinutes,
    totalTravelMinutes,
    totalBufferMinutes,
    totalActiveMinutes,
    budgetMinutes,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    comfortLevel,
  };
}

/**
 * Agrupamento geográfico determinístico (k-means com inicialização farthest-point)
 * para juntar atrações próximas no mesmo dia.
 */
function clusterStopsGeographically(
  stops: readonly PlannerStopInput[],
  k: number,
): PlannerStopInput[][] {
  if (k <= 1 || stops.length <= 1) {
    return [stops.slice()];
  }

  const withCoords = stops.filter((s) => s.coordinates !== null);
  const withoutCoords = stops.filter((s) => s.coordinates === null);

  if (withCoords.length <= k) {
    const groups: PlannerStopInput[][] = Array.from({ length: k }, () => []);
    withCoords.forEach((s, idx) => groups[idx % k]!.push(s));
    withoutCoords.forEach((s, idx) => groups[idx % k]!.push(s));
    return groups;
  }

  // Inicialização determinística (farthest-point sampling a partir do ponto mais a oeste/norte)
  const sortedForSeed = [...withCoords].sort(
    (a, b) => a.coordinates!.lng - b.coordinates!.lng || a.coordinates!.lat - b.coordinates!.lat,
  );
  const centroids: Coordinates[] = [sortedForSeed[0]!.coordinates!];

  while (centroids.length < k) {
    let farthest: Coordinates = sortedForSeed[0]!.coordinates!;
    let bestMinDist = -1;
    for (const s of withCoords) {
      const minDist = Math.min(...centroids.map((c) => haversineKm(c, s.coordinates!)));
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        farthest = s.coordinates!;
      }
    }
    centroids.push(farthest);
  }

  let assignments = new Array<number>(withCoords.length).fill(0);

  for (let iter = 0; iter < 15; iter += 1) {
    let changed = false;
    const nextAssignments = withCoords.map((s, idx) => {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < centroids.length; c += 1) {
        const d = haversineKm(centroids[c]!, s.coordinates!);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      if (bestC !== assignments[idx]) changed = true;
      return bestC;
    });
    assignments = nextAssignments;
    if (!changed) break;

    for (let c = 0; c < centroids.length; c += 1) {
      const members = withCoords.filter((_, idx) => assignments[idx] === c);
      if (members.length === 0) continue;
      const lat = members.reduce((acc, m) => acc + m.coordinates!.lat, 0) / members.length;
      const lng = members.reduce((acc, m) => acc + m.coordinates!.lng, 0) / members.length;
      centroids[c] = { lat, lng };
    }
  }

  const groups: PlannerStopInput[][] = Array.from({ length: k }, () => []);
  withCoords.forEach((s, idx) => {
    groups[assignments[idx]!]!.push(s);
  });
  withoutCoords.forEach((s, idx) => {
    // Distribuir itens sem coordenadas no grupo menos cheio
    let smallestIdx = 0;
    for (let g = 1; g < groups.length; g += 1) {
      if (groups[g]!.length < groups[smallestIdx]!.length) smallestIdx = g;
    }
    groups[(smallestIdx + idx) % k]!.push(s);
  });

  return groups;
}

function groupCentroid(stops: readonly PlannerStopInput[]): Coordinates | null {
  const pts = stops.filter((s) => s.coordinates !== null);
  if (pts.length === 0) return null;
  return {
    lat: pts.reduce((acc, p) => acc + p.coordinates!.lat, 0) / pts.length,
    lng: pts.reduce((acc, p) => acc + p.coordinates!.lng, 0) / pts.length,
  };
}

/**
 * Autoplanejador determinístico (0 tokens, 100% offline) para um dia ou múltiplos dias de uma cidade:
 * 1. Mantém fixas as paradas que têm `startTime` nos seus dias originais.
 * 2. Agrupa geograficamente as paradas flexíveis para juntar atrações próximas no mesmo dia.
 * 3. Prioriza atrações que batem com os `interests` do viajante quando o tempo é limitado.
 * 4. Respeita o orçamento de horas por dia (`pace`: tranquilo / equilibrado / intenso)
 *    somando duração de visita + deslocamentos estimados + folga entre paradas.
 * 5. Ordena cada dia com 2-opt saindo da hospedagem da noite e calcula horários sugeridos.
 */
export function autoPlanItinerary(params: {
  days: readonly PlannerDaySlot[];
  stops: readonly PlannerStopInput[];
  pace: TripPace;
  interests: readonly TravelerInterest[];
}): AutoPlanResult {
  const { days, stops, pace, interests } = params;
  if (days.length === 0) {
    return {
      days: [],
      overflowIds: stops.map((s) => s.id),
      originalDistanceKm: 0,
      plannedDistanceKm: 0,
      savedKm: 0,
      changed: false,
    };
  }

  const cfg = PACE_CONFIGS[pace];
  const dayDateSet = new Set(days.map((d) => d.date));

  // Calcular distância original nos dias selecionados
  let originalDistanceKm = 0;
  for (const d of days) {
    const origStops = stops.filter((s) => s.date === d.date && s.coordinates !== null);
    let prev: Coordinates | null = d.lodgingCoordinates ?? null;
    for (const s of origStops) {
      if (prev && s.coordinates) {
        originalDistanceKm += haversineKm(prev, s.coordinates);
      }
      prev = s.coordinates;
    }
  }

  // Caso de 1 único dia: apenas otimiza ordem, verifica orçamento e calcula horários
  if (days.length === 1) {
    const slot = days[0]!;
    const dayResult = buildSingleDaySchedule(
      slot.date,
      stops,
      slot.lodgingCoordinates ?? null,
      pace,
      slot.capacityFactor ?? 1,
      interests,
    );
    const origOrder = stops.filter((s) => s.date === slot.date).map((s) => s.id);
    const nextOrder = dayResult.stops.map((s) => s.id);
    const changed =
      origOrder.length !== nextOrder.length || origOrder.some((id, idx) => id !== nextOrder[idx]);
    return {
      days: [dayResult],
      overflowIds: [],
      originalDistanceKm: Number(originalDistanceKm.toFixed(2)),
      plannedDistanceKm: dayResult.totalDistanceKm,
      savedKm: Number(Math.max(0, originalDistanceKm - dayResult.totalDistanceKm).toFixed(2)),
      changed,
    };
  }

  // Multi-dia: separar paradas fixas (com startTime em algum dos dias) das flexíveis
  const fixedByDay = new Map<string, PlannerStopInput[]>();
  for (const d of days) fixedByDay.set(d.date, []);

  const flexibleStops: PlannerStopInput[] = [];
  for (const stop of stops) {
    if (stop.startTime && stop.date && dayDateSet.has(stop.date)) {
      fixedByDay.get(stop.date)!.push(stop);
    } else {
      flexibleStops.push(stop);
    }
  }

  // Agrupar paradas flexíveis em K clusters geográficos
  const clusters = clusterStopsGeographically(flexibleStops, days.length);

  // Alinhar clusters aos dias: se um dia tem parada fixa com coordenada, aproximar o cluster mais próximo
  const dayBuckets = new Map<string, PlannerStopInput[]>();
  const remainingClusters = clusters.map((c, idx) => ({
    idx,
    stops: c,
    centroid: groupCentroid(c),
  }));

  for (const d of days) {
    dayBuckets.set(d.date, [...(fixedByDay.get(d.date) ?? [])]);
  }

  const assignedDayIndices = new Set<number>();

  // Primeiro: dias com paradas fixas puxam o cluster geograficamente mais próximo
  days.forEach((d, dayIdx) => {
    const fixed = fixedByDay.get(d.date) ?? [];
    const fixedCenter = groupCentroid(fixed);
    if (!fixedCenter || remainingClusters.length === 0) return;

    let bestPos = 0;
    let bestDist = Infinity;
    remainingClusters.forEach((cl, pos) => {
      const dist = cl.centroid ? haversineKm(fixedCenter, cl.centroid) : 9999;
      if (dist < bestDist) {
        bestDist = dist;
        bestPos = pos;
      }
    });

    const picked = remainingClusters.splice(bestPos, 1)[0]!;
    dayBuckets.get(d.date)!.push(...picked.stops);
    assignedDayIndices.add(dayIdx);
  });

  // Segundo: atribuir clusters restantes aos dias livres (maior cluster para dias com maior capacidade)
  const unassignedDayIndices = days
    .map((_, idx) => idx)
    .filter((idx) => !assignedDayIndices.has(idx))
    .sort((a, b) => (days[b]!.capacityFactor ?? 1) - (days[a]!.capacityFactor ?? 1));

  remainingClusters.sort((a, b) => b.stops.length - a.stops.length);

  unassignedDayIndices.forEach((dayIdx, pos) => {
    const cl = remainingClusters[pos];
    if (cl) {
      dayBuckets.get(days[dayIdx]!.date)!.push(...cl.stops);
    }
  });

  // Terceiro: respeitar orçamento de tempo por dia (priorizando interesses do viajante!)
  const dayBudgetMap = new Map(
    days.map((d) => [d.date, Math.round(cfg.maxActiveMinutes * (d.capacityFactor ?? 1))]),
  );

  const estimateBucketMinutes = (date: string, list: readonly PlannerStopInput[]): number => {
    const slot = days.find((d) => d.date === date);
    return buildSingleDaySchedule(
      date,
      list,
      slot?.lodgingCoordinates ?? null,
      pace,
      slot?.capacityFactor ?? 1,
      interests,
    ).totalActiveMinutes;
  };

  const overflowPool: PlannerStopInput[] = [];

  for (const d of days) {
    const budget = dayBudgetMap.get(d.date) ?? cfg.maxActiveMinutes;
    const maxAllowed = Math.round(budget * 1.15);
    const current = dayBuckets.get(d.date) ?? [];
    if (estimateBucketMinutes(d.date, current) <= maxAllowed) continue;

    const fixed = current.filter((s) => s.startTime && s.date === d.date);
    const flex = current.filter((s) => !(s.startTime && s.date === d.date));

    // Ordenar flexíveis por relevância para os interesses (mais relevantes ficam no dia)
    flex.sort((a, b) => {
      const sa = evaluateInterestMatch(
        { category: a.category, type: a.type, distanceFromCityKm: a.distanceFromCityKm },
        interests,
      ).score;
      const sb = evaluateInterestMatch(
        { category: b.category, type: b.type, distanceFromCityKm: b.distanceFromCityKm },
        interests,
      ).score;
      return sb - sa;
    });

    const kept: PlannerStopInput[] = [...fixed];
    for (const candidate of flex) {
      const trial = [...kept, candidate];
      if (estimateBucketMinutes(d.date, trial) <= maxAllowed) {
        kept.push(candidate);
      } else {
        overflowPool.push(candidate);
      }
    }
    dayBuckets.set(d.date, kept);
  }

  // Quarto: tentar realocar excedentes em dias que ainda tenham espaço (priorizando interesse + proximidade)
  overflowPool.sort((a, b) => {
    const sa = evaluateInterestMatch(
      { category: a.category, type: a.type, distanceFromCityKm: a.distanceFromCityKm },
      interests,
    ).score;
    const sb = evaluateInterestMatch(
      { category: b.category, type: b.type, distanceFromCityKm: b.distanceFromCityKm },
      interests,
    ).score;
    return sb - sa;
  });

  const overflowIds: string[] = [];
  for (const extra of overflowPool) {
    let bestDate: string | null = null;
    let bestScore = Infinity;

    for (const d of days) {
      const budget = dayBudgetMap.get(d.date) ?? cfg.maxActiveMinutes;
      const maxAllowed = Math.round(budget * 1.12);
      const list = dayBuckets.get(d.date) ?? [];
      const trialMinutes = estimateBucketMinutes(d.date, [...list, extra]);
      if (trialMinutes > maxAllowed) continue;

      const center = groupCentroid(list) ?? d.lodgingCoordinates ?? null;
      const distPenalty = center && extra.coordinates ? haversineKm(center, extra.coordinates) : 2;
      const loadPenalty = trialMinutes / Math.max(1, budget);
      const combined = distPenalty + loadPenalty;
      if (combined < bestScore) {
        bestScore = combined;
        bestDate = d.date;
      }
    }

    if (bestDate) {
      dayBuckets.get(bestDate)!.push(extra);
    } else {
      overflowIds.push(extra.id);
    }
  }

  // Quinto: montar resultado final ordenado por dia com horários e distâncias
  const plannedDays = days.map((d) =>
    buildSingleDaySchedule(
      d.date,
      dayBuckets.get(d.date) ?? [],
      d.lodgingCoordinates ?? null,
      pace,
      d.capacityFactor ?? 1,
      interests,
    ),
  );

  const plannedDistanceKm = Number(
    plannedDays.reduce((acc, d) => acc + d.totalDistanceKm, 0).toFixed(2),
  );

  // Verificar se houve mudança em relação ao estado original
  let changed = overflowIds.length > 0;
  if (!changed) {
    for (const pd of plannedDays) {
      const origIds = stops.filter((s) => s.date === pd.date).map((s) => s.id);
      const nextIds = pd.stops.map((s) => s.id);
      if (
        origIds.length !== nextIds.length ||
        origIds.some((id, idx) => id !== nextIds[idx])
      ) {
        changed = true;
        break;
      }
    }
  }

  return {
    days: plannedDays,
    overflowIds,
    originalDistanceKm: Number(originalDistanceKm.toFixed(2)),
    plannedDistanceKm,
    savedKm: Number(Math.max(0, originalDistanceKm - plannedDistanceKm).toFixed(2)),
    changed,
  };
}
