import { estimateTravelBetween, haversineKm, type Coordinates } from '../geo/index.js';
import type { ItineraryItemType, PlaceCategory } from '../schemas/entities.js';
import { optimizeSegment } from './index.js';
import { checkOpeningForDate } from './openingHours.js';
import type { HiddenGemInfo } from './themes.js';
import {
  DEFAULT_TRAVELER_PROFILE,
  scorePlaceForTraveler,
  type PlaceDimensionScores,
  type PlaceLogistics,
  type PlaceScoreResult,
  type PlaceSeasonality,
  type PlaceTravelerFit,
  type PlaceTide,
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
  /** Até que horas ainda se sugere visitar algo sem horário marcado (em minutos desde 00:00) */
  latestVisitEndMinutes: number;
}

/** Refeições sem horário marcado podem terminar mais tarde que as visitas */
const LATEST_MEAL_END_MINUTES = 22 * 60 + 30;
/** Restaurante sem horário marcado não entra antes disso (ninguém almoça às 9h) */
const EARLIEST_RESTAURANT_MINUTES = 11 * 60 + 30;

/** Depois disso já não é almoço */
const LATEST_LUNCH_START_MINUTES = 14 * 60;

/** Espera tolerada até o restaurante abrir; mais que isso, outra parada vai antes */
const MAX_IDLE_MINUTES = 20;

/** Passeio que só vale à noite (cruzeiro iluminado, concerto) não entra de dia */
const EARLIEST_EVENING_MINUTES = 17 * 60 + 30;

/** Dez minutos de espera incomodam como uns 600 m a pé */
const IDLE_COST_KM_PER_MINUTE = 0.06;
const LATE_LUNCH_COST_KM = 3;
/** Até aqui, testar todas as ordens é instantâneo */
const MAX_EXACT_STOPS = 9;

function isEveningOnly(stop: PlannerStopInput): boolean {
  const times = stop.bestTimeOfDay ?? [];
  return times.length > 0 && times.every((time) => time === 'evening' || time === 'sunset');
}

function earliestStart(stop: PlannerStopInput): number {
  if (isEveningOnly(stop)) return EARLIEST_EVENING_MINUTES;
  return stop.category === 'restaurant' ? EARLIEST_RESTAURANT_MINUTES : 0;
}

