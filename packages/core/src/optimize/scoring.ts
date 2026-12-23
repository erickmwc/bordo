import type { PlaceCategory } from '../schemas/entities.js';
import { evaluateInterestMatch, type TravelerInterest } from './planner.js';
import {
  classifyPlaceThemes,
  isHiddenGem,
  type HiddenGemInfo,
  type PlaceTheme,
  type ThemedPlace,
} from './themes.js';

export type ScoringInterest = TravelerInterest | 'adventure' | 'relax';

export type TravelerGroupType = 'solo' | 'couple' | 'familyKids' | 'seniors';
export type EffortPreference = 'easy' | 'moderate' | 'challenging';
export type DiscoveryStyle = 'iconic' | 'balanced' | 'hidden_gems';
export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export type SeasonStatus = 'best' | 'ok' | 'avoid' | 'unknown';
export type ScoreTier = 'perfect' | 'great' | 'good' | 'caution';

export interface PlaceDimensionScores {
  historyAndCulture: number;
  museums: number;
  panoramicsAndPhoto: number;
  natureAndOutdoors: number;
  architectureAndTowns: number;
  foodAndCoffee: number;
  adventureAndSports: number;
  relaxAndSlow: number;
  nightlifeAndVibe: number;
  iconicMustSee: number;
  hiddenGem: number;
}

export interface PlaceSeasonality {
  bestMonths: number[];
  okMonths: number[];
  avoidMonths: number[];
  indoor: boolean;
  weatherSensitivity: 'low' | 'medium' | 'high';
  goodOnRainyDay: boolean;
  seasonalNotes: {
    spring: string;
    summer: string;
    autumn: string;
    winter: string;
  };
}

export interface PlaceTravelerFit {
  solo: number;
  couple: number;
  familyKids: number;
  seniors: number;
  budgetTier: 'free' | 'low' | 'medium' | 'high';
  /** Escala 1-10 (ou 1-5; valores são tratados de forma compatível) */
  physicalEffort: number;
  needsCar: boolean;
  publicTransportAccess: string;
  wheelchairFriendly: boolean;
}

/** Lugar que só funciona, ou só vale a visita, conforme a maré */
export interface PlaceTide {
  dependsOnTide: boolean;
  /** Altura máxima da maré baixa, em metros; `null` quando não há limite divulgado */
  maxHeightM: number | null;
  note: string;
  source?: string | null;
}

export interface PlaceLogistics {
  durationMinutes: number;
  tripBlock: 'quick' | 'half_day' | 'full_day' | 'evening';
  bestTimeOfDay: string[];
  crowdingLevel: 'low' | 'medium' | 'high';
  /** "0" = grátis; `null` = preço não confirmado */
  estimatedCost: string | null;
  currency: string;
  advanceBooking: 'none' | 'recommended' | 'required';
  openingPattern: string;
  /** `false`: visita combinada, evento ou programação. Só entra no roteiro se a pessoa escolher. */
  autoSuggest?: boolean;
  pairWellWithSlugs: string[];
}

export interface ScorablePlace {
  category: string;
  /** Define a estação do ano em cada hemisfério */
  lat?: number;
  /** Nome e resumo refinam os temas do lugar (ver `classifyPlaceThemes`) */
  name?: string;
  localName?: string | null;
  summary?: string | null;
  fameScore?: number;
  gem?: HiddenGemInfo | null;
  isUnesco?: boolean;
  isOutsideBaseCity?: boolean;
  distanceFromBaseKm?: number;
  scores?: PlaceDimensionScores | null;
  seasonality?: PlaceSeasonality | null;
  travelerFit?: PlaceTravelerFit | null;
  logistics?: PlaceLogistics | null;
}

export interface TravelerScoringProfile {
  interests: readonly ScoringInterest[];
  /** Temas que a pessoa quer ver; quando há algum, valem no lugar dos interesses amplos */
  likedThemes?: readonly PlaceTheme[];
  /** Mês da viagem (1 = jan ... 12 = dez) ou null para visão geral anual */
  month: number | null;
  groupType: TravelerGroupType;
  hasCar: boolean;
  maxEffort: EffortPreference;
  style: DiscoveryStyle;
  rainyDayMode?: boolean;
}

export interface PlaceScoreBreakdown {
  interests: number;
  seasonality: number;
  fit: number;
  style: number;
  penalties: number;
}

export interface PlaceScoreResult {
  total: number;
  tier: ScoreTier;
  breakdown: PlaceScoreBreakdown;
  seasonStatus: SeasonStatus;
  seasonNote: string | null;
  reasons: string[];
  warnings: string[];
}

