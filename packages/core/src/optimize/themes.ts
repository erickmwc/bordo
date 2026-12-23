import type { TravelerInterest } from './planner.js';
import {
  DEFAULT_TRAVELER_PROFILE,
  type DiscoveryStyle,
  type PlaceDimensionScores,
  type PlaceLogistics,
  type PlaceSeasonality,
  type PlaceTravelerFit,
  type TravelerGroupType,
  type TravelerScoringProfile,
} from './scoring.js';

/**
 * Temas de passeio: bem mais finos que as categorias do catálogo. "Ar livre", por exemplo, separa
 * um jardim plano de uma trilha pesada ou de uma estação de esqui.
 */
export const PLACE_THEME_GROUPS = [
  { id: 'culture', themes: ['art', 'history', 'castles', 'religious', 'war_memory'] },
  { id: 'town', themes: ['old_towns', 'architecture', 'viewpoints'] },
  { id: 'light_nature', themes: ['gardens_nature', 'water', 'caves'] },
  { id: 'active', themes: ['hiking', 'adventure', 'winter_sports'] },
  { id: 'flavors', themes: ['restaurants', 'cafes', 'wine_beer', 'markets'] },
  { id: 'leisure', themes: ['thermal', 'shows', 'nightlife', 'family_fun'] },
] as const;

export type PlaceThemeGroupId = (typeof PLACE_THEME_GROUPS)[number]['id'];
export type PlaceTheme = (typeof PLACE_THEME_GROUPS)[number]['themes'][number];

export const PLACE_THEMES: readonly PlaceTheme[] = PLACE_THEME_GROUPS.flatMap((g) => [
  ...g.themes,
]);

/**
 * Temas que tomam conta do passeio: quem os evita não quer o lugar nem quando ele também tem outro
 * atrativo (uma estação de esqui com mirante continua sendo uma estação de esqui).
 */
const DOMINANT_THEMES: ReadonlySet<PlaceTheme> = new Set([
  'hiking',
  'adventure',
  'winter_sports',
  'caves',
]);

/** Preenchido apenas pela pesquisa de joias de cada país (`data/countries/<CC>/regions/hidden-gems*.json`). */
export interface HiddenGemInfo {
  /** O que torna o lugar especial e pouco óbvio, em uma ou duas frases */
  why: string;
  sources?: readonly string[];
}

export interface ThemedPlace {
  category: string;
  name?: string;
  localName?: string | null;
  summary?: string | null;
  fameTier?: string;
  /** Só existe em joias da curadoria dedicada (ver `isHiddenGem`) */
  gem?: HiddenGemInfo | null;
  isUnesco?: boolean;
  scores?: PlaceDimensionScores | null;
  seasonality?: PlaceSeasonality | null;
  travelerFit?: PlaceTravelerFit | null;
  logistics?: PlaceLogistics | null;
}

