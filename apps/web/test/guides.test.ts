import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  canAutoSuggest,
  checkOpeningForDate,
  classifyPlaceThemes,
  DEFAULT_TRAVELER_PREFERENCES,
  preferencesToScoringProfile,
  scorePlaceForTraveler,
} from '@bordo/core';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { timeZoneOf } from '@/features/reservations/reservationTimeZones';
import {
  detectTripCountryCodes,
  guideCodeOf,
  guideCodesForPoint,
  withCompleteOverview,
  type CountriesIndexDocument,
  type CountryRecommendationCatalog,
} from '@/features/discover/catalog';
import { guideCityFor } from '@/geocoding/guideCities';
import { formatCostLabel, guideNotes } from '@/features/discover/catalogCandidates';

const load = (country: string) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../public/recommendations/${country}.json`, import.meta.url)),
      'utf8',
    ),
  ) as CountryRecommendationCatalog;

describe.each(['HU', 'CZ', 'BA', 'PL', 'RS', 'AT', 'ES', 'ME', 'CV', 'MT', 'AR', 'SI', 'BR-AL'])('Obras culturais de %s', (country) => {
  const media = load(country).overview?.culturalMedia ?? [];
  const rated = media.flatMap((m) => (m.relevance ? [m.relevance] : []));

  it('têm nota em todas, com soma, grupo e ordem coerentes', () => {
    expect(rated).toHaveLength(media.length);
    for (const r of rated) {
      expect(r.history + r.places + r.importance + r.ease).toBe(r.total);
      expect(r.tier).toBe(r.total >= 75 ? 'essential' : r.total >= 55 ? 'worthwhile' : 'if_time');
    }
    expect(rated.map((r) => r.order).sort((a, b) => a - b)).toEqual(rated.map((_, i) => i + 1));
  });

  it('não repetem a mesma obra', () => {
    const keys = media.map((m) => `${m.type}|${m.originalTitle ?? m.title}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('Lugares da Sérvia que dependem de data ou combinação', () => {
  const places = load('RS').places;
  const find = (slugPart: string) => places.find((p) => p.localName?.includes(slugPart))!;

  it('não entram sozinhos no roteiro', () => {
    for (const name of ['Titov Plavi voz', 'Adligat', 'Svetsko prvenstvo', 'Bitef']) {
      expect(canAutoSuggest(find(name), 4)).toBe(false);
    }
    expect(canAutoSuggest(find('Parfimerija Sava'), 4)).toBe(true);
  });

  it('vila das pimentas só é sugerida no outono', () => {
    expect(canAutoSuggest(find('Donja Lokošnica'), 4)).toBe(false);
    expect(canAutoSuggest(find('Donja Lokošnica'), 10)).toBe(true);
  });

  it('festa da Páscoa não aparece como aberta todo domingo', () => {
    const pattern = find('Svetsko prvenstvo').logistics!.openingPattern;
    expect(checkOpeningForDate(pattern, '2027-04-18').status).toBe('unknown');
  });
});

describe('Guia de Portugal', () => {
  const guide = load('PT');

  it('tem lugares nas 7 regiões, sem repetir', () => {
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
  });

  it('lê os horários: ilha com ferry o ano todo e museu fechado na segunda', () => {
    const opening = (slug: string) =>
      guide.places.find((p) => p.slug === slug)!.logistics!.openingPattern;
    expect(checkOpeningForDate(opening('olhao-ilha-culatra'), '2027-05-05').status).not.toBe('closed');
    expect(checkOpeningForDate(opening('lisboa-mosteiro-jeronimos'), '2027-05-03').status).toBe('closed');
  });

  it('usa o relógio dos Açores só nos Açores', () => {
    expect(timeZoneOf({ countryCode: 'PT', lng: -25.67 })).toBe('Atlantic/Azores');
    expect(timeZoneOf({ countryCode: 'PT', lng: -16.91 })).toBe('Europe/Lisbon');
    expect(timeZoneOf({ countryCode: 'PT', lng: -9.14 })).toBe('Europe/Lisbon');
  });
});

