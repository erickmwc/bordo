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
  /** Quanto o lugar vale a visita, no estilo escolhido (0-40) */
  importance: number;
  /** Quanto combina com o gosto; sem gosto marcado, segue a importância (0-30) */
  interests: number;
  /** 0-18 */
  seasonality: number;
  /** 0-12 */
  fit: number;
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
  interests: [],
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

/** 0-10: ter um tema desejado já vale bastante; a nota do guia naquele tema desempata. */
function computeThemePoints(
  place: ThemedPlace,
  scores: PlaceDimensionScores,
  liked: readonly PlaceTheme[],
): number {
  const matched = classifyPlaceThemes(place).filter((theme) => liked.includes(theme));
  if (matched.length === 0) {
    return Math.max(...liked.map((theme) => scores[THEME_DIMENSION[theme]])) * 0.4;
  }
  const best = Math.max(...matched.map((theme) => scores[THEME_DIMENSION[theme]]));
  return clamp(5 + best * 0.45 + (matched.length - 1) * 0.3, 0, 10);
}

/** O quanto o lugar é imperdível, de 0 a 10. Guia antigo, sem as notas, usa a fama. */
function iconicOf(place: ScorablePlace): number {
  return clamp(place.scores?.iconicMustSee ?? (place.fameScore ?? 40) / 10, 0, 10);
}

/** Importância de 0 a 10 no estilo escolhido: clássicos, joias escondidas ou os dois. */
function computeImportance(place: ScorablePlace, style: DiscoveryStyle): number {
  const iconic = iconicOf(place);
  const gem = isHiddenGem(place);
  if (style === 'hidden_gems') return gem ? 10 : iconic * 0.5;
  const unesco = place.isUnesco ? 0.5 : 0;
  // A joia é pouco famosa por definição: a curadoria é que diz que ela vale a visita
  const base = gem && style === 'balanced' ? Math.max(iconic, 7.5) : iconic;
  return clamp(base + unesco, 0, 10);
}

/** Gosto de 0 a 10, ou `null` quando a pessoa não marcou nada. */
function computeTaste(
  place: ScorablePlace,
  profile: TravelerScoringProfile,
  reasons: string[],
): number | null {
  const { interests, likedThemes } = profile;
  if (place.scores && likedThemes && likedThemes.length > 0) {
    return computeThemePoints(place, place.scores, likedThemes);
  }
  if (interests.length === 0) return null;
  if (place.scores) {
    const s = place.scores;
    const perInterest = interests
      .map((interest) => ({ interest, val: computeSingleInterestScore(interest, s) }))
      .sort((a, b) => b.val - a.val);

    // Dá peso maior ao melhor interesse atendido (para não punir um museu 10/10
    // só porque o viajante também marcou "panorâmicas")
    const top = perInterest[0]!;
    const avgVal = perInterest.reduce((acc, item) => acc + item.val, 0) / perInterest.length;
    if (top.val >= 7.5) reasons.push(INTEREST_REASON[top.interest]);
    return clamp(top.val * 0.65 + avgVal * 0.35, 0, 10);
  }

  // Guia antigo, sem as 11 notas: só a categoria diz se combina
  const match = evaluateInterestMatch(
    {
      category: normalizeToPlaceCategory(place.category),
      distanceFromCityKm: place.distanceFromBaseKm ?? 0,
    },
    interests.filter((i): i is TravelerInterest => i !== 'adventure' && i !== 'relax'),
  );
  if (match.matched.length > 0) reasons.push('Combina com seus interesses');
  return clamp(match.score / 5, 0, 10);
}

const INTEREST_REASON: Record<ScoringInterest, string> = {
  museums: 'Forte em museus e história',
  panoramics: 'Visual panorâmico',
  monuments: 'Arquitetura e patrimônio',
  food: 'Gastronomia local',
  nature_daytrips: 'Natureza e bate-volta',
  adventure: 'Aventura ao ar livre',
  relax: 'Ritmo tranquilo',
};

/**
 * Calcula uma pontuação personalizada determinística de 0 a 100 (zero IA / zero tokens)
 * O que mais pesa é o quanto o lugar vale a visita; depois vêm o gosto, a época e o perfil. Sem gosto
 * marcado, nada é presumido: a importância decide.
 */
export function scorePlaceForTraveler(
  place: ScorablePlace,
  profile: TravelerScoringProfile,
): PlaceScoreResult {
  const reasons: string[] = [];
  const warnings: string[] = [];

  // 1. Importância (0-40 pts) e gosto (0-30 pts). O famoso que não é o gosto da pessoa perde força.
  const importance = computeImportance(place, profile.style);
  const taste = computeTaste(place, profile, reasons);
  const importancePts = Math.round(
    importance * 4 * (taste === null ? 1 : 0.6 + 0.04 * taste),
  );
  const interestPts = Math.round((taste ?? importance) * 3);
  if (iconicOf(place) >= 9) reasons.push('Imperdível');
  if (profile.style === 'hidden_gems' && isHiddenGem(place)) reasons.push('Joia escondida');

  // 2. Sazonalidade do mês (0-18 pts) + modo dia de chuva. Sem mês, todos recebem o mesmo.
  let seasonPts = 13;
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
        seasonPts = 18;
        seasonStatus = 'best';
        reasons.push(`Ótima época em ${monthLabel}`);
      } else if (sea.avoidMonths.includes(m)) {
        seasonPts = 0;
        seasonStatus = 'avoid';
        penalties += 22;
        warnings.push(`Evitar em ${monthLabel}`);
      } else {
        seasonPts = 12;
        seasonStatus = 'ok';
      }
    }

    if (profile.rainyDayMode) {
      if (sea.goodOnRainyDay || sea.indoor) {
        seasonPts = clamp(seasonPts + 4, 0, 18);
        reasons.push('Bom em dia de chuva');
      } else if (sea.weatherSensitivity === 'high') {
        penalties += 18;
        warnings.push('Sensível à chuva');
      } else if (sea.weatherSensitivity === 'medium') {
        penalties += 8;
      }
    }
  }

  // 3. Adequação ao perfil e logística (0-12 pts + penalidades práticas)
  let fitPts = 9;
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

    fitPts = Math.round(clamp(groupPts + effortPts, 0, 15) * 0.8);
  }

  if (place.isUnesco) {
    reasons.push('Patrimônio UNESCO');
  }

  let total = Math.round(clamp(importancePts + interestPts + seasonPts + fitPts - penalties, 0, 100));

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
      importance: importancePts,
      interests: interestPts,
      seasonality: seasonPts,
      fit: fitPts,
      penalties,
    },
    seasonStatus,
    seasonNote,
    reasons: reasons.slice(0, 3),
    warnings: warnings.slice(0, 3),
  };
}