function normalize(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Palavras do nome do lugar que revelam o tema (sem acentos, minúsculas). */
const NAME_PATTERNS: ReadonlyArray<[PlaceTheme, RegExp]> = [
  ['winter_sports', /\b(esqui|ski)\b/],
  ['adventure', /\b(rafting|via ferrata|tirolesa|caiaque|canoagem|bobsled de|parque de aventura|mergulho|parapente|escalada)\b/],
  ['hiking', /\b(trilhas?|caminhada|pico|cume)\b/],
  ['caves', /\b(cavernas?|grutas?|minas? de|mina)\b/],
  ['thermal', /\b(termas|termal|thermal|termalismo|spa|banhos?|aquaworld|aquapark|\w*furdo)\b/],
  ['castles', /\b(castelos?|fortalezas?|palacios?|cidadel[ao]|citadela|forte|fortaleza|burgo)\b/],
  ['war_memory', /\b(guerra|genocidio|holocausto|bunkers?|gueto|cerco|campo de concentracao|auschwitz\S*)\b/],
  ['religious', /\b(igrejas?|catedral|basilica|mosteiro|convento|mesquitas?|sinagogas?|capela|abadia|santuario)\b/],
  ['wine_beer', /\b(vinhos?|vinicola|vinhas?|vinhedo|adegas?|cervejaria|cervejas?)\b/],
  ['markets', /\b(mercado|feira|bazar)\b/],
  ['water', /\b(lagos?|lagoas?|piscinas? natura(?:l|is)|cachoeiras?|cascatas?|praia|barco|cruzeiro|balsa|nascentes?|represa|rio|ilhas?)\b/],
  ['viewpoints', /\b(mirantes?|teleferico|panoramic[ao]|torre|passarela|funicular)\b/],
  ['family_fun', /\b(zoo|zoologico|aquario|tropicarium|parque de diversoes|trem das criancas|planetario|mini hungria)\b/],
  ['shows', /\b(opera|teatro|filarmonica|concertos?|sala de concertos)\b/],
  ['old_towns', /\b(centro historico|cidade velha|cidade antiga|bairro|praca|centro barroco|carsija|bascarsija)\b/],
  ['nightlife', /\b(ruin bar|bares|clubes?|balada)\b/],
];

const ART_WORDS =
  /\b(arte|artes|galeria|pintor|pintura|pinturas|escultor|esculturas?|quadros|telas|fotografia|design)\b/;
const SKI_WORDS = /\b(esqui|esquiar|esquiadores|snowboard)\b/;
const WAR_WORDS =
  /\b(guerra|genocidio|holocausto|nazista|nazistas|deportad[oa]s|massacre|vitimas|cerco|fuzilad[oa]s)\b/;

const themeCache = new WeakMap<object, readonly PlaceTheme[]>();

/**
 * Temas de um lugar, do mais característico para o menos. Determinístico: usa a categoria, o nome
 * e as notas do próprio guia offline.
 */
export function classifyPlaceThemes(place: ThemedPlace): readonly PlaceTheme[] {
  const cached = themeCache.get(place);
  if (cached) return cached;

  const name = `${normalize(place.name)} ${normalize(place.localName)}`;
  const summary = normalize(place.summary);
  const s = place.scores;
  const effort = place.travelerFit?.physicalEffort ?? 1;
  const found = new Set<PlaceTheme>();
  const named = new Set<PlaceTheme>();
  for (const [theme, pattern] of NAME_PATTERNS) if (pattern.test(name)) named.add(theme);

  const isEatery = place.category === 'restaurant' || place.category === 'cafe';
  const isIndoorCulture =
    place.category === 'museum' || place.category === 'church' || place.category === 'memorial';

  // 1. O que a categoria já diz
  switch (place.category) {
    case 'restaurant':
      found.add('restaurants');
      break;
    case 'cafe':
      found.add('cafes');
      break;
    case 'church':
      found.add('religious');
      break;
    case 'memorial':
      found.add('war_memory');
      break;
    case 'museum':
      if (named.has('castles')) found.add('castles');
      if (ART_WORDS.test(name) || (ART_WORDS.test(summary) && !named.has('castles'))) {
        found.add('art');
      }
      found.add('history');
      break;
    case 'village':
      found.add('old_towns');
      break;
    case 'viewpoint':
    case 'scenic_drive':
      found.add('viewpoints');
      break;
  }

  // 2. O que o nome diz
  for (const theme of named) {
    // "Museu do Vinho" é bebida; "Igreja da Trilha" não é trilha, nem "Restaurante do Lago" é lago
    if (isIndoorCulture && ['hiking', 'water', 'old_towns', 'viewpoints', 'markets'].includes(theme)) {
      continue;
    }
    if (isEatery && !['wine_beer', 'markets', 'nightlife'].includes(theme)) continue;
    // Trilha plana de passarela e rampa de esqui vista de baixo não são atividade física
    if (theme === 'hiking' && effort < 3) continue;
    if (theme === 'winter_sports' && s && s.adventureAndSports < 5) continue;
    found.add(theme);
  }

  // 3. O que as notas e o esforço físico do guia dizem
  if (s && !isEatery) {
    if (SKI_WORDS.test(summary) && s.adventureAndSports >= 6 && place.category === 'experience') {
      found.add('winter_sports');
    }
    if (s.adventureAndSports >= 8 && effort >= 4 && !found.has('winter_sports')) {
      found.add('adventure');
    }
    if (!isIndoorCulture && effort >= 5 && s.natureAndOutdoors >= 7) found.add('hiking');
    if (WAR_WORDS.test(summary) && place.category === 'museum' && s.historyAndCulture >= 8) {
      found.add('war_memory');
    }
    if (place.category === 'park' || (s.natureAndOutdoors >= 8 && !isIndoorCulture)) {
      found.add('gardens_nature');
    }
    if (s.panoramicsAndPhoto >= 9 && !isIndoorCulture) found.add('viewpoints');
    if (s.architectureAndTowns >= 9) found.add('architecture');
    if (s.nightlifeAndVibe >= 8) found.add('nightlife');
    if (place.category === 'monument' && !found.has('castles') && s.historyAndCulture >= 7) {
      found.add('history');
    }
  }
  if (isEatery && (s?.nightlifeAndVibe ?? 0) >= 7) found.add('nightlife');
  if (place.category === 'park') found.add('gardens_nature');

  // 4. Nenhum lugar fica sem tema (senão sumiria de qualquer busca por tema)
  if (found.size === 0) {
    const fallback: PlaceTheme = !s
      ? 'history'
      : s.relaxAndSlow >= 8 && s.natureAndOutdoors < 5
        ? 'thermal'
        : s.foodAndCoffee >= 7
          ? 'restaurants'
          : s.natureAndOutdoors >= 6
            ? 'gardens_nature'
            : s.architectureAndTowns >= s.historyAndCulture
              ? 'architecture'
              : 'history';
    found.add(fallback);
  }

  const result = [...found];
  themeCache.set(place, result);
  return result;
}

export type EffortLimit = 'any' | 'easy' | 'moderate';
export type PopularityFilter = 'any' | 'classics' | 'hidden_gems';
export type SettingFilter = 'any' | 'indoor' | 'outdoor';
export type BudgetFilter = 'any' | 'free' | 'low';
export type DurationFilter = 'any' | 'quick' | 'half_day';

/** Gosto e limites de quem viaja, compartilhados pelo Descobrir, Autoplanejar e Plano B. */
export interface TravelerPreferences {
  party: TravelerGroupType;
  liked: PlaceTheme[];
  avoided: PlaceTheme[];
  effort: EffortLimit;
  popularity: PopularityFilter;
  setting: SettingFilter;
  budget: BudgetFilter;
  duration: DurationFilter;
  hasCar: boolean;
  /** Esconde o que só dá para visitar de carro */
  hideCarOnly: boolean;
  /** Só lugares com acesso para cadeira de rodas ou mobilidade reduzida */
  accessibleOnly: boolean;
  avoidCrowds: boolean;
  unescoOnly: boolean;
  /** Esconde o que o guia recomenda evitar no mês da viagem */
  inSeasonOnly: boolean;
}

export const DEFAULT_TRAVELER_PREFERENCES: TravelerPreferences = {
  party: 'couple',
  liked: [],
  avoided: [],
  effort: 'any',
  popularity: 'any',
  setting: 'any',
  budget: 'any',
  duration: 'any',
  hasCar: false,
  hideCarOnly: false,
  accessibleOnly: false,
  avoidCrowds: false,
  unescoOnly: false,
  inSeasonOnly: false,
};

const OPTIONS = {
  party: ['solo', 'couple', 'familyKids', 'seniors'],
  effort: ['any', 'easy', 'moderate'],
  popularity: ['any', 'classics', 'hidden_gems'],
  setting: ['any', 'indoor', 'outdoor'],
  budget: ['any', 'free', 'low'],
  duration: ['any', 'quick', 'half_day'],
} as const;

/** Lê preferências salvas, ignorando valores desconhecidos (versão antiga ou backup alterado). */
export function parseTravelerPreferences(raw: string | null | undefined): TravelerPreferences {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
  } catch {
    // Registro corrompido: volta ao padrão
  }
  const result = { ...DEFAULT_TRAVELER_PREFERENCES } as Record<string, unknown>;
  for (const [key, allowed] of Object.entries(OPTIONS)) {
    if ((allowed as readonly unknown[]).includes(data[key])) result[key] = data[key];
  }
  for (const key of Object.keys(DEFAULT_TRAVELER_PREFERENCES)) {
    if (typeof result[key] === 'boolean' && typeof data[key] === 'boolean') result[key] = data[key];
  }
  const themes = (value: unknown) =>
    Array.isArray(value) ? PLACE_THEMES.filter((theme) => value.includes(theme)) : [];
  result['avoided'] = themes(data['avoided']);
  result['liked'] = themes(data['liked']).filter(
    (theme) => !(result['avoided'] as PlaceTheme[]).includes(theme),
  );
  return result as unknown as TravelerPreferences;
}