describe.each([
  ['AT', 9],
  ['ES', 7],
])('Guia de %s', (country, regionCount) => {
  const guide = load(country);

  it('só mostra regiões que têm lugares, e só pares que existem', () => {
    const regionIds = guide.overview!.regions.map((r) => r.id);
    expect(regionIds).toHaveLength(regionCount);
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(new Set(regionIds));
    const slugs = new Set(guide.places.map((p) => p.slug));
    expect(slugs.size).toBe(guide.places.length);
    const pairs = guide.places.flatMap((p) => p.logistics!.pairWellWithSlugs);
    expect(pairs.filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it('tem os 12 meses do ano em cada lugar', () => {
    for (const p of guide.places) {
      const { bestMonths, okMonths, avoidMonths } = p.seasonality!;
      expect([...bestMonths, ...okMonths, ...avoidMonths].sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
      ]);
    }
  });
});

describe('Áustria e Espanha: relógio e joias', () => {
  it('usa o relógio das Canárias só nas Canárias', () => {
    expect(timeZoneOf({ countryCode: 'AT', lng: 16.37 })).toBe('Europe/Vienna');
    expect(timeZoneOf({ countryCode: 'ES', lng: -16.25 })).toBe('Atlantic/Canary');
    expect(timeZoneOf({ countryCode: 'ES', lng: -9.27 })).toBe('Europe/Madrid');
    expect(timeZoneOf({ countryCode: 'ES', lng: 2.17 })).toBe('Europe/Madrid');
  });

  it('as 23 joias da Áustria vêm da curadoria, com motivo e fontes', () => {
    const gems = load('AT').places.filter((p) => p.gem);
    expect(gems).toHaveLength(23);
    expect(gems.every((p) => p.gem!.why && (p.gem!.sources?.length ?? 0) >= 2)).toBe(true);
  });
});

describe('Guia de Montenegro', () => {
  const guide = load('ME');
  const read = (path: string) =>
    JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')) as {
      places: { slug: string; sources?: string[]; verification?: string }[];
    };
  const raw = [
    'baia-de-kotor',
    'budva-litoral',
    'cetinje-lovcen-skadar',
    'durmitor-tara',
    'hidden-gems',
  ].flatMap((file) => read(`../../../data/countries/ME/regions/${file}.json`).places);

  it('tem lugares nas 4 regiões, sem repetir lugar nem foto', () => {
    expect(guide.overview!.regions).toHaveLength(4);
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
    const photos = guide.places.flatMap((p) => (p.photoUrl ? [p.photoUrl] : []));
    expect(new Set(photos).size).toBe(photos.length);
  });

  it('não usa parênteses em horário', () => {
    for (const p of guide.places) expect(p.logistics!.openingPattern).not.toMatch(/[()]/);
  });

  it('tem fonte e selo em todos os lugares dos arquivos de origem', () => {
    expect(raw).toHaveLength(guide.places.length);
    for (const p of raw) {
      expect(p.sources?.length, p.slug).toBeGreaterThan(0);
      expect(['conferido', 'com_fonte'], p.slug).toContain(p.verification);
    }
  });

  it('marca como Unesco só o que tem prova', () => {
    expect(guide.places.flatMap((p) => (p.isUnesco ? [p.slug] : [])).sort()).toEqual([
      'durmitor-bare-zugica',
      'kotor-catedral-sao-trifao',
      'kotor-igreja-sao-lucas',
      'kotor-muralhas',
      'perast-museu',
      'perast-nossa-senhora-das-rochas',
      'perast-vila',
    ]);
  });

  it('não sugere no inverno o que só funciona na temporada', () => {
    for (const slug of [
      'kotor-teleferico-lovcen',
      'cetinje-gruta-de-lipa',
      'tara-rafting',
      'durmitor-anel-panoramico',
      'perast-museu',
    ]) {
      const pattern = guide.places.find((p) => p.slug === slug)!.logistics!.openingPattern;
      expect(checkOpeningForDate(pattern, '2027-01-12').status).toBe('closed');
      expect(checkOpeningForDate(pattern, '2027-05-12').status).not.toBe('closed');
    }
    expect(timeZoneOf({ countryCode: 'ME', lng: 18.77 })).toBe('Europe/Podgorica');
  });
});

describe('Guia de Cabo Verde', () => {
  const guide = load('CV');
  const regions = [
    'santiago',
    'santo-antao',
    'sao-vicente',
    'sao-nicolau',
    'sal',
    'boa-vista',
    'maio',
    'fogo',
    'brava',
  ];
  const raw = regions.flatMap(
    (region) =>
      (
        JSON.parse(
          readFileSync(
            fileURLToPath(
              new URL(`../../../data/countries/CV/regions/${region}.json`, import.meta.url),
            ),
            'utf8',
          ),
        ) as { places: { slug: string; sources?: string[]; verification?: string }[] }
      ).places,
  );

  it('tem lugares nas 9 ilhas, sem repetir', () => {
    expect(guide.overview!.regions.map((r) => r.id)).toEqual(regions);
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(new Set(regions));
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
  });

  it('tem fonte e selo em todos os lugares e nenhum parêntese em horário', () => {
    expect(raw).toHaveLength(guide.places.length);
    for (const p of raw) {
      expect(p.sources?.length, p.slug).toBeGreaterThan(0);
      expect(['conferido', 'com_fonte'], p.slug).toContain(p.verification);
    }
    for (const p of guide.places) expect(p.logistics!.openingPattern).not.toMatch(/[()]/);
  });

  it('não sugere fora da época o que é de temporada', () => {
    for (const p of guide.places) {
      const pattern = p.logistics!.openingPattern;
      if (!pattern.includes('fechado') || !/^(Fevereiro|Abril|Maio|Junho|Setembro|Novembro),/.test(pattern))
        continue;
      expect(checkOpeningForDate(pattern, '2027-03-10').status, p.slug).toBe('closed');
    }
    expect(timeZoneOf({ countryCode: 'CV', lng: -23.5 })).toBe('Atlantic/Cape_Verde');
  });
});

describe('Guia de Malta', () => {
  const guide = load('MT');

  it('tem lugares nas 4 regiões, sem repetir lugar nem foto', () => {
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
    const photos = guide.places.flatMap((p) => (p.photoUrl ? [p.photoUrl] : []));
    expect(photos.length).toBeGreaterThan(35);
    expect(new Set(photos).size).toBe(photos.length);
  });

  it('tem os 12 meses e nenhum parêntese em horário', () => {
    expect(guide.overview!.monthlyCalendar.map((m) => m.month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    for (const p of guide.places) expect(p.logistics!.openingPattern ?? '').not.toMatch(/[()]/);
    expect(timeZoneOf({ countryCode: 'MT', lng: 14.5 })).toBe('Europe/Malta');
  });
});

describe('Guia da Eslovênia', () => {
  const guide = load('SI');
  const opening = (slug: string) =>
    guide.places.find((p) => p.slug === slug)!.logistics!.openingPattern;

  it('tem lugares nas 7 regiões, sem repetir lugar nem foto, e só pares que existem', () => {
    expect(guide.overview!.regions).toHaveLength(7);
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    const slugs = new Set(guide.places.map((p) => p.slug));
    expect(slugs.size).toBe(guide.places.length);
    const pairs = guide.places.flatMap((p) => p.logistics!.pairWellWithSlugs);
    expect(pairs.filter((slug) => !slugs.has(slug))).toEqual([]);
    const photos = guide.places.flatMap((p) => (p.photoUrl ? [p.photoUrl] : []));
    expect(new Set(photos).size).toBe(photos.length);
  });

  it('tem os 12 meses em cada lugar e nenhum parêntese em horário', () => {
    for (const p of guide.places) {
      const { bestMonths, okMonths, avoidMonths } = p.seasonality!;
      expect([...bestMonths, ...okMonths, ...avoidMonths].sort((a, b) => a - b), p.slug).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
      ]);
      expect(p.logistics!.openingPattern).not.toMatch(/[()]/);
    }
  });

  it('lê os horários e usa o relógio de Liubliana', () => {
    expect(checkOpeningForDate(opening('liubliana-castelo'), '2027-05-05').status).toBe('open');
    expect(checkOpeningForDate(opening('ptuj-kurentovanje'), '2027-07-07').status).toBe('closed');
    expect(timeZoneOf({ countryCode: 'SI', lng: 14.5 })).toBe('Europe/Ljubljana');
  });
});

describe('Guia da Argentina', () => {
  const guide = load('AR');

  it('tem lugares nas 9 regiões, sem repetir lugar, e os 12 meses', () => {
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    expect(new Set(guide.places.map((p) => p.slug)).size).toBe(guide.places.length);
    expect(guide.overview!.monthlyCalendar.map((m) => m.month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(timeZoneOf({ countryCode: 'AR', lng: -58.4 })).toBe('America/Argentina/Buenos_Aires');
  });
});

describe('Guia de Alagoas, um estado do Brasil', () => {
  const guide = load('BR-AL');
  const index = JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../public/recommendations/countries-index.json', import.meta.url)),
      'utf8',
    ),
  ) as CountriesIndexDocument;
  const maceio = { countryCode: 'BR', lat: -9.6658, lng: -35.735 };
  const curitiba = { countryCode: 'BR', lat: -25.43, lng: -49.27 };
  const budapest = { countryCode: 'HU', lat: 47.5, lng: 19.04 };

  it('tem lugares nas 7 regiões, sem repetir, e só com pares que existem', () => {
    expect(new Set(guide.places.map((p) => p.regionId))).toEqual(
      new Set(guide.overview!.regions.map((r) => r.id)),
    );
    const slugs = new Set(guide.places.map((p) => p.slug));
    expect(slugs.size).toBe(guide.places.length);
    const pairs = guide.places.flatMap((p) => p.logistics!.pairWellWithSlugs);
    expect(pairs.filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it('é escolhido pela posição da cidade; o resto do Brasil segue sem guia', () => {
    expect(guideCodesForPoint(maceio, index.countries)).toEqual(['BR-AL']);
    expect(guideCodesForPoint(curitiba, index.countries)).toEqual(['BR']);
    expect(detectTripCountryCodes([budapest, maceio], [curitiba], index.countries)).toEqual([
      'HU',
      'BR-AL',
      'BR',
    ]);
  });

  it('os lugares guardam o país com 2 letras, como o banco exige', () => {
    expect(guide.places.every((p) => p.countryCode === 'BR' && guideCodeOf(p) === 'BR-AL')).toBe(
      true,
    );
  });

  it('avisa da maré nas piscinas naturais, também na anotação da parada', () => {
    const pools = guide.places.filter((p) => p.slug!.includes('piscinas'));
    expect(pools.length).toBeGreaterThanOrEqual(5);
    for (const p of pools) {
      expect(p.tide?.dependsOnTide).toBe(true);
      expect(classifyPlaceThemes(p)).toContain('water');
    }
    const t = ((key: string, values: Record<string, string>) =>
      `${key}|${Object.values(values).join()}`) as unknown as TFunction;
    expect(guideNotes(pools[0]!, t)).toContain(`discover.notes.tide|${pools[0]!.tide!.note}`);
  });

  it('preço não confirmado não vira gratuito', () => {
    const t = ((key: string) => key) as unknown as TFunction;
    const cost = (slug: string) =>
      formatCostLabel(guide.places.find((p) => p.slug === slug)!.logistics!, t);
    expect(cost('feliz-deserto-artesas-da-taboa')).toBe('discover.score.costUnknown');
    expect(cost('maceio-igreja-do-o-e-alto-de-ipioca')).toBe('discover.score.free');
  });
});

describe('Cidade da viagem no guia', () => {
  it.each([
    ['HU', 'Budapest', 47.4979, 19.0402, 'Budapeste'],
    ['CZ', 'Praha', 50.0875, 14.4213, 'Praga'],
    ['RS', 'Београд', 44.8178, 20.4569, 'Belgrado'],
    ['PL', 'Kraków', 50.0619, 19.9369, 'Cracóvia'],
    ['BR-AL', 'maceio', -9.6658, -35.735, 'Maceió'],
  ])('%s: %s é encontrada mesmo com outro nome', (guide, name, lat, lng, expected) => {
    const destination = { name, countryCode: guide.slice(0, 2), lat, lng };
    expect(guideCityFor(destination, load(guide).places)).toBe(expected);
  });

  it('não troca uma cidade sem guia por outra distante ou de outro país', () => {
    const places = load('HU').places;
    const madrid = { name: 'Madri', countryCode: 'ES', lat: 40.4168, lng: -3.7038 };
    const vienna = { name: 'Viena', countryCode: 'AT', lat: 47.4979, lng: 19.0402 };
    expect(guideCityFor(madrid, places)).toBeNull();
    expect(guideCityFor(vienna, places)).toBeNull();
    expect(guideCityFor({ ...madrid, countryCode: 'HU' }, places)).toBeNull();
  });
});

describe('Ordem da Argentina sem gosto marcado', () => {
  it('começa pelos imperdíveis, não por um prédio', () => {
    const profile = preferencesToScoringProfile(DEFAULT_TRAVELER_PREFERENCES, null);
    const order = load('AR')
      .places.map((p) => ({ slug: p.slug, total: scorePlaceForTraveler(p, profile).total }))
      .sort((a, b) => b.total - a.total)
      .map((p) => p.slug);
    expect(order.slice(0, 8)).toContain('glaciar-perito-moreno');
    expect(order.slice(0, 8)).toContain('garganta-do-diabo');
    expect(order.indexOf('buenos-aires-edificio-kavanagh')).toBeGreaterThan(100);
  });
});

describe('Guia incompleto', () => {
  it('abre sem as listas que faltam e sem os meses em outro formato', () => {
    const guide = load('HU');
    const [january] = guide.overview!.monthlyCalendar;
    const broken = {
      ...guide,
      overview: {
        ...guide.overview,
        localFoodAndCulture: undefined,
        monthlyCalendar: [january, { month: 2, weatherSummary: 'Frio', highlights: 'Museus' }],
      },
    } as unknown as CountryRecommendationCatalog;

    const { overview } = withCompleteOverview(broken);
    expect(overview!.localFoodAndCulture).toEqual([]);
    expect(overview!.monthlyCalendar).toEqual([january]);
    expect(overview!.regions).toEqual(guide.overview!.regions);
  });
});