export const DEFAULT_TRAVELER_PROFILE: TravelerScoringProfile = {
  interests: ['monuments', 'panoramics'],
  month: null,
  groupType: 'couple',
  hasCar: false,
  maxEffort: 'moderate',
  style: 'balanced',
  rainyDayMode: false,
};

const MONTH_SHORT_PT = [
  '',
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const NORTHERN_SEASONS: readonly SeasonKey[] = ['winter', 'spring', 'summer', 'autumn'];

/** Estação do mês no lugar: ao sul do equador (latitude negativa), dezembro é verão. */
export function monthToSeason(month: number, lat = 0): SeasonKey {
  const quarter = Math.floor((month % 12) / 3);
  return NORTHERN_SEASONS[(quarter + (lat < 0 ? 2 : 0)) % 4]!;
}

export function getMonthShortLabelPt(month: number): string {
  return MONTH_SHORT_PT[month] ?? '';
}

/**
 * Converte categorias ricas do catálogo v2 (`experience`, `village`, `scenic_drive`)
 * para `PlaceCategory` aceito na tabela `places` do Dexie/PocketBase.
 */
export function normalizeToPlaceCategory(category: string): PlaceCategory {
  switch (category) {
    case 'attraction':
    case 'museum':
    case 'monument':
    case 'park':
    case 'viewpoint':
    case 'church':
    case 'memorial':
    case 'restaurant':
    case 'cafe':
    case 'lodging':
    case 'transport':
    case 'shopping':
    case 'other':
      return category;
    case 'scenic_drive':
      return 'viewpoint';
    case 'village':
    case 'experience':
    default:
      return 'attraction';
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeSingleInterestScore(
  interest: ScoringInterest,
  scores: PlaceDimensionScores,
): number {
  switch (interest) {
    case 'museums':
      return scores.museums * 0.7 + scores.historyAndCulture * 0.3;
    case 'panoramics':
      return scores.panoramicsAndPhoto * 0.72 + scores.architectureAndTowns * 0.18 + scores.natureAndOutdoors * 0.1;
    case 'monuments':
      return scores.historyAndCulture * 0.5 + scores.architectureAndTowns * 0.5;
    case 'food':
      return scores.foodAndCoffee * 0.82 + scores.nightlifeAndVibe * 0.18;
    case 'nature_daytrips':
      return (
        scores.natureAndOutdoors * 0.62 +
        scores.panoramicsAndPhoto * 0.22 +
        scores.adventureAndSports * 0.16
      );
    case 'adventure':
      return scores.adventureAndSports * 0.68 + scores.natureAndOutdoors * 0.32;
    case 'relax':
      return scores.relaxAndSlow * 0.75 + scores.foodAndCoffee * 0.25;
  }
}

const THEME_DIMENSION: Record<PlaceTheme, keyof PlaceDimensionScores> = {
  art: 'museums',
  history: 'historyAndCulture',
  castles: 'historyAndCulture',
  religious: 'historyAndCulture',
  war_memory: 'historyAndCulture',
  old_towns: 'architectureAndTowns',
  architecture: 'architectureAndTowns',
  viewpoints: 'panoramicsAndPhoto',
  gardens_nature: 'natureAndOutdoors',
  water: 'natureAndOutdoors',
  caves: 'natureAndOutdoors',
  hiking: 'natureAndOutdoors',
  adventure: 'adventureAndSports',
  winter_sports: 'adventureAndSports',
  restaurants: 'foodAndCoffee',
  cafes: 'foodAndCoffee',
  wine_beer: 'foodAndCoffee',
  markets: 'foodAndCoffee',
  thermal: 'relaxAndSlow',
  shows: 'nightlifeAndVibe',
  nightlife: 'nightlifeAndVibe',
  family_fun: 'relaxAndSlow',
};

/** 0-50 pts: ter um tema desejado já vale bastante; a nota do guia naquele tema desempata. */
function computeThemePoints(
  place: ThemedPlace,
  scores: PlaceDimensionScores,
  liked: readonly PlaceTheme[],
): number {
  const matched = classifyPlaceThemes(place).filter((theme) => liked.includes(theme));
  if (matched.length === 0) {
    return Math.round(Math.max(...liked.map((theme) => scores[THEME_DIMENSION[theme]])) * 2);
  }
  const best = Math.max(...matched.map((theme) => scores[THEME_DIMENSION[theme]]));
  return Math.round(clamp(28 + best * 2 + (matched.length - 1) * 2, 0, 50));
}

function computeInterestPoints(
  place: ScorablePlace,
  profile: TravelerScoringProfile,
  reasons: string[],
): number {
  const interests = profile.interests;
  if (place.scores && profile.likedThemes && profile.likedThemes.length > 0) {
    return computeThemePoints(place, place.scores, profile.likedThemes);
  }
  if (place.scores) {
    const s = place.scores;
    if (interests.length === 0) {
      // Sem filtro específico: média dos 3 pontos mais fortes + destaque geral
      const coreDims = [
        s.iconicMustSee,
        s.historyAndCulture,
        s.panoramicsAndPhoto,
        s.natureAndOutdoors,
        s.architectureAndTowns,
        s.foodAndCoffee,
        s.museums,
      ].sort((a, b) => b - a);
      const avgTop = ((coreDims[0] ?? 5) + (coreDims[1] ?? 5) + (coreDims[2] ?? 5)) / 3;
      return Math.round((avgTop / 10) * 50);
    }

    const perInterest = interests.map((interest) => ({
      interest,
      val: computeSingleInterestScore(interest, s),
    }));
    perInterest.sort((a, b) => b.val - a.val);

    // Dá peso maior ao melhor interesse atendido (para não punir um museu 10/10
    // só porque o viajante também marcou "panorâmicas")
    const topVal = perInterest[0]?.val ?? 0;
    const avgVal = perInterest.reduce((acc, item) => acc + item.val, 0) / perInterest.length;
    const blended = topVal * 0.65 + avgVal * 0.35;

    if (topVal >= 7.5) {
      const topId = perInterest[0]?.interest;
      if (topId === 'museums') reasons.push('Forte em museus e história');
      else if (topId === 'panoramics') reasons.push('Visual panorâmico');
      else if (topId === 'monuments') reasons.push('Arquitetura e patrimônio');
      else if (topId === 'food') reasons.push('Gastronomia local');
      else if (topId === 'nature_daytrips') reasons.push('Natureza e bate-volta');
      else if (topId === 'adventure') reasons.push('Aventura ao ar livre');
      else if (topId === 'relax') reasons.push('Ritmo tranquilo');
    }

    return Math.round((clamp(blended, 0, 10) / 10) * 50);
  }

  // Fallback determinístico para países v1 (sem matriz de 11 dimensões)
  const plannerInterests = interests.filter(
    (i): i is TravelerInterest =>
      i === 'museums' ||
      i === 'panoramics' ||
      i === 'monuments' ||
      i === 'food' ||
      i === 'nature_daytrips',
  );
  const match = evaluateInterestMatch(
    {
      category: normalizeToPlaceCategory(place.category),
      distanceFromCityKm: place.distanceFromBaseKm ?? 0,
    },
    plannerInterests,
  );
  const fameBase = clamp((place.fameScore ?? 40) / 100, 0, 1) * 18;
  const matchPts = clamp((match.score / 50) * 32, 0, 32);
  if (match.matched.length > 0) {
    reasons.push('Combina com seus interesses');
  }
  return Math.round(clamp(fameBase + matchPts, 8, 50));
}

/**
 * Calcula uma pontuação personalizada determinística de 0 a 100 (zero IA / zero tokens)
 * combinando interesses, sazonalidade do mês, perfil do viajante e estilo de descoberta.
 */
export function scorePlaceForTraveler(
  place: ScorablePlace,
  profile: TravelerScoringProfile,
): PlaceScoreResult {
  const reasons: string[] = [];
  const warnings: string[] = [];

  // 1. Interesses (0-50 pts)
  const interestPts = computeInterestPoints(place, profile, reasons);

  // 2. Sazonalidade do mês (0-25 pts) + modo dia de chuva
  let seasonPts = 18;
  let seasonStatus: SeasonStatus = 'unknown';
  let seasonNote: string | null = null;
  let penalties = 0;

  if (place.seasonality) {
    const sea = place.seasonality;
    if (profile.month !== null && profile.month >= 1 && profile.month <= 12) {
      const m = profile.month;
      const monthLabel = getMonthShortLabelPt(m);
      const seasonKey = monthToSeason(m, place.lat);
      seasonNote = sea.seasonalNotes?.[seasonKey] ?? null;

      if (sea.bestMonths.includes(m)) {
        seasonPts = 25;
        seasonStatus = 'best';
        reasons.push(`Ótima época em ${monthLabel}`);
      } else if (sea.avoidMonths.includes(m)) {
        seasonPts = 0;
        seasonStatus = 'avoid';
        penalties += 22;
        warnings.push(`Evitar em ${monthLabel}`);
      } else {
        seasonPts = 16;
        seasonStatus = 'ok';
      }
    } else {
      // Sem mês específico: pontua versatilidade ao longo do ano
      const goodMonthsCount = sea.bestMonths.length + sea.okMonths.length * 0.5;
      seasonPts = Math.round(clamp((goodMonthsCount / 12) * 25, 10, 25));
    }

    if (profile.rainyDayMode) {
      if (sea.goodOnRainyDay || sea.indoor) {
        seasonPts = clamp(seasonPts + 5, 0, 25);
        reasons.push('Bom em dia de chuva');
      } else if (sea.weatherSensitivity === 'high') {
        penalties += 18;
        warnings.push('Sensível à chuva');
      } else if (sea.weatherSensitivity === 'medium') {
        penalties += 8;
      }
    }
  }

  // 3. Adequação ao perfil e logística (0-15 pts + penalidades práticas)
  let fitPts = 11;
  if (place.travelerFit) {
    const tf = place.travelerFit;
    const groupScore = clamp(tf[profile.groupType] ?? 7, 0, 10);
    const groupPts = (groupScore / 10) * 10;

    // Esforço físico (trata escala 1-10 naturalmente; <=3 leve, <=6 moderado, >=7 alto)
    const effort = clamp(tf.physicalEffort ?? 2, 1, 10);
    let effortPts = 5;
    if (profile.maxEffort === 'easy') {
      if (effort <= 3) effortPts = 5;
      else if (effort <= 5) effortPts = 2;
      else {
        effortPts = 0;
        penalties += 12;
        warnings.push('Esforço físico alto');
      }
    } else if (profile.maxEffort === 'moderate') {
      if (effort <= 6) effortPts = 5;
      else if (effort <= 8) effortPts = 3;
      else {
        effortPts = 1;
        penalties += 6;
        warnings.push('Trilha/esforço intenso');
      }
    } else {
      effortPts = 5;
    }

    if (!profile.hasCar && tf.needsCar) {
      if (tf.publicTransportAccess === 'none') {
        penalties += 16;
        warnings.push('Precisa de carro');
      } else {
        penalties += 9;
        warnings.push('Melhor com carro');
      }
    } else if (profile.hasCar && place.isOutsideBaseCity) {
      effortPts = Math.min(5, effortPts + 1);
    }

    fitPts = Math.round(clamp(groupPts + effortPts, 0, 15));
  }

  // 4. Estilo: Clássico vs Equilibrado vs Tesouro Escondido (0-10 pts)
  let stylePts = 6;
  if (place.scores) {
    const iconic = clamp(place.scores.iconicMustSee, 0, 10);
    const isGem = isHiddenGem(place);
    if (profile.style === 'iconic') {
      stylePts = Math.round(clamp(iconic + (place.isUnesco ? 1.5 : 0), 0, 10));
    } else if (profile.style === 'hidden_gems') {
      stylePts = Math.round(isGem ? 10 : 3);
      if (isGem) reasons.push('Joia escondida');
    } else {
      stylePts = Math.round(clamp(iconic * 0.65 + (isGem ? 4 : 1.5) + (place.isUnesco ? 1 : 0), 0, 10));
    }
  } else if (place.isUnesco) {
    stylePts = 9;
  }

  if (place.isUnesco) {
    reasons.push('Patrimônio UNESCO');
  }

  let total = Math.round(clamp(interestPts + seasonPts + fitPts + stylePts - penalties, 0, 100));

  // Se o mês é expressamente para evitar (ex.: vila isolada pela neve no inverno),
  // garante teto de 42/100 para nunca subir acima de atrações realmente boas na época.
  if (seasonStatus === 'avoid') {
    total = Math.min(total, 42);
  }

  const tier: ScoreTier =
    seasonStatus === 'avoid' || total < 45
      ? 'caution'
      : total >= 80
        ? 'perfect'
        : total >= 65
          ? 'great'
          : 'good';

  return {
    total,
    tier,
    breakdown: {
      interests: interestPts,
      seasonality: seasonPts,
      fit: fitPts,
      style: stylePts,
      penalties,
    },
    seasonStatus,
    seasonNote,
    reasons: reasons.slice(0, 3),
    warnings: warnings.slice(0, 3),
  };
}