/** Temas que um grupo normalmente não aproveita. Ponto de partida, sempre editável. */
const PARTY_AVOIDED: Record<TravelerGroupType, readonly PlaceTheme[]> = {
  solo: [],
  couple: [],
  familyKids: ['nightlife', 'adventure'],
  seniors: ['hiking', 'adventure', 'winter_sports'],
};
const PARTY_EFFORT: Record<TravelerGroupType, EffortLimit> = {
  solo: 'any',
  couple: 'any',
  familyKids: 'moderate',
  seniors: 'easy',
};

/**
 * Troca quem viaja, ajustando esforço e temas evitados. Só desfaz o que o grupo anterior tinha
 * sugerido: o que a pessoa marcou por conta própria permanece.
 */
export function applyPartyPreset(
  prefs: TravelerPreferences,
  party: TravelerGroupType,
): TravelerPreferences {
  const suggestedBefore = PARTY_AVOIDED[prefs.party];
  const suggestedNow = PARTY_AVOIDED[party].filter((theme) => !prefs.liked.includes(theme));
  const kept = prefs.avoided.filter((theme) => !suggestedBefore.includes(theme));
  return {
    ...prefs,
    party,
    avoided: PLACE_THEMES.filter((theme) => kept.includes(theme) || suggestedNow.includes(theme)),
    effort: prefs.effort === PARTY_EFFORT[prefs.party] ? PARTY_EFFORT[party] : prefs.effort,
  };
}