export const PACE_CONFIGS: Record<TripPace, PaceConfig> = {
  relaxed: {
    maxActiveMinutes: 330, // 5h30
    bufferMinutes: 20,
    defaultStartMinutes: 9 * 60 + 30, // 09:30
    latestVisitEndMinutes: 18 * 60 + 30, // 18:30
  },
  balanced: {
    maxActiveMinutes: 450, // 7h30
    bufferMinutes: 15,
    defaultStartMinutes: 9 * 60, // 09:00
    latestVisitEndMinutes: 19 * 60, // 19:00
  },
  intense: {
    maxActiveMinutes: 570, // 9h30
    bufferMinutes: 10,
    defaultStartMinutes: 8 * 60 + 30, // 08:30
    latestVisitEndMinutes: 20 * 60, // 20:00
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
  /** Melhores horários segundo o guia (`morning`, `afternoon`, `sunset`, `evening`) */
  bestTimeOfDay?: readonly string[] | null;
  /** Escolhida à mão nesta sessão: é a última a sair quando o dia não comporta tudo */
  pinned?: boolean;
}

/** Lugar que pode preencher o tempo livre (ideia guardada ou sugestão do guia offline). */
export interface PlannerFillCandidate extends PlannerStopInput {
  /** Quanto vale a pena para esta pessoa (nota 0-100, com bônus para o que ela já guardou) */
  value: number;
  /** Tema principal, para o dia não virar cinco museus seguidos */
  theme?: string | null;
  /** Texto do funcionamento no guia; fechado no dia = não entra */
  openingPattern?: string | null;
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
  /** Dois compromissos com horário marcado que não cabem um depois do outro */
  conflictsWithPrevious: boolean;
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
  /** IDs de `fillCandidates` que entraram no tempo livre */
  filledIds: string[];
  originalDistanceKm: number;
  plannedDistanceKm: number;
  savedKm: number;
  changed: boolean;
}

export interface CatalogPlaceCandidate {
  wikidataId: string;
  name: string;
  localName?: string | null;
  address?: string | null;
  city: string;
  countryCode: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  fameScore: number;
  fameTier?: string;
  gem?: HiddenGemInfo | null;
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
  tide?: PlaceTide | null;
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
        name: place.name,
        localName: place.localName,
        summary: place.summary,
        gem: place.gem,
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

export interface DayLoad {
  visitMinutes: number;
  travelMinutes: number;
  bufferMinutes: number;
  /** Visitas + deslocamentos + folgas: a mesma conta usada pelo limite do ritmo */
  activeMinutes: number;
}

/** Quanto tempo ocupa um dia com as paradas nesta ordem. */
export function estimateDayLoad(
  orderedStops: ReadonlyArray<
    Pick<PlannerStopInput, 'durationMinutes' | 'category' | 'type' | 'coordinates'>
  >,
  lodging: Coordinates | null,
  pace: TripPace,
): DayLoad {
  let visitMinutes = 0;
  let travelMinutes = 0;
  let from = lodging;
  for (const stop of orderedStops) {
    visitMinutes += getEffectiveDurationMinutes(stop);
    travelMinutes += estimateSegmentTravel(from, stop.coordinates).minutes;
    from = stop.coordinates ?? from;
  }
  const bufferMinutes = Math.max(0, orderedStops.length - 1) * PACE_CONFIGS[pace].bufferMinutes;
  return {
    visitMinutes,
    travelMinutes,
    bufferMinutes,
    activeMinutes: visitMinutes + travelMinutes + bufferMinutes,
  };
}

/** Minutos que cabem no dia: o ritmo, reduzido em dias de chegada ou viagem. */
export function getDayBudgetMinutes(pace: TripPace, capacityFactor = 1): number {
  return Math.round(PACE_CONFIGS[pace].maxActiveMinutes * capacityFactor);
}

interface SingleDaySchedule {
  day: PlannedDayResult;
  /** Paradas sem horário marcado que não cabem no dia sem invadir a noite */
  unscheduledIds: string[];
}

/**
 * Distribui as paradas sem horário marcado nos intervalos livres entre os compromissos fixos,
 * em ordem de relógio. Em cada intervalo escolhe a parada mais próxima que ainda termina a tempo
 * de chegar ao próximo compromisso; o que não cabe antes do fim do dia fica de fora.
 */
function arrangeStopsByClock(
  dayStops: readonly PlannerStopInput[],
  lodging: Coordinates | null,
  pace: TripPace,
  exact: boolean,
): { ordered: PlannerStopInput[]; unscheduled: PlannerStopInput[] } {
  const cfg = PACE_CONFIGS[pace];
  const startOf = (stop: PlannerStopInput) => parseHmToMinutes(stop.startTime);
  const fixed = dayStops
    .filter((s) => startOf(s) !== null)
    .sort((a, b) => startOf(a)! - startOf(b)!);
  let pending = dayStops.filter((s) => startOf(s) === null);

  const ordered: PlannerStopInput[] = [];
  let cursor = cfg.defaultStartMinutes;
  let position: Coordinates | null = lodging;

  /** Horário de término da sequência, ou `null` se alguma parada estourar o limite. */
  const simulate = (
    segment: readonly PlannerStopInput[],
    next: PlannerStopInput | null,
  ): number | null => {
    let time = cursor;
    let from = position;
    let isFirstOfDay = ordered.length === 0;
    for (const stop of segment) {
      time += estimateSegmentTravel(from, stop.coordinates).minutes;
      if (!isFirstOfDay) time += cfg.bufferMinutes;
      time = Math.max(time, earliestStart(stop)) + getEffectiveDurationMinutes(stop);
      const isMeal =
        stop.type === 'meal' || stop.category === 'restaurant' || stop.category === 'cafe';
      const latestEnd =
        isMeal || isEveningOnly(stop) ? LATEST_MEAL_END_MINUTES : cfg.latestVisitEndMinutes;
      if (time > latestEnd) return null;
      isFirstOfDay = false;
      from = stop.coordinates ?? from;
    }
    if (next) {
      const travelToNext = estimateSegmentTravel(from, next.coordinates).minutes;
      if (time + travelToNext + cfg.bufferMinutes > startOf(next)!) return null;
    }
    return time;
  };

  /** O restaurante flexível deste trecho começa em hora de almoço? (sem restaurante, sim) */
  const lunchOnTime = (segment: readonly PlannerStopInput[]): boolean => {
    const idx = segment.findIndex((s) => s.category === 'restaurant');
    if (idx < 0) return true;
    const end = simulate(segment.slice(0, idx + 1), null);
    const before = simulate(segment.slice(0, idx), null);
    return (
      end !== null &&
      before !== null &&
      // Nem cedo demais (esperar a cozinha abrir) nem tarde demais
      before >= EARLIEST_RESTAURANT_MINUTES - MAX_IDLE_MINUTES - 30 &&
      end - getEffectiveDurationMinutes(segment[idx]!) <= LATEST_LUNCH_START_MINUTES
    );
  };

  /**
   * Menor caminho entre todas as ordens possíveis do trecho que cabem no relógio. Esperar um lugar
   * abrir e almoçar tarde contam como caminhada extra. `null` se nenhuma ordem couber.
   */
  const shortestOrder = (
    segment: readonly PlannerStopInput[],
    next: PlannerStopInput | null,
  ): PlannerStopInput[] | null => {
    let best: PlannerStopInput[] | null = null;
    let bestCost = Infinity;
    const kmFrom = (from: Coordinates, stop: PlannerStopInput) =>
      stop.coordinates ? haversineKm(from, stop.coordinates) : 0;
    const visit = (
      done: PlannerStopInput[],
      rest: readonly PlannerStopInput[],
      from: Coordinates | null,
      time: number,
      cost: number,
    ) => {
      if (cost >= bestCost - 1e-9) return;
      if (rest.length === 0) {
        const lastLeg =
          from && next?.coordinates ? haversineKm(from, next.coordinates) : 0;
        if (cost + lastLeg >= bestCost - 1e-9 || simulate(done, next) === null) return;
        best = done;
        bestCost = cost + lastLeg;
        return;
      }
      // Vizinhos primeiro: um bom caminho achado cedo dispensa testar quase todo o resto
      const nearestFirst = from
        ? [...rest].sort((a, b) => kmFrom(from, a) - kmFrom(from, b))
        : rest;
      // O que falta visitar ainda custa pelo menos a distância até o mais afastado
      if (from && cost + kmFrom(from, nearestFirst.at(-1)!) >= bestCost - 1e-9) return;
      for (const stop of nearestFirst) {
        const isFirstOfDay = ordered.length === 0 && done.length === 0;
        const arrival =
          time +
          estimateSegmentTravel(from, stop.coordinates).minutes +
          (isFirstOfDay ? 0 : cfg.bufferMinutes);
        const start = Math.max(arrival, earliestStart(stop));
        const lateLunch = stop.category === 'restaurant' && start > LATEST_LUNCH_START_MINUTES;
        visit(
          [...done, stop],
          rest.filter((s) => s !== stop),
          stop.coordinates ?? from,
          start + getEffectiveDurationMinutes(stop),
          cost +
            (from && stop.coordinates ? haversineKm(from, stop.coordinates) : 0) +
            (start - arrival) * IDLE_COST_KM_PER_MINUTE +
            (lateLunch ? LATE_LUNCH_COST_KM : 0),
        );
      }
    };
    visit([], segment, position, cursor, 0);
    return best;
  };

  const fillGap = (next: PlannerStopInput | null) => {
    let segment: PlannerStopInput[] = [];
    for (;;) {
      const from = [...segment].reverse().find((s) => s.coordinates)?.coordinates ?? position;
      const candidates = pending
        .filter((s) => !segment.includes(s) && simulate([...segment, s], next) !== null)
        .map((s) => ({
          stop: s,
          km: from && s.coordinates ? haversineKm(from, s.coordinates) : Infinity,
          waits: (simulate(segment, null) ?? cursor) < earliestStart(s) - MAX_IDLE_MINUTES,
          // Na hora do almoço, o restaurante do dia passa na frente do vizinho mais próximo
          lunch: s.category === 'restaurant' && lunchOnTime([...segment, s]),
        }));
      if (candidates.length === 0) break;
      // Empate (ou parada sem coordenada) preserva a ordem original
      const best = candidates.reduce((acc, c) =>
        c.waits !== acc.waits
          ? acc.waits
            ? c
            : acc
          : c.lunch !== acc.lunch
            ? c.lunch
              ? c
              : acc
            : c.km < acc.km
              ? c
              : acc,
      );
      segment.push(best.stop);
    }

    // Refina a ordem do trecho com 2-opt, desde que continue cabendo no intervalo
    const byId = new Map(segment.map((s) => [s.id, s]));
    const refined = optimizeSegment(segment, position, next?.coordinates ?? null).map(
      (s) => byId.get(s.id)!,
    );
    if (simulate(refined, next) !== null && (lunchOnTime(refined) || !lunchOnTime(segment))) {
      segment = refined;
    }
    if (exact && segment.length <= MAX_EXACT_STOPS) {
      segment = shortestOrder(segment, next) ?? segment;
    }

    cursor = simulate(segment, next) ?? cursor;
    pending = pending.filter((s) => !segment.includes(s));
    ordered.push(...segment);
    position = [...segment].reverse().find((s) => s.coordinates)?.coordinates ?? position;
  };

  for (const stop of fixed) {
    fillGap(stop);
    ordered.push(stop);
    // Compromisso de madrugada (voo às 6h) não antecipa o início das visitas do dia
    cursor = Math.max(cursor, startOf(stop)! + getEffectiveDurationMinutes(stop));
    position = stop.coordinates ?? position;
  }
  fillGap(null);

  return { ordered, unscheduled: pending };
}

/**
 * Calcula a programação (ordem + tempos de visita/deslocamento + horários sugeridos)
 * para um único dia.
 */
function buildSingleDaySchedule(
  date: string,
  dayStops: readonly PlannerStopInput[],
  lodging: Coordinates | null,
  pace: TripPace,
  capacityFactor: number,
  interests: readonly TravelerInterest[],
  /** Procura a melhor ordem entre todas; mais lento, só para o resultado final */
  exact = false,
): SingleDaySchedule {
  const cfg = PACE_CONFIGS[pace];
  const budgetMinutes = getDayBudgetMinutes(pace, capacityFactor);
  const { ordered, unscheduled } = arrangeStopsByClock(dayStops, lodging, pace, exact);

  let cursorMin = cfg.defaultStartMinutes;
  let previousEndMin = 0;
  let prevCoords: Coordinates | null = lodging;
  let totalDistanceKm = 0;

  const scheduled: PlannedStopSchedule[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const stop = ordered[i]!;
    const duration = getEffectiveDurationMinutes(stop);
    const travel = estimateSegmentTravel(prevCoords, stop.coordinates);

    // Somar distância apenas entre atrações (e do hotel até a primeira parada se existir)
    if (i > 0 || lodging) {
      totalDistanceKm += travel.km;
    }

    const buffer = i > 0 ? cfg.bufferMinutes : 0;

    const fixedStart = parseHmToMinutes(stop.startTime);
    const arrivalMin = Math.max(cursorMin + travel.minutes + buffer, earliestStart(stop));
    const startMin = fixedStart !== null ? fixedStart : arrivalMin;
    const prevStop = ordered[i - 1];
    const conflictsWithPrevious =
      fixedStart !== null &&
      prevStop !== undefined &&
      parseHmToMinutes(prevStop.startTime) !== null &&
      fixedStart < previousEndMin;
    previousEndMin = startMin + duration;
    const endMin = startMin + duration;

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
      conflictsWithPrevious,
    });
  }

  const {
    visitMinutes: totalVisitMinutes,
    travelMinutes: totalTravelMinutes,
    bufferMinutes: totalBufferMinutes,
    activeMinutes: totalActiveMinutes,
  } = estimateDayLoad(ordered, lodging, pace);
  const ratio = budgetMinutes > 0 ? totalActiveMinutes / budgetMinutes : 1;
  const comfortLevel: DayComfortLevel =
    ratio <= 0.72 ? 'light' : ratio <= 1.12 ? 'balanced' : 'packed';

  return {
    day: {
      date,
      stops: scheduled,
      totalVisitMinutes,
      totalTravelMinutes,
      totalBufferMinutes,
      totalActiveMinutes,
      budgetMinutes,
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      comfortLevel,
    },
    unscheduledIds: unscheduled.map((s) => s.id),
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
    // Poucas paradas: vizinhas ficam juntas, e as afastadas ganham cada uma o seu dia
    const groups: PlannerStopInput[][] = [];
    for (const stop of withCoords) {
      const near = groups.find((g) =>
        g.some((s) => haversineKm(s.coordinates!, stop.coordinates!) <= DEFAULT_MAX_WALK_KM),
      );
      if (near) near.push(stop);
      else groups.push([stop]);
    }
    while (groups.length < k) groups.push([]);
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

/** Maior distância (linha reta) entre uma sugestão e a parada mais próxima do mesmo dia */
export const DEFAULT_MAX_WALK_KM = 1.4;
/** Pontos perdidos por km até a parada mais próxima, e por km além do miolo do bairro */
const FILL_PENALTY_PER_HOP_KM = 14;
const FILL_PENALTY_PER_CENTER_KM = 8;
const FILL_FREE_CENTER_KM = 0.8;
/** Pontos perdidos por parada do mesmo tema já no dia */
const FILL_REPEATED_THEME_PENALTY = 10;
/** Com duas visitas no dia, um restaurante no caminho ganha estes pontos: o dia precisa de almoço */
const FILL_LUNCH_BONUS = 40;
/** Almoço que alonga o dia mais que isto não está no caminho */
const MAX_LUNCH_DETOUR_KM = 0.8;
/** Abaixo disso é melhor deixar o tempo livre do que sugerir algo fraco */
const FILL_MIN_VALUE = 25;
/** Quantos lugares são testados como centro do dia */
const FILL_SEEDS = 30;
/** Pontos perdidos por km entre a base (hospedagem ou centro) e o bairro do dia */
const ZONE_PENALTY_PER_BASE_KM = 2;
/** Entre bairros parecidos, ganha o que tem onde almoçar */
const ZONE_LUNCH_BONUS = 3;
/** Dia com menos que isto ocupado ainda aceita um segundo bairro, com um só deslocamento */
const SECOND_ZONE_BELOW = 0.5;

function isEatery(category: PlaceCategory | null | undefined): boolean {
  return category === 'restaurant' || category === 'cafe';
}

/** Tempo aproximado do dia pelo vizinho mais próximo: barato o bastante para comparar bairros. */
function quickMinutes(
  stops: readonly PlannerStopInput[],
  start: Coordinates | null,
  bufferMinutes: number,
): number {
  let total = Math.max(0, stops.length - 1) * bufferMinutes;
  let from = start;
  const pending = [...stops];
  while (pending.length > 0) {
    let bestIdx = 0;
    let bestKm = Infinity;
    pending.forEach((stop, idx) => {
      const km = from && stop.coordinates ? haversineKm(from, stop.coordinates) : 0;
      if (km < bestKm) {
        bestKm = km;
        bestIdx = idx;
      }
    });
    const [next] = pending.splice(bestIdx, 1);
    total += getEffectiveDurationMinutes(next!);
    total += estimateSegmentTravel(from, next!.coordinates).minutes;
    from = next!.coordinates ?? from;
  }
  return total;
}

/**
 * Preenche os dias com lugares do mesmo bairro. Num dia vazio, testa vários centros possíveis e
 * fica com o bairro que rende o melhor dia; num dia já começado, só acrescenta o que está a uma
 * caminhada do que existe. Tempo livre é preferível a atravessar a cidade. Nunca mexe no que já
 * estava planejado nem passa do ritmo escolhido. Altera `dayBuckets` e devolve os IDs usados.
 */
function fillFreeTime(params: {
  days: readonly PlannerDaySlot[];
  dayBuckets: Map<string, PlannerStopInput[]>;
  dayBudgetMap: ReadonlyMap<string, number>;
  candidates: readonly PlannerFillCandidate[];
  estimateMinutes: (date: string, list: readonly PlannerStopInput[]) => number;
  /** Quilômetros do dia já na melhor ordem */
  routeKm: (date: string, list: readonly PlannerStopInput[]) => number;
  maxWalkKm: number;
  bufferMinutes: number;
}): string[] {
  const {
    days,
    dayBuckets,
    dayBudgetMap,
    candidates,
    estimateMinutes,
    routeKm,
    maxWalkKm,
    bufferMinutes,
  } = params;
  const used = new Set<string>();
  const filled: string[] = [];
  const themeOf = new Map(candidates.map((c) => [c.id, c.theme ?? null]));

  /** Acrescenta a `zone` o melhor lugar próximo, até não caber mais nada. */
  const growZone = (
    zone: readonly PlannerStopInput[],
    others: readonly PlannerStopInput[],
    pool: readonly PlannerFillCandidate[],
    fits: (list: readonly PlannerStopInput[]) => boolean,
  ): { picks: PlannerFillCandidate[]; worth: number } => {
    let current = [...zone];
    const picks: PlannerFillCandidate[] = [];
    let worth = 0;
    let open = pool;
    for (;;) {
      const center = groupCentroid(current);
      if (!center) return { picks, worth };
      const ranked = open
        .flatMap((candidate) => {
          if (
            isEatery(candidate.category) &&
            [...others, ...current].some((s) => s.category === candidate.category)
          ) {
            return [];
          }
          const hopKm = Math.min(
            ...current.flatMap((s) =>
              s.coordinates ? [haversineKm(s.coordinates, candidate.coordinates!)] : [],
            ),
          );
          if (hopKm > maxWalkKm) return [];
          const repeated = candidate.theme
            ? current.filter((s) => themeOf.get(s.id) === candidate.theme).length
            : 0;
          const value =
            candidate.value -
            hopKm * FILL_PENALTY_PER_HOP_KM -
            Math.max(0, haversineKm(center, candidate.coordinates!) - FILL_FREE_CENTER_KM) *
              FILL_PENALTY_PER_CENTER_KM -
            repeated * FILL_REPEATED_THEME_PENALTY;
          if (value < FILL_MIN_VALUE) return [];
          const isLunch = candidate.category === 'restaurant' && current.length >= 2;
          // O bônus só decide a ordem: um bairro não é melhor por ter mais restaurantes
          return [{ candidate, value, rank: value + (isLunch ? FILL_LUNCH_BONUS : 0) }];
        })
        .sort((a, b) => b.rank - a.rank || a.candidate.id.localeCompare(b.candidate.id));
      const pick = ranked.find(({ candidate }) => fits([...others, ...current, candidate]));
      if (!pick) return { picks, worth };
      picks.push(pick.candidate);
      worth += pick.value * getEffectiveDurationMinutes(pick.candidate);
      current = [...current, pick.candidate];
      open = open.filter((c) => c !== pick.candidate);
    }
  };

  /** `growZone`, trocando o restaurante que obriga a ir e voltar por outro no caminho (ou nenhum). */
  const growOnTheWay = (
    date: string,
    zone: readonly PlannerStopInput[],
    others: readonly PlannerStopInput[],
    pool: readonly PlannerFillCandidate[],
    fits: (list: readonly PlannerStopInput[]) => boolean,
  ): PlannerFillCandidate[] => {
    let open = pool;
    for (;;) {
      const { picks } = growZone(zone, others, open, fits);
      const lunch = picks.find((p) => p.category === 'restaurant');
      if (!lunch) return picks;
      const all = [...others, ...zone, ...picks];
      const detour =
        routeKm(date, all) -
        routeKm(
          date,
          all.filter((s) => s !== lunch),
        );
      if (detour <= MAX_LUNCH_DETOUR_KM) return picks;
      open = open.filter((c) => c !== lunch);
    }
  };

  // Dias já começados escolhem primeiro: eles dependem do que há em volta das paradas deles
  const hasPlace = (day: PlannerDaySlot) =>
    (dayBuckets.get(day.date) ?? []).some((s) => s.coordinates);
  const orderedDays = [...days.filter(hasPlace), ...days.filter((day) => !hasPlace(day))];

  for (const day of orderedDays) {
    const budget = dayBudgetMap.get(day.date) ?? 0;
    const bucket = () => dayBuckets.get(day.date) ?? [];
    const available = () =>
      candidates.filter(
        (c) =>
          !used.has(c.id) &&
          c.coordinates !== null &&
          // Programa noturno é escolha da pessoa: sozinho, deixaria um buraco no fim da tarde
          !isEveningOnly(c) &&
          checkOpeningForDate(c.openingPattern, day.date).status !== 'closed',
      );
    const commit = (picks: readonly PlannerFillCandidate[]) => {
      for (const pick of picks) {
        used.add(pick.id);
        filled.push(pick.id);
      }
      dayBuckets.set(day.date, [...bucket(), ...picks]);
    };
    const fitsExactly = (list: readonly PlannerStopInput[]) =>
      estimateMinutes(day.date, list) <= budget;

    if (hasPlace(day)) {
      commit(growOnTheWay(day.date, bucket(), [], available(), fitsExactly));
    }

    const startMinutes = estimateMinutes(day.date, bucket());
    if (startMinutes > budget * SECOND_ZONE_BELOW) continue;

    // Dia vazio (ou quase): qual bairro rende o melhor dia?
    const existing = bucket();
    const base = groupCentroid(existing) ?? day.lodgingCoordinates ?? null;
    const pool = available();
    const fitsRoughly = (list: readonly PlannerStopInput[]) =>
      quickMinutes(list, day.lodgingCoordinates ?? null, bufferMinutes) <= budget;
    const seeds = pool
      .filter((c) => !isEatery(c.category) && fitsRoughly([...existing, c]))
      .map((seed) => ({
        seed,
        // Sem hospedagem conhecida, a distância ao centro da cidade serve de base
        baseKm: base ? haversineKm(base, seed.coordinates!) : (seed.distanceFromCityKm ?? 0),
      }))
      .sort(
        (a, b) =>
          b.seed.value -
            b.baseKm * ZONE_PENALTY_PER_BASE_KM -
            (a.seed.value - a.baseKm * ZONE_PENALTY_PER_BASE_KM) ||
          a.seed.id.localeCompare(b.seed.id),
      )
      .slice(0, FILL_SEEDS);

    let best: { seed: PlannerFillCandidate; score: number } | null = null;
    for (const { seed, baseKm } of seeds) {
      const near = pool.filter(
        (c) => c !== seed && haversineKm(seed.coordinates!, c.coordinates!) <= maxWalkKm * 2.5,
      );
      const { worth, picks } = growZone([seed], existing, near, fitsRoughly);
      const total = worth + seed.value * getEffectiveDurationMinutes(seed);
      const hasLunch = [...existing, ...picks].some((s) => s.category === 'restaurant');
      const score =
        total / Math.max(1, budget) -
        baseKm * ZONE_PENALTY_PER_BASE_KM +
        (hasLunch ? ZONE_LUNCH_BONUS : 0);
      if (!best || score > best.score) best = { seed, score };
    }
    if (!best || !fitsExactly([...existing, best.seed])) continue;
    const { seed } = best;
    const others = pool.filter((c) => c !== seed);
    commit([seed, ...growOnTheWay(day.date, [seed], existing, others, fitsExactly)]);
  }
  return filled;
}

/** Mesmo ponto no mapa = mesmo lugar, ainda que com outro nome */
const SAME_SPOT_KM = 0.03;
/** Com nomes parecidos, a posição digitada à mão pode variar isto */
const SAME_NAME_KM = 0.15;

function nameWords(name: string): Set<string> {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return new Set(plain.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3));
}

/** Um lugar cadastrado à mão e um do guia são o mesmo? ("Mercado Central" e "Grande Mercado Central") */
export function isSamePlace(
  a: Coordinates & { name: string },
  b: Coordinates & { name: string },
): boolean {
  const km = haversineKm(a, b);
  if (km < SAME_SPOT_KM) return true;
  if (km > SAME_NAME_KM) return false;
  const wordsB = nameWords(b.name);
  const wordsA = nameWords(a.name);
  const shared = [...wordsA].filter((word) => wordsB.has(word)).length;
  return shared >= 2 || (shared > 0 && shared === Math.min(wordsA.size, wordsB.size));
}

/**
 * Quanto um lugar do guia vale para entrar sozinho no plano: a nota para a pessoa, com peso extra
 * para o que é imperdível na cidade. Sem isso, um lugar menor "combinando" empatava com o essencial.
 */
export function planValueForSuggestion(
  suggestion: Pick<RankedPlaceSuggestion, 'place' | 'interestScore'>,
): number {
  const iconic = suggestion.place.scores?.iconicMustSee;
  return suggestion.interestScore + (iconic === undefined ? 0 : (iconic - 5) * 3);
}

/**
 * Autoplanejador determinístico (0 tokens, 100% offline) para um dia ou múltiplos dias de uma cidade:
 * 1. Mantém fixas as paradas que têm `startTime` nos seus dias originais.
 * 2. Agrupa geograficamente as paradas flexíveis para juntar atrações próximas no mesmo dia.
 * 3. Prioriza atrações que batem com os `interests` do viajante quando o tempo é limitado.
 * 4. Respeita o orçamento de horas por dia (`pace`: tranquilo / equilibrado / intenso)
 *    somando duração de visita + deslocamentos estimados + folga entre paradas.
 * 5. Encaixa as paradas livres nos intervalos entre os compromissos com horário marcado, sempre
 *    em ordem de relógio e saindo da hospedagem da noite; o que não cabe vai para `overflowIds`.
 * 6. Completa o tempo que sobrar com `fillCandidates` do mesmo bairro, até o ritmo escolhido.
 */
export function autoPlanItinerary(params: {
  days: readonly PlannerDaySlot[];
  stops: readonly PlannerStopInput[];
  pace: TripPace;
  interests: readonly TravelerInterest[];
  /** Lugares para completar os dias até o ritmo escolhido. Sem eles, só reorganiza. */
  fillCandidates?: readonly PlannerFillCandidate[];
  /** Até onde uma sugestão pode ficar da parada mais próxima do dia, em km */
  maxWalkKm?: number;
}): AutoPlanResult {
  const { days, stops, pace, interests, fillCandidates = [], maxWalkKm } = params;
  if (days.length === 0) {
    return {
      days: [],
      overflowIds: stops.map((s) => s.id),
      filledIds: [],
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

  // Separar paradas fixas (com startTime em algum dos dias) das flexíveis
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

  const routeKm = (date: string, list: readonly PlannerStopInput[]): number => {
    const slot = days.find((d) => d.date === date);
    return buildSingleDaySchedule(
      date,
      list,
      slot?.lodgingCoordinates ?? null,
      pace,
      slot?.capacityFactor ?? 1,
      interests,
      true,
    ).day.totalDistanceKm;
  };

  /** Minutos ativos do dia, ou `Infinity` se alguma parada não couber nos intervalos livres. */
  const estimateBucketMinutes = (date: string, list: readonly PlannerStopInput[]): number => {
    const slot = days.find((d) => d.date === date);
    const { day, unscheduledIds } = buildSingleDaySchedule(
      date,
      list,
      slot?.lodgingCoordinates ?? null,
      pace,
      slot?.capacityFactor ?? 1,
      interests,
    );
    return unscheduledIds.length > 0 ? Infinity : day.totalActiveMinutes;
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
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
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
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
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

  // Quinto: completar o tempo livre de cada dia até o ritmo escolhido
  const filledIds = fillFreeTime({
    days,
    dayBuckets,
    dayBudgetMap,
    // Se nem o que a pessoa já tinha coube, não há tempo livre para preencher
    candidates: overflowIds.length > 0 ? [] : fillCandidates,
    estimateMinutes: estimateBucketMinutes,
    routeKm,
    maxWalkKm: maxWalkKm ?? DEFAULT_MAX_WALK_KM,
    bufferMinutes: cfg.bufferMinutes,
  });

  // Sexto: montar resultado final ordenado por dia com horários e distâncias
  const schedules = days.map((d) =>
    buildSingleDaySchedule(
      d.date,
      dayBuckets.get(d.date) ?? [],
      d.lodgingCoordinates ?? null,
      pace,
      d.capacityFactor ?? 1,
      interests,
      true,
    ),
  );
  const plannedDays = schedules.map((s) => s.day);
  overflowIds.push(...schedules.flatMap((s) => s.unscheduledIds));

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
    filledIds,
    originalDistanceKm: Number(originalDistanceKm.toFixed(2)),
    plannedDistanceKm,
    savedKm: Number(Math.max(0, originalDistanceKm - plannedDistanceKm).toFixed(2)),
    changed,
  };
}
