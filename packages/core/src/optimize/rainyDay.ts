import { estimateTravelBetween, haversineKm, type Coordinates } from '../geo/index.js';
import type { ItineraryItemStatus, ItineraryItemType, PlaceCategory } from '../schemas/entities.js';
import { checkOpeningForDate, type OpeningCheckResult } from './openingHours.js';
import {
  DEFAULT_TRAVELER_PROFILE,
  scorePlaceForTraveler,
  type TravelerScoringProfile,
} from './scoring.js';
import type { CatalogPlaceCandidate } from './planner.js';

export type RainWindow = 'now' | 'afternoon' | 'full_day';
export type RainExposure = 'indoor_safe' | 'outdoor_exposed' | 'unknown';

export interface RainyStopInput {
  id: string;
  title: string;
  date: string;
  type: ItineraryItemType;
  status: ItineraryItemStatus;
  startTime: string | null;
  durationMinutes: number;
  category: PlaceCategory | null;
  coordinates: Coordinates | null;
  openingHours: string | null;
  indoor: boolean | null;
  goodOnRainyDay: boolean | null;
  weatherSensitivity: 'low' | 'medium' | 'high' | null;
  /** Ingresso pago (cost > 0) ou vinculado a reserva também é protegido */
  hasPaidTicket?: boolean;
  isReservationLinked?: boolean;
}

export interface RainyDaySlot {
  date: string;
  /** Orçamento máximo confortável do dia em minutos (padrão 450 = 7h30) */
  budgetMinutes?: number;
}

export interface RainyProtectedStop {
  stop: RainyStopInput;
  exposure: RainExposure;
  lockReason: 'done' | 'fixed_time' | 'paid_ticket' | 'user_locked' | 'morning_window' | 'indoor_already';
  /** Verdadeiro quando a parada fica mantida (ex.: reserva/ingresso fixo), mas é ao ar livre */
  needsRaincoatWarning: boolean;
  openingCheck: OpeningCheckResult;
}

export interface RainyMoveProposal {
  proposalId: string;
  kind: 'swap_with_day' | 'move_to_day' | 'move_to_ideas';
  outdoorStop: RainyStopInput;
  targetDate: string | null;
  /** Quando kind === 'swap_with_day', qual parada coberta vem de outro dia para o dia chuvoso */
  incomingIndoorStop: RainyStopInput | null;
  /** Explicação humana clara em português */
  humanReason: string;
  openingWarning: string | null;
}

export interface RainyIndoorSuggestion {
  place: CatalogPlaceCandidate;
  score: number;
  distanceKm: number | null;
  walkMinutes: number | null;
  driveMinutes: number | null;
  openingCheck: OpeningCheckResult;
  /** Motivo legível (ex.: "Coberto · a 6 min a pé · aberto até 18h") */
  humanReason: string;
}

export interface RainyDayPlanResult {
  rainyDate: string;
  window: RainWindow;
  protectedStops: RainyProtectedStop[];
  moves: RainyMoveProposal[];
  indoorSuggestions: RainyIndoorSuggestion[];
  /** Quantas paradas expostas à chuva foram encontradas no recorte escolhido */
  exposedCount: number;
}

/**
 * Classificação estrita contra chuva:
 * - NUNCA assume que um campo `indoor` ausente significa coberto!
 */
export function classifyRainExposure(params: {
  indoor?: boolean | null;
  goodOnRainyDay?: boolean | null;
  weatherSensitivity?: 'low' | 'medium' | 'high' | null;
  category?: PlaceCategory | string | null;
}): RainExposure {
  if (params.goodOnRainyDay === true || params.indoor === true) {
    return 'indoor_safe';
  }
  if (
    params.indoor === false ||
    params.goodOnRainyDay === false ||
    params.weatherSensitivity === 'high'
  ) {
    return 'outdoor_exposed';
  }
  const cat = params.category ?? null;
  if (cat === 'viewpoint' || cat === 'park' || cat === 'scenic_drive' || cat === 'village') {
    return 'outdoor_exposed';
  }
  if (cat === 'museum' || cat === 'church' || cat === 'restaurant' || cat === 'cafe') {
    return 'indoor_safe';
  }
  return 'unknown';
}