/** Um toque: quero · dois: não quero · três: tanto faz. */
export function cycleThemePreference(
  prefs: TravelerPreferences,
  theme: PlaceTheme,
): TravelerPreferences {
  const without = (list: PlaceTheme[]) => list.filter((item) => item !== theme);
  if (prefs.liked.includes(theme)) {
    return { ...prefs, liked: without(prefs.liked), avoided: [...prefs.avoided, theme] };
  }
  if (prefs.avoided.includes(theme)) return { ...prefs, avoided: without(prefs.avoided) };
  return { ...prefs, liked: [...prefs.liked, theme] };
}

const EFFORT_CEILING: Record<EffortLimit, number> = { any: Infinity, easy: 3, moderate: 5 };
const DURATION_CEILING: Record<DurationFilter, number> = { any: Infinity, quick: 90, half_day: 240 };

/**
 * Joia escondida: só o que passou pela curadoria dedicada do país. As notas `scores.hiddenGem` dos
 * levantamentos gerais marcavam museus e atrações tradicionais, então não contam.
 */
export function isHiddenGem(place: ThemedPlace): boolean {
  return Boolean(place.gem?.why);
}

/** Clássico: famoso no mundo, ou parada que os guias da cidade recomendam. */
function isClassic(place: ThemedPlace): boolean {
  if (isHiddenGem(place)) return false;
  return (
    place.isUnesco === true ||
    place.fameTier === 'world_famous' ||
    (place.scores?.iconicMustSee ?? 5) >= 5
  );
}

/** O lugar tem algo que a pessoa pediu para evitar? */
export function isAvoidedPlace(
  place: ThemedPlace,
  avoided: readonly PlaceTheme[],
): boolean {
  if (avoided.length === 0) return false;
  const themes = classifyPlaceThemes(place);
  return themes.some(
    (theme, idx) => avoided.includes(theme) && (idx === 0 || DOMINANT_THEMES.has(theme)),
  );
}

/**
 * Respeita os limites da pessoa (esforço, evitados, acesso, orçamento...)? Informação que o guia
 * não tem nunca elimina o lugar. Os temas que ela quer ver ficam em `matchesPreferences`.
 */
export function respectsLimits(
  place: ThemedPlace,
  prefs: TravelerPreferences,
  month: number | null = null,
): boolean {
  if (isAvoidedPlace(place, prefs.avoided)) return false;
  const fit = place.travelerFit;
  if (fit) {
    if (fit.physicalEffort > EFFORT_CEILING[prefs.effort]) return false;
    if (prefs.hideCarOnly && fit.needsCar) return false;
    if (prefs.accessibleOnly && !fit.wheelchairFriendly) return false;
    if (prefs.budget === 'free' && fit.budgetTier !== 'free') return false;
    if (prefs.budget === 'low' && !['free', 'low'].includes(fit.budgetTier)) return false;
  }
  if (place.logistics) {
    if (place.logistics.durationMinutes > DURATION_CEILING[prefs.duration]) return false;
    if (prefs.avoidCrowds && place.logistics.crowdingLevel === 'high') return false;
  }
  if (place.seasonality) {
    if (prefs.setting !== 'any' && place.seasonality.indoor !== (prefs.setting === 'indoor')) {
      return false;
    }
    if (prefs.inSeasonOnly && month !== null && place.seasonality.avoidMonths.includes(month)) {
      return false;
    }
  }
  if (prefs.unescoOnly && !place.isUnesco) return false;
  if (prefs.popularity === 'hidden_gems' && !isHiddenGem(place)) return false;
  if (prefs.popularity === 'classics' && !isClassic(place)) return false;
  return true;
}

