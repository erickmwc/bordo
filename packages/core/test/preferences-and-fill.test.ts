import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  applyPartyPreset,
  autoPlanItinerary,
  classifyPlaceThemes,
  cycleThemePreference,
  DEFAULT_TRAVELER_PREFERENCES,
  haversineKm,
  isHiddenGem,
  isSamePlace,
  matchesPreferences,
  parseTravelerPreferences,
  PLACE_THEMES,
  preferencesToScoringProfile,
  respectsLimits,
  scorePlaceForTraveler,
  type PlannerFillCandidate,
  type PlannerStopInput,
  type ThemedPlace,
} from '../src/index.js';

type GuidePlace = ThemedPlace & { name: string; wikidataId: string };
const guide = ['HU', 'CZ', 'BA', 'PL', 'RS'].flatMap(
  (cc) =>
    (
      JSON.parse(
        readFileSync(
          new URL(`../../../apps/web/public/recommendations/${cc}.json`, import.meta.url),
          'utf8',
        ),
      ) as { places: GuidePlace[] }
    ).places,
);
const find = (name: string) => {
  const place = guide.find((p) => p.name.includes(name));
  if (!place) throw new Error(`"${name}" não está nos guias`);
  return place;
};

describe('Temas dos lugares', () => {
  it('todo lugar dos guias tem ao menos um tema e todo tema tem lugares', () => {
    const used = new Set(guide.flatMap((p) => classifyPlaceThemes(p)));
    expect(guide.every((p) => classifyPlaceThemes(p).length > 0)).toBe(true);
    expect([...used].sort()).toEqual([...PLACE_THEMES].sort());
  });

  it.each([
    ['Jahorina', 'winter_sports'],
    ['Rafting no rio Tara', 'adventure'],
    ['Pico do Trebević', 'hiking'],
    ['Banhos Széchenyi', 'thermal'],
    ['Museu Ludwig', 'art'],
    ['Castelo de Buda', 'castles'],
    ['Cavernas de Punkva', 'caves'],
    ['Café Gerbeaud', 'cafes'],
  ])('%s é %s', (name, theme) => {
    expect(classifyPlaceThemes(find(name))).toContain(theme);
  });

  it('não confunde "mesquita" com "esqui"', () => {
    for (const place of guide.filter((p) => /Mesquita/.test(p.name))) {
      expect(classifyPlaceThemes(place)).not.toContain('winter_sports');
    }
  });
});

describe('Preferências de quem viaja', () => {
  it('viajar com a mãe tira esqui, trilha pesada e aventura, mas mantém jardins e museus', () => {
    const prefs = applyPartyPreset(DEFAULT_TRAVELER_PREFERENCES, 'seniors');
    expect(prefs.effort).toBe('easy');
    for (const name of ['Jahorina', 'Rafting no rio Tara', 'Śnieżka', 'Via ferrata']) {
      expect(respectsLimits(find(name), prefs)).toBe(false);
    }
    for (const name of ['Banhos Széchenyi', 'Museu Ludwig', 'Jardim Wallenstein']) {
      expect(respectsLimits(find(name), prefs)).toBe(true);
    }
    // Voltar para "casal" desfaz só o que o grupo sugeriu
    const custom = cycleThemePreference(cycleThemePreference(prefs, 'art'), 'art');
    const back = applyPartyPreset(custom, 'couple');
    expect(back.avoided).toEqual(['art']);
    expect(back.effort).toBe('any');
  });

  it('marcar museu + natureza mostra só esses temas, e não o catálogo inteiro', () => {
    const prefs = { ...DEFAULT_TRAVELER_PREFERENCES, liked: ['art' as const, 'gardens_nature' as const] };
    const matched = guide.filter((p) => matchesPreferences(p, prefs));
    expect(matched.length).toBeGreaterThan(100);
    expect(matched.length).toBeLessThan(guide.length / 3);
  });

  it('joia é só o que passou pela curadoria; nota alta de "tesouro" não basta', () => {
    const museum = { category: 'museum', name: 'Museu municipal', fameTier: 'hidden_gem' };
    expect(isHiddenGem(museum)).toBe(false);
    expect(isHiddenGem({ ...museum, gem: { why: 'Oficina viva que quase ninguém visita.' } })).toBe(
      true,
    );
    // Todo lugar marcado como joia no guia traz o motivo, e o contrário também vale
    for (const place of guide) expect(place.fameTier === 'hidden_gem').toBe(isHiddenGem(place));
  });

  it('clássicos deixam de fora os lugares menores', () => {
    const prefs = { ...DEFAULT_TRAVELER_PREFERENCES, popularity: 'classics' as const };
    const matched = guide.filter((p) => matchesPreferences(p, prefs));
    expect(matched.length).toBeGreaterThan(500);
    expect(matched.length).toBeLessThan(guide.length);
  });

  it('um toque quer, dois evita, três volta ao neutro', () => {
    let prefs = cycleThemePreference(DEFAULT_TRAVELER_PREFERENCES, 'caves');
    expect([prefs.liked, prefs.avoided]).toEqual([['caves'], []]);
    prefs = cycleThemePreference(prefs, 'caves');
    expect([prefs.liked, prefs.avoided]).toEqual([[], ['caves']]);
    prefs = cycleThemePreference(prefs, 'caves');
    expect([prefs.liked, prefs.avoided]).toEqual([[], []]);
  });

  it('a nota sobe para o tema desejado', () => {
    const liked = { ...DEFAULT_TRAVELER_PREFERENCES, liked: ['thermal' as const] };
    const profile = preferencesToScoringProfile(liked, 5);
    const bath = scorePlaceForTraveler(find('Banhos Széchenyi'), profile).total;
    const museum = scorePlaceForTraveler(find('Museu Ludwig'), profile).total;
    expect(bath).toBeGreaterThan(museum + 15);
  });

  it('ignora preferências salvas corrompidas ou desconhecidas', () => {
    expect(parseTravelerPreferences('{oops')).toEqual(DEFAULT_TRAVELER_PREFERENCES);
    expect(
      parseTravelerPreferences(
        '{"party":"alien","effort":"easy","liked":["art","x"],"avoided":["art"],"hasCar":"sim"}',
      ),
    ).toEqual({ ...DEFAULT_TRAVELER_PREFERENCES, effort: 'easy', avoided: ['art'] });
  });
});