function parseHm(hm: string | null): number | null {
  if (!hm) return null;
  const m = hm.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function computeCentroid(stops: readonly { coordinates: Coordinates | null }[]): Coordinates | null {
  let lat = 0;
  let lng = 0;
  let count = 0;
  for (const s of stops) {
    if (!s.coordinates) continue;
    lat += s.coordinates.lat;
    lng += s.coordinates.lng;
    count++;
  }
  if (count === 0) return null;
  return { lat: lat / count, lng: lng / count };
}

/**
 * Gera um Plano B determinístico (0 tokens / 100% offline) para um dia de chuva:
 * - Protege paradas concluídas, horários fixos, ingressos pagos e travas manuais do usuário;
 * - Alerta "🔒 Mantido · Leve capa" se uma parada protegida for ao ar livre;
 * - Respeita janelas ("now" / "afternoon" / "full_day");
 * - Valida dia da semana e horário nos dois lados antes de propor troca entre dias;
 * - Garante não estragar o outro dia (capacidade + proximidade geográfica), senão move para "Para depois";
 * - Sugere locais cobertos próximos com explicação humana clara.
 */
export function buildRainyDayPlan(params: {
  rainyDate: string;
  window: RainWindow;
  cityDays: readonly RainyDaySlot[];
  allCityStops: readonly RainyStopInput[];
  catalog: readonly CatalogPlaceCandidate[];
  userLockedIds?: readonly string[];
  anchorCoordinates?: Coordinates | null;
  scoringProfile?: Partial<TravelerScoringProfile>;
  maxSuggestions?: number;
}): RainyDayPlanResult {
  const {
    rainyDate,
    window,
    cityDays,
    allCityStops,
    catalog,
    userLockedIds = [],
    anchorCoordinates = null,
    scoringProfile,
    maxSuggestions = 5,
  } = params;

  const lockedSet = new Set(userLockedIds);
  const rainyDayStops = allCityStops.filter((s) => s.date === rainyDate);

  const protectedStops: RainyProtectedStop[] = [];
  const flexibleOutdoorStops: RainyStopInput[] = [];

  // Para janela "afternoon", preservar a manhã (startTime < 13:00 ou primeira parada flexível se houver >= 2)
  const flexibleIndices = rainyDayStops
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => s.status !== 'done' && !s.startTime);
  const morningCutoffIdx =
    window === 'afternoon' && flexibleIndices.length >= 2
      ? (flexibleIndices[0]?.idx ?? -1)
      : -1;

  rainyDayStops.forEach((stop, idx) => {
    const exposure = classifyRainExposure(stop);
    const openingCheck = checkOpeningForDate(stop.openingHours, rainyDate);

    if (stop.status === 'done') {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'done',
        needsRaincoatWarning: false,
        openingCheck,
      });
      return;
    }

    if (lockedSet.has(stop.id)) {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'user_locked',
        needsRaincoatWarning: exposure === 'outdoor_exposed',
        openingCheck,
      });
      return;
    }

    const startMin = parseHm(stop.startTime);
    if (window === 'afternoon' && ((startMin !== null && startMin < 13 * 60) || idx === morningCutoffIdx)) {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'morning_window',
        needsRaincoatWarning: false,
        openingCheck,
      });
      return;
    }

    if (stop.startTime !== null || stop.isReservationLinked) {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'fixed_time',
        needsRaincoatWarning: exposure === 'outdoor_exposed',
        openingCheck,
      });
      return;
    }

    if (stop.hasPaidTicket) {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'paid_ticket',
        needsRaincoatWarning: exposure === 'outdoor_exposed',
        openingCheck,
      });
      return;
    }

    if (exposure === 'indoor_safe') {
      protectedStops.push({
        stop,
        exposure,
        lockReason: 'indoor_already',
        needsRaincoatWarning: false,
        openingCheck,
      });
      return;
    }

    if (exposure === 'outdoor_exposed') {
      flexibleOutdoorStops.push(stop);
      return;
    }

    // exposure === 'unknown': não assumimos que é coberto, mas não forçamos troca brusca sem saber
    protectedStops.push({
      stop,
      exposure: 'unknown',
      lockReason: 'indoor_already',
      needsRaincoatWarning: false,
      openingCheck,
    });
  });

  // Preparar outros dias da mesma cidade para avaliar trocas seguras
  const otherDayStates = cityDays
    .filter((d) => d.date !== rainyDate)
    .map((d) => {
      const stops = allCityStops.filter((s) => s.date === d.date);
      const totalMinutes = stops.reduce((acc, s) => acc + (s.durationMinutes || 60), 0);
      return {
        date: d.date,
        budgetMinutes: d.budgetMinutes ?? 450,
        stops: [...stops],
        totalMinutes,
        centroid: computeCentroid(stops),
      };
    });

  const usedIncomingIds = new Set<string>();
  const moves: RainyMoveProposal[] = [];

  for (const outdoorStop of flexibleOutdoorStops) {
    const outDuration = outdoorStop.durationMinutes || 60;
    let bestSwap: {
      dayIdx: number;
      incoming: RainyStopInput | null;
      score: number;
      openingNote: string | null;
    } | null = null;

    for (let i = 0; i < otherDayStates.length; i++) {
      const target = otherDayStates[i]!;

      // Regra #5: não mandar o lugar ao ar livre para um dia em que ele esteja fechado!
      const outCheckOnTarget = checkOpeningForDate(outdoorStop.openingHours, target.date);
      if (outCheckOnTarget.status === 'closed') continue;

      // Regra #6: checar proximidade geográfica para não estragar o outro dia
      if (outdoorStop.coordinates && target.centroid) {
        const distToTarget = haversineKm(outdoorStop.coordinates, target.centroid);
        if (distToTarget > 12) continue;
      }

      // 1) Tentar troca 1-para-1 com uma parada COBERTA e flexível do outro dia
      for (const candidateIn of target.stops) {
        if (usedIncomingIds.has(candidateIn.id)) continue;
        if (
          candidateIn.status === 'done' ||
          candidateIn.startTime !== null ||
          candidateIn.hasPaidTicket ||
          candidateIn.isReservationLinked ||
          lockedSet.has(candidateIn.id)
        ) {
          continue;
        }
        if (classifyRainExposure(candidateIn) !== 'indoor_safe') continue;

        // Regra #5: validar se a parada coberta está ABERTA no dia chuvoso!
        const inCheckOnRainy = checkOpeningForDate(candidateIn.openingHours, rainyDate);
        if (inCheckOnRainy.status === 'closed') continue;

        const inDuration = candidateIn.durationMinutes || 60;
        const nextTargetMinutes = target.totalMinutes - inDuration + outDuration;
        if (nextTargetMinutes > target.budgetMinutes + 30) continue;

        const score =
          100 -
          Math.abs(nextTargetMinutes - target.budgetMinutes * 0.8) * 0.1 +
          (inCheckOnRainy.status === 'open' ? 15 : 0);

        if (!bestSwap || score > bestSwap.score) {
          bestSwap = {
            dayIdx: i,
            incoming: candidateIn,
            score,
            openingNote:
              inCheckOnRainy.status === 'unknown' ? 'Confirme o horário' : inCheckOnRainy.closingTimeLabel,
          };
        }
      }

      // 2) Se não achou troca 1-para-1, verificar se o outro dia tem folga real para receber o outdoorStop
      if (!bestSwap || !bestSwap.incoming) {
        const nextTargetMinutes = target.totalMinutes + outDuration;
        if (nextTargetMinutes <= target.budgetMinutes) {
          const score = 50 + (target.budgetMinutes - nextTargetMinutes) * 0.1;
          if (!bestSwap || score > bestSwap.score) {
            bestSwap = {
              dayIdx: i,
              incoming: null,
              score,
              openingNote:
                outCheckOnTarget.status === 'unknown' ? 'Confirme o horário' : null,
            };
          }
        }
      }
    }

    if (bestSwap) {
      const target = otherDayStates[bestSwap.dayIdx]!;
      if (bestSwap.incoming) {
        usedIncomingIds.add(bestSwap.incoming.id);
        target.totalMinutes =
          target.totalMinutes - (bestSwap.incoming.durationMinutes || 60) + outDuration;
        moves.push({
          proposalId: `swap:${outdoorStop.id}:${bestSwap.incoming.id}`,
          kind: 'swap_with_day',
          outdoorStop,
          targetDate: target.date,
          incomingIndoorStop: bestSwap.incoming,
          humanReason: bestSwap.openingNote
            ? `Troca com ${bestSwap.incoming.title} (${bestSwap.openingNote})`
            : `Troca com ${bestSwap.incoming.title} (coberto)`,
          openingWarning:
            bestSwap.openingNote === 'Confirme o horário' ? 'Confirme o horário' : null,
        });
      } else {
        target.totalMinutes += outDuration;
        moves.push({
          proposalId: `move:${outdoorStop.id}:${target.date}`,
          kind: 'move_to_day',
          outdoorStop,
          targetDate: target.date,
          incomingIndoorStop: null,
          humanReason: 'Outro dia da cidade tem folga e fica perto',
          openingWarning: bestSwap.openingNote,
        });
      }
    } else {
      // Nenhum outro dia viável -> guarda em "Para depois" (Banco de Ideias), nunca apaga!
      moves.push({
        proposalId: `ideas:${outdoorStop.id}`,
        kind: 'move_to_ideas',
        outdoorStop,
        targetDate: null,
        incomingIndoorStop: null,
        humanReason: 'Guardado em "Para depois" para não sobrecarregar outros dias',
        openingWarning: null,
      });
    }
  }

  // Calcular ponto de referência para sugerir locais cobertos próximos (GPS > paradas protegidas > paradas do dia)
  const referencePoint =
    anchorCoordinates ??
    computeCentroid(protectedStops.map((p) => p.stop)) ??
    computeCentroid(rainyDayStops) ??
    computeCentroid(allCityStops);

  const existingCoords = allCityStops
    .map((s) => s.coordinates)
    .filter((c): c is Coordinates => c !== null);

  const tripMonth = Number(rainyDate.slice(5, 7));
  const effectiveProfile: TravelerScoringProfile = {
    ...DEFAULT_TRAVELER_PROFILE,
    ...scoringProfile,
    month: tripMonth >= 1 && tripMonth <= 12 ? tripMonth : null,
    rainyDayMode: true,
  };

  const indoorSuggestions: RainyIndoorSuggestion[] = [];
  if (referencePoint) {
    for (const place of catalog) {
      // Regra #9: só sugerir se tiver CERTEZA que é coberto/bom na chuva
      const exposure = classifyRainExposure({
        indoor: place.seasonality?.indoor ?? null,
        goodOnRainyDay: place.seasonality?.goodOnRainyDay ?? null,
        weatherSensitivity: place.seasonality?.weatherSensitivity ?? null,
        category: place.category,
      });
      if (exposure !== 'indoor_safe') continue;

      // Não sugerir lugar já presente no roteiro
      if (existingCoords.some((c) => haversineKm(c, { lat: place.lat, lng: place.lng }) < 0.12)) {
        continue;
      }

      const distKm = haversineKm(referencePoint, { lat: place.lat, lng: place.lng });
      // Na chuva, priorizar o que está realmente perto (<= 8 km; em modo "now" <= 4 km)
      const maxKm = window === 'now' ? 4 : 8;
      if (distKm > maxKm) continue;

      // Regra #5: NUNCA sugerir museu/lugar fechado nesse dia da semana!
      const openingCheck = checkOpeningForDate(place.logistics?.openingPattern ?? null, rainyDate);
      if (openingCheck.status === 'closed') continue;

      const scoreRes = scorePlaceForTraveler(
        {
          category: place.category,
          fameScore: place.fameScore,
          isUnesco: place.isUnesco,
          scores: place.scores,
          seasonality: place.seasonality,
          travelerFit: place.travelerFit,
          logistics: place.logistics,
        },
        effectiveProfile,
      );

      const travel = estimateTravelBetween(referencePoint, { lat: place.lat, lng: place.lng });
      const parts: string[] = ['Coberto'];
      if (distKm <= 2.2) {
        parts.push(`a ${travel.walkingMinutes} min a pé`);
      } else {
        parts.push(`a ${travel.drivingMinutes} min de transporte`);
      }
      if (openingCheck.closingTimeLabel) {
        parts.push(openingCheck.closingTimeLabel);
      } else if (openingCheck.status === 'unknown') {
        parts.push('confirme o horário');
      }

      // Em modo "now", distância pesa mais forte na ordenação
      const rankBoost = window === 'now' ? Math.max(0, 20 - distKm * 6) : Math.max(0, 10 - distKm * 1.5);

      indoorSuggestions.push({
        place,
        score: Math.min(100, Math.round(scoreRes.total + rankBoost * 0.25)),
        distanceKm: Number(distKm.toFixed(1)),
        walkMinutes: travel.walkingMinutes,
        driveMinutes: travel.drivingMinutes,
        openingCheck,
        humanReason: parts.join(' · '),
      });
    }

    indoorSuggestions.sort((a, b) => {
      if (window === 'now') {
        return (a.distanceKm ?? 99) - (b.distanceKm ?? 99) || b.score - a.score;
      }
      return b.score - a.score || (a.distanceKm ?? 99) - (b.distanceKm ?? 99);
    });
  }

  return {
    rainyDate,
    window,
    protectedStops,
    moves,
    indoorSuggestions: indoorSuggestions.slice(0, maxSuggestions),
    exposedCount:
      flexibleOutdoorStops.length +
      protectedStops.filter((p) => p.needsRaincoatWarning).length,
  };
}