/** Limites + pelo menos um dos temas que a pessoa quer ver (se marcou algum). */
export function matchesPreferences(
  place: ThemedPlace,
  prefs: TravelerPreferences,
  month: number | null = null,
): boolean {
  if (!respectsLimits(place, prefs, month)) return false;
  if (prefs.liked.length === 0) return true;
  return classifyPlaceThemes(place).some((theme) => prefs.liked.includes(theme));
}

/** Quantos ajustes a pessoa fez, para o selo do botão de filtros. */
export function countActivePreferences(prefs: TravelerPreferences): number {
  let count = prefs.liked.length + prefs.avoided.length;
  for (const key of ['effort', 'popularity', 'setting', 'budget', 'duration'] as const) {
    if (prefs[key] !== 'any') count += 1;
  }
  for (const key of [
    'hasCar',
    'hideCarOnly',
    'accessibleOnly',
    'avoidCrowds',
    'unescoOnly',
    'inSeasonOnly',
  ] as const) {
    if (prefs[key]) count += 1;
  }
  return count;
}

const THEME_INTEREST: Record<PlaceTheme, TravelerInterest> = {
  art: 'museums',
  history: 'museums',
  war_memory: 'museums',
  castles: 'monuments',
  religious: 'monuments',
  old_towns: 'monuments',
  architecture: 'monuments',
  viewpoints: 'panoramics',
  gardens_nature: 'nature_daytrips',
  water: 'nature_daytrips',
  caves: 'nature_daytrips',
  hiking: 'nature_daytrips',
  adventure: 'nature_daytrips',
  winter_sports: 'nature_daytrips',
  restaurants: 'food',
  cafes: 'food',
  wine_beer: 'food',
  markets: 'food',
  thermal: 'nature_daytrips',
  shows: 'monuments',
  nightlife: 'food',
  family_fun: 'nature_daytrips',
};

/** Converte os temas para os interesses amplos usados na prioridade do planejador. */
export function themesToInterests(themes: readonly PlaceTheme[]): TravelerInterest[] {
  return [...new Set(themes.map((theme) => THEME_INTEREST[theme]))];
}

const STYLE_BY_POPULARITY: Record<PopularityFilter, DiscoveryStyle> = {
  any: 'balanced',
  classics: 'iconic',
  hidden_gems: 'hidden_gems',
};

export function preferencesToScoringProfile(
  prefs: TravelerPreferences,
  month: number | null,
  rainyDayMode = false,
): TravelerScoringProfile {
  const interests = themesToInterests(prefs.liked);
  return {
    interests: interests.length > 0 ? interests : DEFAULT_TRAVELER_PROFILE.interests,
    likedThemes: prefs.liked,
    month,
    groupType: prefs.party,
    hasCar: prefs.hasCar,
    maxEffort: prefs.effort === 'easy' ? 'easy' : 'moderate',
    style: STYLE_BY_POPULARITY[prefs.popularity],
    rainyDayMode,
  };
}

/** Fora destes meses o lugar não tem o que mostrar (colheita, festa anual). */
const SHORT_SEASON_AVOID_MONTHS = 8;

/**
 * O app pode sugerir este lugar sozinho neste mês? Visita combinada, evento e lugar de temporada
 * curtíssima ficam no Descobrir, para a pessoa escolher.
 */
export function canAutoSuggest(
  place: { logistics?: PlaceLogistics | null; seasonality?: PlaceSeasonality | null },
  month: number | null,
): boolean {
  if (place.logistics?.autoSuggest === false) return false;
  const avoid = place.seasonality?.avoidMonths ?? [];
  return month === null || avoid.length < SHORT_SEASON_AVOID_MONTHS || !avoid.includes(month);
}