describe('Autoplanejar preenche o tempo livre', () => {
  const candidates: PlannerFillCandidate[] = Array.from({ length: 24 }, (_, i) => ({
    id: `c${i}`,
    title: `Lugar ${i}`,
    type: 'visit',
    category: 'museum',
    date: null,
    startTime: null,
    durationMinutes: 75,
    coordinates: { lat: 47.5 + (i % 5) * 0.004, lng: 19.05 + Math.floor(i / 5) * 0.004 },
    value: 90 - i,
    theme: ['art', 'history', 'castles'][i % 3],
  }));
  const plan = (
    pace: 'relaxed' | 'balanced' | 'intense',
    stops: PlannerStopInput[] = [],
    fillCandidates = candidates,
    days = [{ date: '2027-04-20' }],
  ) => autoPlanItinerary({ days, stops, pace, interests: [], fillCandidates });

  it('um dia vazio é preenchido até perto do ritmo, e mudar o ritmo muda o dia', () => {
    const results = (['relaxed', 'balanced', 'intense'] as const).map((p) => plan(p).days[0]!);
    for (const day of results) {
      expect(day.totalActiveMinutes).toBeLessThanOrEqual(day.budgetMinutes);
      expect(day.totalActiveMinutes).toBeGreaterThan(day.budgetMinutes * 0.75);
    }
    expect(results[0]!.stops.length).toBeLessThan(results[1]!.stops.length);
    expect(results[1]!.stops.length).toBeLessThan(results[2]!.stops.length);
  });

  it('mantém o que já estava no dia e distribui sem repetir entre os dias', () => {
    const mine: PlannerStopInput = {
      id: 'meu',
      title: 'Parlamento',
      type: 'visit',
      date: '2027-04-20',
      startTime: '14:00',
      durationMinutes: 90,
      coordinates: { lat: 47.507, lng: 19.045 },
    };
    const result = plan('balanced', [mine], candidates, [
      { date: '2027-04-20' },
      { date: '2027-04-21' },
    ]);
    const first = result.days[0]!.stops;
    expect(first.find((s) => s.id === 'meu')?.suggestedStartTime).toBe('14:00');
    expect(new Set(result.filledIds).size).toBe(result.filledIds.length);
    expect(result.days.every((d) => d.stops.length >= 3)).toBe(true);
    expect(result.changed).toBe(true);
  });

  it('não sugere lugar fechado no dia nem almoço às nove da manhã', () => {
    // 19/04/2027 é segunda-feira
    const closed = { ...candidates[0]!, openingPattern: 'Ter-dom 10h-18h' };
    const lunch = { ...candidates[1]!, id: 'almoco', category: 'restaurant' as const, value: 99 };
    const result = plan('balanced', [], [closed, lunch, ...candidates.slice(2)], [
      { date: '2027-04-19' },
    ]);
    expect(result.filledIds).not.toContain('c0');
    const meal = result.days[0]!.stops.find((s) => s.id === 'almoco');
    expect(meal!.suggestedStartTime >= '11:30').toBe(true);
  });

  it('num dia só, o ritmo tranquilo devolve o excedente às ideias em vez de lotar o dia', () => {
    const stops: PlannerStopInput[] = candidates
      .slice(0, 6)
      .map((c) => ({ ...c, date: '2027-04-20' }));
    const relaxed = plan('relaxed', stops);
    expect(relaxed.overflowIds.length).toBeGreaterThan(0);
    expect(relaxed.filledIds).toEqual([]);
    expect(plan('intense', stops).overflowIds).toEqual([]);
  });

  it('não atravessa a cidade para completar o dia de uma parada afastada', () => {
    const km = (a: PlannerStopInput, b: PlannerStopInput) =>
      haversineKm(a.coordinates!, b.coordinates!);
    const faraway: PlannerStopInput = {
      id: 'obuda',
      title: 'Restaurante em Óbuda',
      type: 'meal',
      category: 'restaurant',
      date: '2027-04-20',
      startTime: null,
      durationMinutes: 100,
      coordinates: { lat: 47.541, lng: 19.045 },
    };
    const near = candidates.slice(0, 3).map((c, i) => ({
      ...c,
      id: `perto${i}`,
      value: 45,
      durationMinutes: 90,
      coordinates: { lat: 47.54 + i * 0.002, lng: 19.043 },
    }));
    const result = plan('balanced', [faraway], [...candidates, ...near]);
    expect([...result.filledIds].sort()).toEqual(['perto0', 'perto1', 'perto2']);

    // Dia vazio: tudo no mesmo bairro, o de maior valor
    const empty = plan('balanced', [], [...candidates, ...near]);
    const all = new Map(candidates.map((c) => [c.id, c]));
    const stops = empty.days[0]!.stops.map((s) => all.get(s.id)!);
    expect(stops.length).toBeGreaterThanOrEqual(4);
    for (const a of stops) for (const b of stops) expect(km(a, b)).toBeLessThan(2.5);
  });

  it('põe o almoço no meio do dia e deixa programa noturno para a pessoa escolher', () => {
    const lunch = {
      ...candidates[3]!,
      id: 'almoco',
      type: 'meal' as const,
      category: 'restaurant' as const,
      value: 60,
    };
    const cruise = { ...candidates[0]!, id: 'noite', value: 120, bestTimeOfDay: ['evening'] };
    const result = plan('balanced', [], [...candidates, lunch, cruise]);
    const meal = result.days[0]!.stops.find((s) => s.id === 'almoco')!;
    expect(meal.suggestedStartTime >= '11:30' && meal.suggestedStartTime <= '14:00').toBe(true);
    expect(result.filledIds).not.toContain('noite');
    const chosen = plan('balanced', [{ ...cruise, pinned: true }]);
    const night = chosen.days[0]!.stops.find((s) => s.id === 'noite')!;
    expect(night.suggestedStartTime >= '17:30').toBe(true);
  });

  it('a ordem do dia é a mais curta, sem ir e voltar', () => {
    // Em linha, mas embaralhados: a única ordem sem volta é a da rua
    const street = [4, 0, 5, 2, 1, 3].map((pos) => ({
      ...candidates[0]!,
      id: `rua${pos}`,
      durationMinutes: 45,
      date: '2027-04-20',
      coordinates: { lat: 47.5, lng: 19.05 + pos * 0.006 },
    }));
    const order = plan('balanced', street, []).days[0]!.stops.map((s) => s.id);
    const expected = ['rua0', 'rua1', 'rua2', 'rua3', 'rua4', 'rua5'];
    expect([expected, [...expected].reverse()]).toContainEqual(order);
  });

  it('reconhece o mesmo lugar cadastrado à mão com outro nome', () => {
    const typed = { name: 'Mercado Central (Nagyvásárcsarnok)', lat: 47.487, lng: 19.0585 };
    const guide = { name: 'Grande Mercado Central', lat: 47.48659, lng: 19.05895 };
    expect(isSamePlace(typed, guide)).toBe(true);
    expect(isSamePlace(typed, { ...guide, name: 'Bálna Budapest' })).toBe(false);
    expect(isSamePlace(typed, { ...guide, lat: 47.5 })).toBe(false);
  });
});
